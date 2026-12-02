// geschrieben nach: Aniyomi app/src/main/java/eu/kanade/tachiyomi/extension/anime/util/AnimeExtensionLoader.kt (loadExtension, getSignatures, fixBasePaths)
// und app/src/main/java/eu/kanade/tachiyomi/extension/manga/util/MangaExtensionLoader.kt (Kennzeichen, Lib-Grenzen 1.4 bis 1.5)
package com.seanime.coreaniyomi.host

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import android.util.Log
import dalvik.system.PathClassLoader
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.AnimeSourceFactory
import eu.kanade.tachiyomi.source.MangaSource
import eu.kanade.tachiyomi.source.SourceFactory
import java.io.File
import java.security.MessageDigest

enum class ExtensionKind(val wire: String) { ANIME("anime"), MANGA("manga") }

/** One loaded extension APK and the sources it created; [sources] for anime, [mangaSources] for manga */
class LoadedExtension(
    val pkg: String,
    val kind: ExtensionKind = ExtensionKind.ANIME,
    val sources: List<AnimeSource> = emptyList(),
    val mangaSources: List<MangaSource> = emptyList(),
)

/** Checks an extension APK (package, lib version, pinned signature) and creates its sources in a child-first loader. */
object ExtensionLoader {
    private const val TAG = "AniyomiHost"
    const val ANIME_FEATURE = "tachiyomi.animeextension"
    const val MANGA_FEATURE = "tachiyomi.extension"
    private const val ANIME_SOURCE_CLASS = "tachiyomi.animeextension.class"
    private const val MANGA_SOURCE_CLASS = "tachiyomi.extension.class"
    private const val METADATA_EXTENSION_LIB = "aniyomix.extensionLib"
    private const val MANGA_METADATA_EXTENSION_LIB = "tachiyomix.extensionLib"
    private val SUPPORTED_LIB_VERSIONS = listOf(14.0, 16.0, 17.0)
    const val MANGA_LIB_MIN = 1.4
    const val MANGA_LIB_MAX = 1.6

    /** Kind from the manifest's uses-feature names; null when it is no extension */
    fun kindOf(features: Collection<String>): ExtensionKind? {
        val anime = ANIME_FEATURE in features
        val manga = MANGA_FEATURE in features
        if (anime && manga) throw HostFailure("unsupported", "Anime- und Manga-Kennzeichen zugleich")
        return if (anime) ExtensionKind.ANIME else if (manga) ExtensionKind.MANGA else null
    }

    fun checkKind(found: ExtensionKind, expected: ExtensionKind?) {
        if (expected != null && found != expected) {
            throw HostFailure("incompatible", "Kennzeichen ${found.wire}, erwartet ${expected.wire}")
        }
    }

    /** Lib version as the apps read it: aniyomix.extensionLib (Aniyomi) or tachiyomix.extensionLib (Mihon) first, else versionName */
    fun libVersion(kind: ExtensionKind, metaLib: Int, versionName: String, mangaMetaLib: Float = 0f): Double? {
        val fromName = versionName.substringBeforeLast('.').toDoubleOrNull()
        return when (kind) {
            ExtensionKind.ANIME -> metaLib.takeUnless { it == 0 }?.toString()?.toDouble() ?: fromName
            ExtensionKind.MANGA -> mangaMetaLib.takeUnless { it == 0f }?.toString()?.toDouble() ?: fromName
        }
    }

    fun checkLib(kind: ExtensionKind, libVersion: Double?) {
        val ok = libVersion != null && when (kind) {
            ExtensionKind.ANIME -> libVersion in SUPPORTED_LIB_VERSIONS
            ExtensionKind.MANGA -> libVersion >= MANGA_LIB_MIN && libVersion <= MANGA_LIB_MAX
        }
        if (!ok) {
            val allowed = when (kind) {
                ExtensionKind.ANIME -> SUPPORTED_LIB_VERSIONS.joinToString()
                ExtensionKind.MANGA -> "$MANGA_LIB_MIN bis $MANGA_LIB_MAX"
            }
            throw HostFailure("lib-version", "Lib-Version $libVersion (${kind.wire}), erlaubt $allowed")
        }
    }

    fun sourceClassKey(kind: ExtensionKind) = if (kind == ExtensionKind.ANIME) ANIME_SOURCE_CLASS else MANGA_SOURCE_CLASS

    /** Class names from the metadata; a leading dot is relative to the package, several are split by ';' */
    fun classNames(raw: String?, pkg: String): List<String> =
        raw?.split(";")
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?.map { if (it.startsWith(".")) pkg + it else it }
            ?.takeIf { it.isNotEmpty() }
            ?: throw HostFailure("unsupported", "keine Quellklassen")

    fun load(
        context: Context,
        apkPath: String,
        expectedPkg: String,
        pinnedFingerprint: String,
        expectedKind: ExtensionKind? = null,
    ): LoadedExtension {
        val started = SystemClock.elapsedRealtime()
        val file = File(apkPath)
        if (!file.isFile) throw HostFailure("not-loaded", "APK fehlt: $apkPath")
        val pkgInfo = archiveInfo(context, apkPath) ?: throw HostFailure("unsupported", "keine lesbare APK")
        val kind = kindOf(pkgInfo.reqFeatures.orEmpty().mapNotNull { it.name })
            ?: throw HostFailure("unsupported", "keine Aniyomi-Erweiterung")
        checkKind(kind, expectedKind)
        val pkg = pkgInfo.packageName
        if (pkg != expectedPkg) throw HostFailure("untrusted", "Paket $pkg statt $expectedPkg")
        val appInfo = pkgInfo.applicationInfo ?: throw HostFailure("unsupported", "ApplicationInfo fehlt")
        if (appInfo.sourceDir == null) appInfo.sourceDir = apkPath
        if (appInfo.publicSourceDir == null) appInfo.publicSourceDir = apkPath
        val metaData = appInfo.metaData ?: throw HostFailure("unsupported", "Metadaten fehlen")

        val versionName = pkgInfo.versionName
        if (versionName.isNullOrEmpty()) throw HostFailure("lib-version", "versionName fehlt")
        checkLib(kind, libVersion(kind, metaData.getInt(METADATA_EXTENSION_LIB), versionName, metaData.getFloat(MANGA_METADATA_EXTENSION_LIB)))

        val signatures = signatures(pkgInfo)
        if (signatures.isEmpty()) throw HostFailure("untrusted", "APK nicht signiert")
        if (pinnedFingerprint.isEmpty() || signatures.none { it.equals(pinnedFingerprint, ignoreCase = true) }) {
            throw HostFailure("untrusted", "Fingerabdruck passt nicht")
        }

        val classNames = classNames(metaData.getString(sourceClassKey(kind)), pkg)

        val hostLoader = ExtensionLoader::class.java.classLoader!!
        val loader = try {
            ChildFirstPathClassLoader(appInfo.sourceDir, null, hostLoader)
        } catch (e: Exception) {
            throw HostFailure("linkage", "ClassLoader: ${e.javaClass.simpleName}: ${e.message}", e)
        }
        val sources = createAll(kind, classNames, loader) { PathClassLoader(appInfo.sourceDir, null, hostLoader) }
        Log.i(TAG, "extLoadMs=${SystemClock.elapsedRealtime() - started} kind=${kind.wire} sources=${sources.size}")
        return extension(pkg, kind, sources)
    }

    fun extension(pkg: String, kind: ExtensionKind, sources: List<Any>) = when (kind) {
        ExtensionKind.ANIME -> LoadedExtension(pkg, kind, sources = sources.filterIsInstance<AnimeSource>())
        ExtensionKind.MANGA -> LoadedExtension(pkg, kind, mangaSources = sources.filterIsInstance<MangaSource>())
    }

    /** load's expectedPkg: "<pkg>" or "<pkg>#anime" / "<pkg>#manga" for the expected kind (M.1, no AIDL change) */
    fun expected(raw: String): Pair<String, ExtensionKind?> {
        if ('#' !in raw) return raw to null
        val wire = raw.substringAfter('#')
        val kind = ExtensionKind.entries.firstOrNull { it.wire == wire }
            ?: throw HostFailure("unsupported", "unbekannte Art $wire")
        return raw.substringBefore('#') to kind
    }

    /** Creates every source class; a LinkageError retries once parent-first, then fails as incompatible with the class it names (3.5) */
    fun createAll(kind: ExtensionKind, classNames: List<String>, loader: ClassLoader, fallback: () -> ClassLoader): List<Any> =
        classNames.flatMap { name ->
            try {
                create(kind, name, loader)
            } catch (e: LinkageError) {
                try {
                    create(kind, name, fallback())
                } catch (e2: LinkageError) {
                    throw HostFailure("incompatible", linkageClass(e) ?: linkageClass(e2) ?: name, e2)
                }
            }
        }

    /** Instantiates one source class; a factory yields several sources */
    fun create(kind: ExtensionKind, name: String, loader: ClassLoader): List<Any> {
        val obj = Class.forName(name, false, loader).getDeclaredConstructor().newInstance()
        return when (kind) {
            ExtensionKind.ANIME -> when (obj) {
                is AnimeSource -> listOf(obj)
                is AnimeSourceFactory -> obj.createSources()
                else -> null
            }
            ExtensionKind.MANGA -> when (obj) {
                is MangaSource -> listOf(obj)
                is SourceFactory -> obj.createSources()
                else -> null
            }
        } ?: throw HostFailure("unsupported", "unbekannte Quellklasse ${obj.javaClass.name} (${kind.wire})")
    }

    @Suppress("DEPRECATION")
    private fun archiveInfo(context: Context, path: String): PackageInfo? {
        val flags = PackageManager.GET_META_DATA or PackageManager.GET_CONFIGURATIONS or
            if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        return context.packageManager.getPackageArchiveInfo(path, flags)
    }

    /** SHA-256 of each signing certificate, lower-case hex */
    @Suppress("DEPRECATION")
    private fun signatures(pkgInfo: PackageInfo): List<String> {
        val list = if (Build.VERSION.SDK_INT >= 28) {
            val info = pkgInfo.signingInfo ?: return emptyList()
            if (info.hasMultipleSigners()) info.apkContentsSigners else info.signingCertificateHistory
        } else {
            pkgInfo.signatures
        }
        return list.orEmpty().map { sig ->
            MessageDigest.getInstance("SHA-256").digest(sig.toByteArray()).joinToString("") { "%02x".format(it) }
        }
    }
}

// geschrieben nach: Aniyomi app/src/main/java/eu/kanade/tachiyomi/extension/anime/util/AnimeExtensionLoader.kt (loadExtension, getSignatures, fixBasePaths)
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
import java.io.File
import java.security.MessageDigest

/** One loaded extension APK and the sources it created */
class LoadedExtension(val pkg: String, val sources: List<AnimeSource>)

/** Checks an extension APK (package, lib version, pinned signature) and creates its sources in a child-first loader. */
object ExtensionLoader {
    private const val TAG = "AniyomiHost"
    private const val EXTENSION_FEATURE = "tachiyomi.animeextension"
    private const val METADATA_SOURCE_CLASS = "tachiyomi.animeextension.class"
    private const val METADATA_EXTENSION_LIB = "aniyomix.extensionLib"
    private val SUPPORTED_LIB_VERSIONS = listOf(14.0, 16.0, 17.0)

    fun load(context: Context, apkPath: String, expectedPkg: String, pinnedFingerprint: String): LoadedExtension {
        val started = SystemClock.elapsedRealtime()
        val file = File(apkPath)
        if (!file.isFile) throw HostFailure("not-loaded", "APK fehlt: $apkPath")
        val pkgInfo = archiveInfo(context, apkPath) ?: throw HostFailure("unsupported", "keine lesbare APK")
        if (pkgInfo.reqFeatures.orEmpty().none { it.name == EXTENSION_FEATURE }) {
            throw HostFailure("unsupported", "keine Anime-Erweiterung")
        }
        val pkg = pkgInfo.packageName
        if (pkg != expectedPkg) throw HostFailure("untrusted", "Paket $pkg statt $expectedPkg")
        val appInfo = pkgInfo.applicationInfo ?: throw HostFailure("unsupported", "ApplicationInfo fehlt")
        if (appInfo.sourceDir == null) appInfo.sourceDir = apkPath
        if (appInfo.publicSourceDir == null) appInfo.publicSourceDir = apkPath
        val metaData = appInfo.metaData ?: throw HostFailure("unsupported", "Metadaten fehlen")

        val versionName = pkgInfo.versionName
        if (versionName.isNullOrEmpty()) throw HostFailure("lib-version", "versionName fehlt")
        val libVersion = metaData.getInt(METADATA_EXTENSION_LIB)
            .takeUnless { it == 0 }
            ?.toString()
            ?.toDouble()
            ?: versionName.substringBeforeLast('.').toDoubleOrNull()
        if (libVersion == null || libVersion !in SUPPORTED_LIB_VERSIONS) {
            throw HostFailure("lib-version", "Lib-Version $libVersion, erlaubt ${SUPPORTED_LIB_VERSIONS.joinToString()}")
        }

        val signatures = signatures(pkgInfo)
        if (signatures.isEmpty()) throw HostFailure("untrusted", "APK nicht signiert")
        if (pinnedFingerprint.isEmpty() || signatures.none { it.equals(pinnedFingerprint, ignoreCase = true) }) {
            throw HostFailure("untrusted", "Fingerabdruck passt nicht")
        }

        val classNames = metaData.getString(METADATA_SOURCE_CLASS)
            ?.split(";")
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?.map { if (it.startsWith(".")) pkg + it else it }
            ?: throw HostFailure("unsupported", "keine Quellklassen")

        val hostLoader = ExtensionLoader::class.java.classLoader!!
        val loader = try {
            ChildFirstPathClassLoader(appInfo.sourceDir, null, hostLoader)
        } catch (e: Exception) {
            throw HostFailure("linkage", "ClassLoader: ${e.javaClass.simpleName}: ${e.message}", e)
        }
        val sources = classNames.flatMap { name ->
            try {
                create(name, loader)
            } catch (e: LinkageError) {
                try {
                    create(name, PathClassLoader(appInfo.sourceDir, null, hostLoader))
                } catch (e2: LinkageError) {
                    throw HostFailure("linkage", "$name: ${e2.javaClass.simpleName}: ${e2.message}", e2)
                }
            }
        }
        Log.i(TAG, "extLoadMs=${SystemClock.elapsedRealtime() - started} sources=${sources.size}")
        return LoadedExtension(pkg, sources)
    }

    private fun create(name: String, loader: ClassLoader): List<AnimeSource> =
        when (val obj = Class.forName(name, false, loader).getDeclaredConstructor().newInstance()) {
            is AnimeSource -> listOf(obj)
            is AnimeSourceFactory -> obj.createSources()
            else -> throw HostFailure("unsupported", "unbekannte Quellklasse ${obj.javaClass.name}")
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

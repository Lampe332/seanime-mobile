// geschrieben nach: Aniyomi-Plan Lauf 0.3 (getPackageArchiveInfo mit Signaturen, schreibgeschützte Kopie) und 11.2 a (Kennzeichen beider Arten); nur Android SDK
package com.seanime.coreaniyomi

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

/** Reads an extension APK without installing it and keeps a read-only copy for the host (Android 14 needs read-only). */
object ExtensionFiles {
    data class Archive(
        val pkg: String,
        val versionCode: Long,
        val versionName: String,
        val fingerprint: String,
        val features: List<String> = emptyList(),
        val kind: String? = null,
        val meta: Map<String, String> = emptyMap(),
    )

    private const val ANIME_FEATURE = "tachiyomi.animeextension"
    private const val MANGA_FEATURE = "tachiyomi.extension"
    private val META_KEYS = listOf(
        "tachiyomi.animeextension.class",
        "tachiyomi.animeextension.factory",
        "tachiyomi.animeextension.nsfw",
        "aniyomix.extensionLib",
        "tachiyomi.extension.class",
        "tachiyomi.extension.factory",
        "tachiyomi.extension.nsfw",
    )

    fun inspect(context: Context, path: String): Archive {
        if (!File(path).isFile) throw HostFailure("not-loaded", "no file at $path")
        val pm = context.packageManager
        val info: PackageInfo = if (Build.VERSION.SDK_INT >= 28) {
            pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNING_CERTIFICATES or INFO_FLAGS)
        } else {
            @Suppress("DEPRECATION")
            pm.getPackageArchiveInfo(path, PackageManager.GET_SIGNATURES or INFO_FLAGS)
        } ?: throw HostFailure("untrusted", "not a readable APK")
        val signers = if (Build.VERSION.SDK_INT >= 28) {
            info.signingInfo?.let { if (it.hasMultipleSigners()) it.apkContentsSigners else it.signingCertificateHistory }
        } else {
            @Suppress("DEPRECATION")
            info.signatures
        }
        val first = signers?.firstOrNull() ?: throw HostFailure("untrusted", "APK without a signature")
        val fingerprint = MessageDigest.getInstance("SHA-256").digest(first.toByteArray()).joinToString("") { "%02x".format(it) }
        @Suppress("DEPRECATION")
        val versionCode = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
        val features = info.reqFeatures.orEmpty().mapNotNull { it.name }
        val kind = when {
            ANIME_FEATURE in features && MANGA_FEATURE in features -> null
            ANIME_FEATURE in features -> "anime"
            MANGA_FEATURE in features -> "manga"
            else -> null
        }
        val bundle = info.applicationInfo?.metaData
        @Suppress("DEPRECATION")
        val meta = META_KEYS.mapNotNull { key -> bundle?.get(key)?.let { key to it.toString() } }.toMap()
        return Archive(info.packageName, versionCode, info.versionName ?: "", fingerprint, features, kind, meta)
    }

    private const val INFO_FLAGS = PackageManager.GET_META_DATA or PackageManager.GET_CONFIGURATIONS

    /** Pin check in the main process (plan 355): package and certificate fingerprint must match before the copy. */
    fun install(context: Context, path: String, expectedPkg: String, pinnedFingerprint: String): Pair<Archive, File> {
        val archive = inspect(context, path)
        if (archive.pkg != expectedPkg) throw HostFailure("untrusted", "Paket ${archive.pkg}, erwartet $expectedPkg")
        if (pinnedFingerprint.isEmpty() || !archive.fingerprint.equals(pinnedFingerprint, ignoreCase = true)) {
            throw HostFailure("untrusted", "Fingerabdruck passt nicht")
        }
        return copy(context, path)
    }

    /** noBackupFilesDir/aniyomi/ext/<pkg>-<versionCode>.apk, read-only; other versions of the same package are removed */
    fun copy(context: Context, path: String): Pair<Archive, File> {
        val archive = inspect(context, path)
        val dir = File(context.noBackupFilesDir, "aniyomi/ext").apply { mkdirs() }
        val name = "${archive.pkg}-${archive.versionCode}"
        val target = File(dir, "$name.apk")
        if (target.exists()) {
            target.setWritable(true)
            target.delete()
        }
        val tmp = File(dir, "$name.tmp")
        File(path).inputStream().use { input -> tmp.outputStream().use { input.copyTo(it) } }
        check(tmp.renameTo(target)) { "rename to ${target.name} failed" }
        check(target.setReadOnly()) { "setReadOnly ${target.name} failed" }
        dir.listFiles()?.filter { it.name.startsWith("${archive.pkg}-") && it.name != target.name }?.forEach {
            it.setWritable(true)
            it.delete()
        }
        return archive to target
    }

    private val PKG = Regex("[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z0-9_]+)+")

    /** Deletes only noBackupFilesDir/aniyomi/ext/<pkg>-<versionCode>.apk files (and a stale .tmp); returns how many .apk went. */
    fun remove(context: Context, pkg: String): Int {
        if (!PKG.matches(pkg)) throw HostFailure("untrusted", "ungültiger Paketname")
        val dir = File(context.noBackupFilesDir, "aniyomi/ext")
        if (!dir.isDirectory) return 0
        val root = dir.canonicalFile
        val apk = Regex(Regex.escape(pkg) + "-\\d+\\.apk")
        val tmp = Regex(Regex.escape(pkg) + "-\\d+\\.tmp")
        var removed = 0
        dir.listFiles()?.forEach { file ->
            val isApk = apk.matches(file.name)
            if (!isApk && !tmp.matches(file.name)) return@forEach
            val real = file.canonicalFile
            if (real.parentFile != root || !real.isFile) return@forEach
            real.setWritable(true)
            if (real.delete() && isApk) removed++
        }
        return removed
    }

    fun json(archive: Archive): JSONObject = JSONObject()
        .put("pkg", archive.pkg)
        .put("versionCode", archive.versionCode)
        .put("versionName", archive.versionName)
        .put("fingerprint", archive.fingerprint)
        .put("features", JSONArray(archive.features))
        .put("kind", archive.kind ?: JSONObject.NULL)
        .put("meta", JSONObject(archive.meta))
}

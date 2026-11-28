// geschrieben nach: Aniyomi-Plan 10.1 (c); Android 14 "safer dynamic code loading" (schreibgeschützte Datei); keine Vorlage
package com.seanime.coreaniyomi

import android.content.Context
import android.os.IBinder
import android.os.SystemClock
import android.util.Log
import dalvik.system.DexClassLoader
import java.io.File
import java.lang.reflect.InvocationTargetException
import java.security.MessageDigest

/** Loads assets/aniyomi-host.jar with the boot class loader as parent and asks its HostEntry for the binder. */
object HostDexLoader {
    private const val TAG = "AniyomiHost"
    private const val JAR_ASSET = "aniyomi-host.jar"
    private const val SHA_ASSET = "aniyomi-host.sha256"
    private const val ENTRY = "com.seanime.coreaniyomi.host.HostEntry"

    /** Never throws: any failure becomes a FailedHost with the reason. */
    fun load(service: Context): IBinder = try {
        loadOrThrow(service)
    } catch (e: ClassNotFoundException) {
        failed("HostEntry fehlt", e)
    } catch (e: NoSuchMethodException) {
        failed("HostEntry.create fehlt", e)
    } catch (e: InvocationTargetException) {
        val cause = e.targetException ?: e
        failed("HostEntry.create: ${cause.javaClass.simpleName}: ${cause.message}", cause)
    } catch (t: Throwable) {
        failed("${t.javaClass.simpleName}: ${t.message}", t)
    }

    private fun failed(reason: String, t: Throwable): IBinder {
        Log.w(TAG, "host not loaded: $reason", t)
        return FailedHost(reason)
    }

    private fun loadOrThrow(service: Context): IBinder {
        val started = SystemClock.elapsedRealtime()
        val jar = installedJar(service)
        val copied = SystemClock.elapsedRealtime()
        val loader = DexClassLoader(jar.path, null, service.applicationInfo.nativeLibraryDir, Context::class.java.classLoader)
        val entry = loader.loadClass(ENTRY)
        val dexLoaded = SystemClock.elapsedRealtime()
        val binder = entry.getMethod("create", Context::class.java).invoke(null, service) as IBinder
        val created = SystemClock.elapsedRealtime()
        Log.i(TAG, "copyMs=${copied - started} dexLoadMs=${dexLoaded - copied} createMs=${created - dexLoaded}")
        return binder
    }

    /** noBackupFilesDir/aniyomi/host-<sha12>.jar, copied once from the asset, checked and read-only */
    private fun installedJar(context: Context): File {
        val sha = context.assets.open(SHA_ASSET).use { it.readBytes().toString(Charsets.US_ASCII).trim() }
        require(Regex("^[0-9a-f]{64}$").matches(sha)) { "aniyomi-host.sha256 is not a SHA-256" }
        val dir = File(context.noBackupFilesDir, "aniyomi").apply { mkdirs() }
        val name = "host-${sha.take(12)}"
        val jar = File(dir, "$name.jar")
        if (jar.isFile && !jar.canWrite()) return jar
        jar.delete()
        val tmp = File(dir, "$name.tmp")
        val digest = MessageDigest.getInstance("SHA-256")
        context.assets.open(JAR_ASSET).use { input ->
            tmp.outputStream().use { output ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    digest.update(buffer, 0, read)
                    output.write(buffer, 0, read)
                }
            }
        }
        val actual = digest.digest().joinToString("") { "%02x".format(it) }
        if (actual != sha) {
            tmp.delete()
            throw IllegalStateException("aniyomi-host.jar: SHA-256 $actual, expected $sha")
        }
        check(tmp.renameTo(jar)) { "rename to ${jar.name} failed" }
        check(jar.setReadOnly()) { "setReadOnly ${jar.name} failed" }
        dir.listFiles()?.filter { it.name.startsWith("host-") && it.name != jar.name }?.forEach { it.delete() }
        return jar
    }
}

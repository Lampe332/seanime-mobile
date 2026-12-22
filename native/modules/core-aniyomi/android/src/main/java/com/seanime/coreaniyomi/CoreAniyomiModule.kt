// geschrieben nach: Expo Modules API (Module, ModuleDefinition, AsyncFunction, Promise), Aniyomi-Plan 10.1 und Abschnitt 5
package com.seanime.coreaniyomi

import android.os.Bundle
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineName
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel

class CoreAniyomiModule : Module() {
    private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

    // created on the first request: nothing binds at app start
    @Volatile
    private var hostClient: HostClient? = null

    // binding, loading and calling wait for the host process: on threads of their own, not on the one queue all Expo
    // modules share. Several at once, so sources keep answering side by side.
    private val hostScope = CoroutineScope(SupervisorJob() + Dispatchers.IO.limitedParallelism(16) + CoroutineName("aniyomi-host"))

    // reading and copying packages: one after the other, as the files are shared
    private val fileScope = CoroutineScope(SupervisorJob() + Dispatchers.IO.limitedParallelism(1) + CoroutineName("aniyomi-files"))

    private fun client(): HostClient = synchronized(this) { hostClient ?: HostClient(context).also { hostClient = it } }

    override fun definition() = ModuleDefinition {
        Name("CoreAniyomi")

        AsyncFunction("load") { apkPath: String, expectedPkg: String, pinnedFingerprint: String ->
            client().load(apkPath, expectedPkg, pinnedFingerprint)
        }.runOnQueue(hostScope)

        AsyncFunction("call") { callId: String, sourceId: String, method: String, argsJson: String, timeoutMs: Double, promise: Promise ->
            client().call(callId, sourceId, method, argsJson, timeoutMs.toLong()) { result ->
                promise.resolve(Bundle().apply {
                    result.kind?.let { putString("kind", it) }
                    result.message?.let { putString("message", it) }
                    putString("json", result.json)
                    putString("filePath", result.filePath)
                })
            }
        }.runOnQueue(hostScope)

        AsyncFunction("cancel") { callId: String -> client().cancel(callId) }.runOnQueue(hostScope)

        AsyncFunction("unload") { pkg: String -> client().unload(pkg) }.runOnQueue(hostScope)

        // the binding stays while a hold is active; both resolve with the number of holds left
        AsyncFunction("holdHost") { client().holdHost() }

        AsyncFunction("releaseHost") { client().releaseHost() }

        // a backgrounded app is frozen soon: an unheld host is let go before (no client is made for it, no lock on the
        // main thread)
        OnActivityEntersBackground { hostClient?.backgrounded() }

        OnDestroy {
            hostScope.cancel()
            fileScope.cancel()
        }

        AsyncFunction("inspect") { path: String ->
            fileAnswer { ExtensionFiles.json(ExtensionFiles.inspect(context, path)).toString() }
        }.runOnQueue(fileScope)

        AsyncFunction("install") { path: String, expectedPkg: String, pinnedFingerprint: String ->
            fileAnswer {
                val (archive, file) = ExtensionFiles.install(context, path, expectedPkg, pinnedFingerprint)
                ExtensionFiles.json(archive).put("path", file.path).toString()
            }
        }.runOnQueue(fileScope)

        // unloads the running copy (no-op without a bound host), then deletes <pkg>-*.apk; resolves with the count
        AsyncFunction("removeCopy") { pkg: String ->
            client().unload(pkg)
            ExtensionFiles.remove(context, pkg)
        }.runOnQueue(fileScope)
    }

    // like load: failures come back as JSON { kind, message }
    private fun fileAnswer(block: () -> String): String = try {
        block()
    } catch (e: HostFailure) {
        FailedHost.failure(e.kind, e.message ?: "")
    }
}

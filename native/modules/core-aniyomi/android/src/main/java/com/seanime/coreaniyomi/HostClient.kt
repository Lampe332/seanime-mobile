// geschrieben nach: Aniyomi-Plan 10.1 (Binder, AIDL) und Lauf 0.3 (spät binden, DeathRecipient); Android bindService-API
package com.seanime.coreaniyomi

import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import android.os.Looper
import android.os.RemoteException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** A host failure with its kind (Aniyomi plan section 5 plus "host") */
class HostFailure(val kind: String, message: String) : Exception(message)

/** One answer to `call`: json/filePath when done, kind/message when failed */
data class HostCallResult(val kind: String?, val message: String?, val json: String?, val filePath: String?)

/**
 * The app's side of the binder to AniyomiHostService. Binds on the first request, never at app start; when the host
 * process dies, open calls end with "crashed" and the next request binds again.
 */
class HostClient(context: Context) {
    private val context = context.applicationContext
    private val lock = Any()
    private var host: IAniyomiHost? = null
    private var binder: IBinder? = null
    private var connection: ServiceConnection? = null
    private val pending = ConcurrentHashMap<String, (HostCallResult) -> Unit>()

    private var death: IBinder.DeathRecipient? = null

    private val callback = object : IAniyomiCallback.Stub() {
        override fun done(callId: String, json: String?, filePath: String?) {
            pending.remove(callId)?.invoke(HostCallResult(null, null, json, filePath))
        }

        override fun failed(callId: String, kind: String?, message: String?) {
            pending.remove(callId)?.invoke(HostCallResult(kind ?: "source", message ?: "", null, null))
        }
    }

    /** JSON list of sources, or JSON { kind, message } */
    fun load(apkPath: String, expectedPkg: String, pinnedFingerprint: String): String = try {
        host().load(apkPath, expectedPkg, pinnedFingerprint) ?: FailedHost.failure(FailedHost.KIND, "load: no answer")
    } catch (e: HostFailure) {
        FailedHost.failure(e.kind, e.message ?: "")
    } catch (e: RemoteException) {
        dropped("load: ${e.javaClass.simpleName}")
        FailedHost.failure(CRASHED, e.message ?: e.javaClass.simpleName)
    }

    /** timeoutMs > 0: without an answer in time the call ends with "timeout" and the host process is killed (plan 10.5). */
    fun call(callId: String, sourceId: String, method: String, argsJson: String, timeoutMs: Long, onResult: (HostCallResult) -> Unit) {
        pending[callId] = onResult
        if (timeoutMs > 0) timer.schedule({ timedOut(callId, timeoutMs) }, timeoutMs, TimeUnit.MILLISECONDS)
        try {
            host().call(callId, sourceId, method, argsJson, callback)
        } catch (e: HostFailure) {
            pending.remove(callId)?.invoke(HostCallResult(e.kind, e.message ?: "", null, null))
        } catch (e: RemoteException) {
            dropped("call: ${e.javaClass.simpleName}")
        }
    }

    fun cancel(callId: String) {
        val current = synchronized(lock) { host } ?: return
        try {
            current.cancel(callId)
        } catch (_: RemoteException) {
        }
    }

    fun unload(pkg: String) {
        val current = synchronized(lock) { host } ?: return
        try {
            current.unload(pkg)
        } catch (_: RemoteException) {
        }
    }

    private fun host(): IAniyomiHost {
        synchronized(lock) {
            host?.let { return it }
            if (Looper.myLooper() == Looper.getMainLooper()) throw HostFailure(FailedHost.KIND, "bind on the main thread")
            val connected = CountDownLatch(1)
            var service: IBinder? = null
            val conn = object : ServiceConnection {
                override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
                    service = binder
                    connected.countDown()
                }

                override fun onServiceDisconnected(name: ComponentName?) = dropped("service disconnected", this)

                override fun onBindingDied(name: ComponentName?) = dropped("binding died", this)

                override fun onNullBinding(name: ComponentName?) = connected.countDown()
            }
            val intent = Intent(context, AniyomiHostService::class.java)
            if (!context.bindService(intent, conn, Context.BIND_AUTO_CREATE)) {
                runCatching { context.unbindService(conn) }
                throw HostFailure(FailedHost.KIND, "bindService refused")
            }
            if (!connected.await(BIND_TIMEOUT_S, TimeUnit.SECONDS)) {
                runCatching { context.unbindService(conn) }
                throw HostFailure("timeout", "no binder after $BIND_TIMEOUT_S s")
            }
            val bound = service
            if (bound == null) {
                runCatching { context.unbindService(conn) }
                throw HostFailure(FailedHost.KIND, "null binder")
            }
            val recipient = IBinder.DeathRecipient { dropped("host process died", bound) }
            try {
                bound.linkToDeath(recipient, 0)
            } catch (e: RemoteException) {
                runCatching { context.unbindService(conn) }
                throw HostFailure(CRASHED, "host died while binding")
            }
            death = recipient
            connection = conn
            binder = bound
            return IAniyomiHost.Stub.asInterface(bound).also { host = it }
        }
    }

    private fun timedOut(callId: String, timeoutMs: Long) {
        val onResult = pending.remove(callId) ?: return
        val name = "${context.packageName}:aniyomi"
        context.getSystemService(ActivityManager::class.java)?.runningAppProcesses
            ?.firstOrNull { it.processName == name }
            ?.let { android.os.Process.killProcess(it.pid) }
        dropped("timeout $callId")
        // answer only after the binding is gone, so a follow-up call binds a fresh process
        onResult(HostCallResult(TIMEOUT, "no answer after $timeoutMs ms", null, null))
    }

    /** Forgets the binding (the next request binds again) and ends every open call with "crashed".
     *  [from]: the binder or connection that reported it; a late report of an older binding is ignored. */
    private fun dropped(reason: String, from: Any? = null) {
        synchronized(lock) {
            if (from != null && from !== binder && from !== connection) return
            val recipient = death
            binder?.let { b -> recipient?.let { runCatching { b.unlinkToDeath(it, 0) } } }
            connection?.let { runCatching { context.unbindService(it) } }
            death = null
            binder = null
            connection = null
            host = null
        }
        for (callId in pending.keys.toList()) {
            pending.remove(callId)?.invoke(HostCallResult(CRASHED, reason, null, null))
        }
    }

    companion object {
        const val CRASHED = "crashed"
        const val TIMEOUT = "timeout"
        private val timer = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "aniyomi-timeout").apply { isDaemon = true } }
        private const val BIND_TIMEOUT_S = 20L
    }
}

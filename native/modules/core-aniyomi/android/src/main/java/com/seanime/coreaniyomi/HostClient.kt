// geschrieben nach: Aniyomi-Plan 10.1 (Binder, AIDL), Lauf 0.3 (spät binden, DeathRecipient), 10.4 Phase 3 und 11.2 (d) (Halten,
// Trennen nach 60 s ohne Aufruf, vorher serverBusy); Android bindService-API
package com.seanime.coreaniyomi

import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.IBinder
import android.os.Looper
import android.os.RemoteException
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/** A host failure with its kind (Aniyomi plan section 5 plus "host") */
class HostFailure(val kind: String, message: String) : Exception(message)

/** One answer to `call`: json/filePath when done, kind/message when failed */
data class HostCallResult(val kind: String?, val message: String?, val json: String?, val filePath: String?)

/**
 * The app's side of the binder to AniyomiHostService. Binds on the first request, never at app start; when the host
 * process dies, open calls end with "crashed" and the next request binds again. Without a hold and without a call for 60 s
 * it unbinds, unless the host's image server is busy (serverBusy).
 */
class HostClient(context: Context) {
    private val context = context.applicationContext
    private val lock = Any()
    private var host: IAniyomiHost? = null
    private var binder: IBinder? = null
    private var connection: ServiceConnection? = null
    private val pending = ConcurrentHashMap<String, (HostCallResult) -> Unit>()

    // pkg -> last successful load, replayed into every fresh host process (the host keeps extensions only in memory)
    private val loaded by lazy { this.context.getSharedPreferences(LOADED_PREFS, Context.MODE_PRIVATE) }

    private var death: IBinder.DeathRecipient? = null

    // guarded by lock
    private var holds = 0
    private var idleCheck: ScheduledFuture<*>? = null

    @Volatile
    private var lastUse = SystemClock.elapsedRealtime()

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
        touch()
        val answer = host().load(apkPath, expectedPkg, pinnedFingerprint) ?: FailedHost.failure(FailedHost.KIND, "load: no answer")
        if (answer.trimStart().startsWith("[")) {
            val entry = JSONObject().put("pkg", expectedPkg).put("path", apkPath).put("pin", pinnedFingerprint)
            loaded.edit().putString(expectedPkg.substringBefore('#'), entry.toString()).apply()
        }
        answer
    } catch (e: HostFailure) {
        FailedHost.failure(e.kind, e.message ?: "")
    } catch (e: RemoteException) {
        dropped("load: ${e.javaClass.simpleName}")
        FailedHost.failure(CRASHED, e.message ?: e.javaClass.simpleName)
    } finally {
        touch()
        armIdle()
    }

    /** timeoutMs > 0: without an answer in time the call ends with "timeout" and the host process is killed (plan 10.5). */
    fun call(callId: String, sourceId: String, method: String, argsJson: String, timeoutMs: Long, onResult: (HostCallResult) -> Unit) {
        touch()
        pending[callId] = { result ->
            touch()
            onResult(result)
            armIdle()
        }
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
        loaded.edit().remove(pkg).apply()
        val current = synchronized(lock) { host } ?: return
        try {
            current.unload(pkg)
        } catch (_: RemoteException) {
        }
    }

    /** Keeps the binding while at least one hold is active; answers the number of holds */
    fun holdHost(): Int = synchronized(lock) {
        holds++
        idleCheck?.cancel(false)
        idleCheck = null
        Log.i(TAG, "hold holds=$holds")
        holds
    }

    fun releaseHost(): Int {
        val left = synchronized(lock) {
            if (holds > 0) holds--
            holds
        }
        Log.i(TAG, "release holds=$left")
        touch()
        armIdle()
        return left
    }

    private fun touch() {
        lastUse = SystemClock.elapsedRealtime()
    }

    /** Schedules the next idle check, when bound, without hold and none is scheduled */
    private fun armIdle(delayMs: Long = IDLE_MS) {
        synchronized(lock) {
            if (host == null || holds > 0 || idleCheck != null) return
            idleCheck = idleTimer.schedule({ idleCheck() }, delayMs, TimeUnit.MILLISECONDS)
        }
    }

    /** The app went to the background: Android freezes its process soon after, and a frozen idle timer never
     *  unbinds, so an unheld host without open calls is let go now (a later call binds again) */
    fun backgrounded() {
        synchronized(lock) {
            if (host == null || holds > 0) return
            idleCheck?.cancel(false)
            idleCheck = idleTimer.schedule({ idleCheck(0L) }, 0L, TimeUnit.MILLISECONDS)
        }
    }

    /** [quietMs]: how long no call may have run; 0 in the background */
    private fun idleCheck(quietMs: Long = IDLE_MS) {
        val current = synchronized(lock) {
            idleCheck = null
            val bound = host ?: return
            if (holds > 0) {
                Log.i(TAG, "idle: held holds=$holds")
                return
            }
            val quiet = SystemClock.elapsedRealtime() - lastUse
            if (pending.isNotEmpty() || quiet < quietMs) {
                Log.i(TAG, "idle: rearm pending=${pending.size} quietMs=$quiet")
                armIdle(if (pending.isNotEmpty()) IDLE_MS else IDLE_MS - quiet)
                return
            }
            bound
        }
        if (serverBusy(current)) {
            Log.i(TAG, "idle: rearm server busy")
            armIdle()
            return
        }
        synchronized(lock) {
            if (host !== current || holds > 0) return
            // a call that started meanwhile already sits in pending (added before host())
            if (pending.isNotEmpty() || SystemClock.elapsedRealtime() - lastUse < quietMs) {
                armIdle()
                return
            }
            Log.i(TAG, "idle: unbind quietMs=${SystemClock.elapsedRealtime() - lastUse}${if (quietMs == 0L) " background" else ""}")
            unbindLocked()
        }
    }

    /** Asks the host's image server; no answer in time counts as busy, a failed call as not busy */
    private fun serverBusy(current: IAniyomiHost): Boolean {
        val answered = CountDownLatch(1)
        var busy = true
        val cb = object : IAniyomiCallback.Stub() {
            override fun done(callId: String, json: String?, filePath: String?) {
                busy = json?.let { runCatching { JSONObject(it).optBoolean("busy", false) }.getOrNull() } ?: false
                answered.countDown()
            }

            override fun failed(callId: String, kind: String?, message: String?) {
                busy = false
                answered.countDown()
            }
        }
        val callId = "idle-${UUID.randomUUID()}"
        return try {
            current.call(callId, "", "serverBusy", "{}", cb)
            if (answered.await(BUSY_TIMEOUT_S, TimeUnit.SECONDS)) busy else true.also { runCatching { current.cancel(callId) } }
        } catch (_: RemoteException) {
            false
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
            return IAniyomiHost.Stub.asInterface(bound).also {
                Log.i(TAG, "bound holds=$holds")
                host = it
                replay(it)
                armIdle()
            }
        }
    }

    /** Loads every extension loaded before into a fresh host process; a failing one is logged and skipped */
    private fun replay(fresh: IAniyomiHost) {
        for ((pkg, value) in loaded.all) {
            try {
                val entry = JSONObject(value as String)
                val path = entry.getString("path")
                if (!File(path).isFile) {
                    loaded.edit().remove(pkg).apply()
                    continue
                }
                val answer = fresh.load(path, entry.getString("pkg"), entry.getString("pin")) ?: ""
                if (!answer.trimStart().startsWith("[")) Log.w(TAG, "reload $pkg failed: $answer")
            } catch (e: RemoteException) {
                throw HostFailure(CRASHED, "host died while reloading $pkg")
            } catch (e: Exception) {
                Log.w(TAG, "reload $pkg failed", e)
            }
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
            Log.w(TAG, "dropped: $reason")
            unbindLocked()
        }
        for (callId in pending.keys.toList()) {
            pending.remove(callId)?.invoke(HostCallResult(CRASHED, reason, null, null))
        }
    }

    private fun unbindLocked() {
        if (host != null) Log.i(TAG, "unbind holds=$holds")
        idleCheck?.cancel(false)
        idleCheck = null
        val recipient = death
        binder?.let { b -> recipient?.let { runCatching { b.unlinkToDeath(it, 0) } } }
        connection?.let { runCatching { context.unbindService(it) } }
        death = null
        binder = null
        connection = null
        host = null
    }

    companion object {
        const val CRASHED = "crashed"
        const val TIMEOUT = "timeout"
        private const val TAG = "AniyomiClient"
        private const val LOADED_PREFS = "aniyomi-loaded"
        private val timer = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "aniyomi-timeout").apply { isDaemon = true } }
        private const val BIND_TIMEOUT_S = 20L
        private const val IDLE_MS = 60_000L
        private const val BUSY_TIMEOUT_S = 5L

        // own thread: serverBusy waits up to 5 s and must not delay call timeouts
        private val idleTimer = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "aniyomi-idle").apply { isDaemon = true } }
    }
}

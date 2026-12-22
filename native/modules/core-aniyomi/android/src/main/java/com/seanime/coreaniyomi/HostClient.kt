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
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

/** A host failure with its kind (Aniyomi plan section 5 plus "host") */
class HostFailure(val kind: String, message: String) : Exception(message)

/** One answer to `call`: json/filePath when done, kind/message when failed */
data class HostCallResult(val kind: String?, val message: String?, val json: String?, val filePath: String?)

/**
 * The app's side of the binder to AniyomiHostService. Binds on the first request, never at app start; when the host
 * process dies, open calls end with "crashed" and the next request binds again. Calls that only go down with a process
 * another one ended (its time limit, or a crash with calls of several sources open) end with "restarted". Without a hold
 * and without a call for 60 s it unbinds, unless the host's image server is busy (serverBusy).
 */
class HostClient(context: Context) {
    private val context = context.applicationContext

    // guards the fields of the binding; held only for a moment, never while waiting, asking the host or answering
    private val lock = Any()

    // one bind with its reload at a time; taken before `lock`, never on the main thread nor by a timer
    private val bindLock = Any()
    private var host: IAniyomiHost? = null
    private var binder: IBinder? = null
    private var connection: ServiceConnection? = null

    // the last binder whose process was ended here (a time limit)
    private var killed: IBinder? = null

    /** [binder]: the process the call was handed to; null while it waits for the bind */
    private class OpenCall(val sourceId: String, val onResult: (HostCallResult) -> Unit) {
        @Volatile
        var binder: IBinder? = null
    }

    private val pending = ConcurrentHashMap<String, OpenCall>()

    // running load(): like an open call it keeps the idle check from unbinding
    private val loads = AtomicInteger()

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
            finish(callId, HostCallResult(null, null, json, filePath))
        }

        override fun failed(callId: String, kind: String?, message: String?) {
            finish(callId, HostCallResult(kind ?: "source", message ?: "", null, null))
        }
    }

    private fun finish(callId: String, result: HostCallResult) {
        pending.remove(callId)?.onResult?.invoke(result)
    }

    /** JSON list of sources, or JSON { kind, message }; without an answer in LOAD_TIMEOUT_MS it ends like a call */
    fun load(apkPath: String, expectedPkg: String, pinnedFingerprint: String): String {
        loads.incrementAndGet()
        touch()
        return try {
            val answer = limitedLoad(host(), apkPath, expectedPkg, pinnedFingerprint)
            if (answer.trimStart().startsWith("[")) {
                val entry = JSONObject().put("pkg", expectedPkg).put("path", apkPath).put("pin", pinnedFingerprint)
                synchronized(loaded) { loaded.edit().putString(expectedPkg.substringBefore('#'), entry.toString()).apply() }
            }
            answer
        } catch (e: HostFailure) {
            FailedHost.failure(e.kind, e.message ?: "")
        } finally {
            loads.decrementAndGet()
            touch()
            armIdle()
        }
    }

    /** The host loads inside the binder call, so only the end of its process ends a hanging one */
    private fun limitedLoad(service: IAniyomiHost, apkPath: String, expectedPkg: String, pinnedFingerprint: String): String {
        val target = service.asBinder()
        val over = AtomicBoolean(false)
        val late = AtomicBoolean(false)
        val limit = timer.schedule(Runnable {
            if (over.compareAndSet(false, true)) {
                late.set(true)
                killHost(target, "load of $expectedPkg took too long")
            }
        }, LOAD_TIMEOUT_MS, TimeUnit.MILLISECONDS)
        try {
            return service.load(apkPath, expectedPkg, pinnedFingerprint) ?: FailedHost.failure(FailedHost.KIND, "load: no answer")
        } catch (e: RemoteException) {
            dropped("load: ${e.javaClass.simpleName}", target)
            val kind = if (late.get()) TIMEOUT else if (wasKilled(target)) RESTARTED else CRASHED
            throw HostFailure(kind, e.message ?: e.javaClass.simpleName)
        } finally {
            over.set(true)
            limit.cancel(false)
        }
    }

    /** timeoutMs > 0: without an answer in time the call ends with "timeout" and the host process is killed (plan 10.5). */
    fun call(callId: String, sourceId: String, method: String, argsJson: String, timeoutMs: Long, onResult: (HostCallResult) -> Unit) {
        touch()
        pending[callId] = OpenCall(sourceId) { result ->
            touch()
            onResult(result)
            armIdle()
        }
        if (timeoutMs > 0) timer.schedule({ timedOut(callId, timeoutMs) }, timeoutMs, TimeUnit.MILLISECONDS)
        var target: IBinder? = null
        try {
            val service = host()
            val current = service.asBinder()
            target = current
            pending[callId]?.binder = current
            if (!pending.containsKey(callId)) return // ended while it waited for the bind: not sent any more
            // a binding let go before the call was marked did not see it
            if (synchronized(lock) { binder !== current }) {
                finish(callId, HostCallResult(RESTARTED, "the host was let go before the call", null, null))
                return
            }
            service.call(callId, sourceId, method, argsJson, callback)
        } catch (e: HostFailure) {
            finish(callId, HostCallResult(e.kind, e.message ?: "", null, null))
        } catch (e: RemoteException) {
            val gone = target ?: return
            dropped("call: ${e.javaClass.simpleName}", gone) // ends this call too, unless the binding was gone before
            finish(callId, HostCallResult(if (wasKilled(gone)) RESTARTED else CRASHED, e.message ?: e.javaClass.simpleName, null, null))
        } catch (e: RuntimeException) {
            // an entry left open would keep the host bound for good
            finish(callId, HostCallResult(FailedHost.KIND, e.message ?: e.javaClass.simpleName, null, null))
        }
    }

    fun cancel(callId: String) {
        // the host never answers a cancelled call; left open, its time limit would kill the process
        finish(callId, HostCallResult(FailedHost.KIND, "cancelled", null, null))
        val current = synchronized(lock) { host } ?: return
        try {
            current.cancel(callId)
        } catch (_: RemoteException) {
        }
    }

    fun unload(pkg: String) {
        synchronized(loaded) { loaded.edit().remove(pkg).apply() }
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
     *  unbinds, so an unheld host without open calls is let go now (a later call binds again). Called on the main
     *  thread, which takes no lock here: the idle thread does it. */
    fun backgrounded() {
        idleTimer.execute {
            synchronized(lock) { idleCheck?.cancel(false) }
            idleCheck(0L)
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
            if (busy() || quiet < quietMs) {
                Log.i(TAG, "idle: rearm pending=${pending.size} loads=${loads.get()} quietMs=$quiet")
                armIdle(if (busy()) IDLE_MS else IDLE_MS - quiet)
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
            // a call or load that started meanwhile is already counted (before host())
            if (busy() || SystemClock.elapsedRealtime() - lastUse < quietMs) {
                armIdle()
                return
            }
            Log.i(TAG, "idle: unbind quietMs=${SystemClock.elapsedRealtime() - lastUse}${if (quietMs == 0L) " background" else ""}")
            unbindLocked()
        }
    }

    private fun busy() = pending.isNotEmpty() || loads.get() > 0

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
        synchronized(lock) { host }?.let { return it }
        if (Looper.myLooper() == Looper.getMainLooper()) throw HostFailure(FailedHost.KIND, "bind on the main thread")
        synchronized(bindLock) {
            repeat(BIND_TRIES) {
                synchronized(lock) { host }?.let { return it }
                bind()?.let { return it }
            }
        }
        throw HostFailure(RESTARTED, "the host died $BIND_TRIES times while reloading the extensions")
    }

    /** One bind with the reload of the extensions; null when the process died over it. Holds only bindLock while it waits:
     *  the answer of bindService comes on the main thread. */
    private fun bind(): IAniyomiHost? {
        val connected = CountDownLatch(1)
        val service = AtomicReference<IBinder?>()
        val conn = object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
                service.set(binder)
                connected.countDown()
            }

            // main thread: never the lock
            override fun onServiceDisconnected(name: ComponentName?) {
                timer.execute { dropped("service disconnected", this) }
            }

            override fun onBindingDied(name: ComponentName?) {
                timer.execute { dropped("binding died", this) }
            }

            override fun onNullBinding(name: ComponentName?) = connected.countDown()
        }
        val intent = Intent(context, AniyomiHostService::class.java)
        if (!context.bindService(intent, conn, Context.BIND_AUTO_CREATE)) {
            runCatching { context.unbindService(conn) }
            throw HostFailure(FailedHost.KIND, "bindService refused")
        }
        if (!connected.await(BIND_TIMEOUT_S, TimeUnit.SECONDS)) {
            runCatching { context.unbindService(conn) }
            throw HostFailure(TIMEOUT, "no binder after $BIND_TIMEOUT_S s")
        }
        val bound = service.get()
        if (bound == null) {
            runCatching { context.unbindService(conn) }
            throw HostFailure(FailedHost.KIND, "null binder")
        }
        val recipient = IBinder.DeathRecipient { dropped("host process died", bound) }
        synchronized(lock) {
            death = recipient
            connection = conn
            binder = bound
        }
        try {
            bound.linkToDeath(recipient, 0)
        } catch (e: RemoteException) {
            dropped("host died while binding", bound)
            return null
        }
        val fresh = IAniyomiHost.Stub.asInterface(bound)
        if (!replay(fresh)) return null
        // offered only now: until here no call reaches the process, so a death was the reload's
        val ready = synchronized(lock) {
            if (binder === bound) {
                Log.i(TAG, "bound holds=$holds")
                host = fresh
                fresh
            } else null
        }
        armIdle()
        return ready
    }

    /** Loads every extension loaded before into a fresh host process; a failing one is logged and skipped. False when the
     *  process died or hung over one: that one is noted and, after RELOAD_CRASHES in a row, left out for RETRY_MS, so it
     *  does not take the others down with every bind. A load() of it that works clears the note. */
    private fun replay(fresh: IAniyomiHost): Boolean {
        for ((pkg, value) in loaded.all) {
            val entry = runCatching { JSONObject(value as String) }.getOrNull() ?: continue
            val path = entry.optString("path")
            if (!File(path).isFile) {
                synchronized(loaded) { loaded.edit().remove(pkg).apply() }
                continue
            }
            val sinceCrash = System.currentTimeMillis() - entry.optLong("crashedAt")
            if (entry.optInt("crashes") >= RELOAD_CRASHES && sinceCrash >= 0 && sinceCrash < RETRY_MS) {
                Log.w(TAG, "reload $pkg skipped: the host died over it ${entry.optInt("crashes")} times")
                continue
            }
            val answer = try {
                limitedLoad(fresh, path, entry.optString("pkg"), entry.optString("pin"))
            } catch (e: HostFailure) {
                Log.w(TAG, "reload $pkg: the host died (${e.kind})")
                updateLoaded(pkg) { it.put("crashes", it.optInt("crashes") + 1).put("crashedAt", System.currentTimeMillis()) }
                return false
            } catch (e: Exception) {
                Log.w(TAG, "reload $pkg failed", e)
                continue
            }
            if (!answer.trimStart().startsWith("[")) Log.w(TAG, "reload $pkg failed: $answer")
            if (!loaded.contains(pkg)) {
                runCatching { fresh.unload(pkg) } // removed meanwhile
            } else if (entry.has("crashes")) {
                updateLoaded(pkg) {
                    it.remove("crashes")
                    it.remove("crashedAt")
                }
            }
        }
        return true
    }

    /** Changes the entry of [pkg] in the loaded list, when it is still there */
    private fun updateLoaded(pkg: String, change: (JSONObject) -> Unit) {
        synchronized(loaded) {
            val entry = loaded.getString(pkg, null)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return
            change(entry)
            loaded.edit().putString(pkg, entry.toString()).apply()
        }
    }

    private fun timedOut(callId: String, timeoutMs: Long) {
        val open = pending.remove(callId) ?: return
        // still waiting for the bind: nothing of this call runs in the host
        open.binder?.let { killHost(it, "timeout $callId") }
        // answer only after the binding is gone, so a follow-up call binds a fresh process
        open.onResult(HostCallResult(TIMEOUT, "no answer after $timeoutMs ms", null, null))
    }

    /** Ends the host process behind [target] and every other call open in it with "restarted"; a process that is already
     *  gone is left alone */
    private fun killHost(target: IBinder, reason: String) {
        val name = "${context.packageName}:aniyomi"
        val pid = context.getSystemService(ActivityManager::class.java)?.runningAppProcesses?.firstOrNull { it.processName == name }?.pid
        synchronized(lock) {
            if (binder !== target) return
            Log.w(TAG, "killed: $reason")
            killed = target
            unbindLocked()
            pid?.let { android.os.Process.killProcess(it) }
        }
        endCalls(target, reason, RESTARTED)
    }

    private fun wasKilled(target: IBinder) = synchronized(lock) { killed === target }

    /** Forgets the binding (the next request binds again) and ends every call open in it.
     *  [from]: the binder or connection that reported it; a late report of an older binding is ignored. */
    private fun dropped(reason: String, from: Any) {
        val gone = synchronized(lock) {
            val current = binder ?: return
            if (from !== current && from !== connection) return
            Log.w(TAG, "dropped: $reason")
            unbindLocked()
            current
        }
        // whose call ended the process is only certain when nothing else ran in it
        val sources = pending.values.filter { it.binder === gone }.map { it.sourceId }.toSet()
        endCalls(gone, reason, if (sources.size > 1 || loads.get() > 0) RESTARTED else CRASHED)
    }

    private fun endCalls(gone: IBinder, reason: String, kind: String) {
        for ((callId, open) in pending) {
            if (open.binder === gone) finish(callId, HostCallResult(kind, reason, null, null))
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

        /** the process ended because of something else than this call */
        const val RESTARTED = "restarted"
        private const val TAG = "AniyomiClient"
        private const val LOADED_PREFS = "aniyomi-loaded"
        private val timer = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "aniyomi-timeout").apply { isDaemon = true } }
        private const val BIND_TIMEOUT_S = 20L
        private const val LOAD_TIMEOUT_MS = 45_000L
        private const val BIND_TRIES = 5
        private const val RELOAD_CRASHES = 2
        private const val RETRY_MS = 60 * 60_000L
        private const val IDLE_MS = 60_000L
        private const val BUSY_TIMEOUT_S = 5L

        // own thread: serverBusy waits up to 5 s and must not delay call timeouts
        private val idleTimer = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "aniyomi-idle").apply { isDaemon = true } }
    }
}

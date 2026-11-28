// geschrieben nach: Aniyomi-Plan 10.1 (Hülle des Zweitprozesses); Android Service-API
package com.seanime.coreaniyomi

import android.app.Service
import android.content.Intent
import android.os.IBinder
import android.os.Process
import android.util.Log

/** Runs in `:aniyomi` (AndroidManifest.xml). Only a shell: the binder comes from the host dex (HostDexLoader). */
class AniyomiHostService : Service() {
    private var binder: IBinder? = null

    override fun onBind(intent: Intent?): IBinder = binder ?: HostDexLoader.load(this).also { binder = it }

    // Only bound: after the app's last unbind (60 s idle, HostClient) the process ends, so the extensions' memory is
    // freed instead of lying frozen in the cache; the next bind starts a fresh process and HostClient reloads.
    override fun onDestroy() {
        Log.i("AniyomiHost", "service destroyed, ending :aniyomi")
        super.onDestroy()
        Process.killProcess(Process.myPid())
    }
}

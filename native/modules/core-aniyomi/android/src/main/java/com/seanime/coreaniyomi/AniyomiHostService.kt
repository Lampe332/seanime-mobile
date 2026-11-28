// geschrieben nach: Aniyomi-Plan 10.1 (Hülle des Zweitprozesses); Android Service-API
package com.seanime.coreaniyomi

import android.app.Service
import android.content.Intent
import android.os.IBinder

/** Runs in `:aniyomi` (AndroidManifest.xml). Only a shell: the binder comes from the host dex (HostDexLoader). */
class AniyomiHostService : Service() {
    private var binder: IBinder? = null

    override fun onBind(intent: Intent?): IBinder = binder ?: HostDexLoader.load(this).also { binder = it }
}

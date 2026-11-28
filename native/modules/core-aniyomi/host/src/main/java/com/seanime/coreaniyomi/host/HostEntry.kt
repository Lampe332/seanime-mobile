// geschrieben nach: Aniyomi-Plan 10.1 (a), Einstieg den HostDexLoader per Reflection aufruft
package com.seanime.coreaniyomi.host

import android.content.Context
import android.os.IBinder

/** Entry point of the host dex; HostDexLoader calls create(context) once per :aniyomi process. */
object HostEntry {
    @JvmStatic
    fun create(context: Context): IBinder {
        HostRuntime.init(context)
        return HostBinder(context.applicationContext)
    }
}

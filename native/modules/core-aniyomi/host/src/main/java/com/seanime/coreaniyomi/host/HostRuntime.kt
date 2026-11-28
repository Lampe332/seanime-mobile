// geschrieben nach: Aniyomi app/src/main/java/eu/kanade/tachiyomi/di/AppModule.kt und App.kt Z.96, Plan 10.1 (d)
package com.seanime.coreaniyomi.host

import android.app.Application
import android.content.Context
import android.os.Build
import android.webkit.WebView
import eu.kanade.tachiyomi.network.NetworkHelper
import eu.kanade.tachiyomi.network.NetworkPreferences
import kotlinx.serialization.json.Json
import kotlinx.serialization.protobuf.ProtoBuf
import okhttp3.OkHttp
import tachiyomi.core.common.preference.AndroidPreferenceStore
import uy.kohesive.injekt.Injekt
import uy.kohesive.injekt.api.InjektModule
import uy.kohesive.injekt.api.InjektRegistrar
import uy.kohesive.injekt.api.addSingleton
import uy.kohesive.injekt.api.addSingletonFactory
import uy.kohesive.injekt.api.get

/** Process-wide setup of the :aniyomi process: WebView suffix, OkHttp, then what extensions fetch through Injekt. */
object HostRuntime {
    @Volatile
    private var ready = false

    val json: Json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
    }

    @Synchronized
    fun init(context: Context) {
        if (ready) return
        val app = context.applicationContext as Application
        if (Build.VERSION.SDK_INT >= 28) WebView.setDataDirectorySuffix("aniyomi")
        OkHttp.initialize(app)
        Injekt.importModule(HostModule(app, json))
        ready = true
    }

    private class HostModule(val app: Application, val json: Json) : InjektModule {
        override fun InjektRegistrar.registerInjectables() {
            addSingleton(app)
            addSingletonFactory { json }
            addSingletonFactory<ProtoBuf> { ProtoBuf }
            addSingletonFactory { NetworkPreferences(AndroidPreferenceStore(app)) }
            addSingletonFactory { NetworkHelper(app, get()) }
        }
    }
}

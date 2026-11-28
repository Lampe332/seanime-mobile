// geschrieben nach: Aniyomi-Plan Lauf 0.5 (Probe Einstellungen, Probe OkHttp, Probe QuickJs); androidx.preference, OkHttp 5, quickjs-android
package com.seanime.coreaniyomi.host

import android.app.Application
import android.content.Context
import androidx.preference.EditTextPreference
import androidx.preference.ListPreference
import androidx.preference.PreferenceManager
import androidx.preference.SwitchPreferenceCompat
import app.cash.quickjs.QuickJs
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.ConfigurableAnimeSource
import eu.kanade.tachiyomi.network.NetworkHelper
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import uy.kohesive.injekt.Injekt
import uy.kohesive.injekt.api.get

/** Self test of the host (test and scratch app): what extensions need from the host process. Each probe answers "ok" or why not. */
object Probes {
    fun run(source: AnimeSource, argsJson: String): String {
        val context: Context = Injekt.get<Application>()
        val args = HostRuntime.json.decodeFromString<WireProbeArgs>(argsJson)
        return HostRuntime.json.encodeToString(WireProbes(prefs(context, source), okhttp(args.base), quickjs()))
    }

    private fun failure(e: Throwable) = "${e.javaClass.name}: ${e.message}".take(300)

    /** A preference screen with one list, one text and one switch entry, then the source's own entries */
    private fun prefs(context: Context, source: AnimeSource): String = try {
        val screen = PreferenceManager(context).createPreferenceScreen(context)
        screen.addPreference(ListPreference(context).apply {
            key = "selftest_list"
            title = "List"
            entries = arrayOf("A", "B")
            entryValues = arrayOf("a", "b")
            setDefaultValue("a")
        })
        screen.addPreference(EditTextPreference(context).apply {
            key = "selftest_text"
            title = "Text"
            setDefaultValue("")
        })
        screen.addPreference(SwitchPreferenceCompat(context).apply {
            key = "selftest_switch"
            title = "Switch"
            setDefaultValue(false)
        })
        (source as? ConfigurableAnimeSource)?.setupPreferenceScreen(screen)
        if (screen.preferenceCount >= 3) "ok" else "count=${screen.preferenceCount}"
    } catch (e: Throwable) {
        failure(e)
    }

    /** GET through NetworkHelper.client: the test server sets a cookie, the jar keeps it and sends it back */
    private fun okhttp(base: String): String = try {
        val client = Injekt.get<NetworkHelper>().client
        client.newCall(Request.Builder().url("$base/cookie/set").build()).execute().use {
            if (!it.isSuccessful) return "set http ${it.code}"
        }
        val check = "$base/cookie/check".toHttpUrl()
        val stored = client.cookieJar.loadForRequest(check).any { it.name == "selftest" && it.value == "1" }
        val echoed = client.newCall(Request.Builder().url(check).build()).execute().use { it.body.string().trim() }
        if (stored && echoed == "selftest=1") "ok" else "stored=$stored echo=$echoed"
    } catch (e: Throwable) {
        failure(e)
    }

    private fun quickjs(): String = try {
        val result = QuickJs.create().use { it.evaluate("1+1") }
        if ((result as? Number)?.toInt() == 2) "ok" else "result=$result"
    } catch (e: Throwable) {
        failure(e)
    }
}

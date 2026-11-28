// geschrieben nach: Aniyomi-Plan 10.5 Lauf 0.5 (neutrale Test-Quelle mit Suche gegen den Test-Server)
package com.seanime.testextension

import androidx.preference.EditTextPreference
import androidx.preference.ListPreference
import androidx.preference.PreferenceScreen
import androidx.preference.SwitchPreferenceCompat
import eu.kanade.tachiyomi.animesource.ConfigurableAnimeSource
import eu.kanade.tachiyomi.animesource.model.AnimeFilterList
import eu.kanade.tachiyomi.animesource.model.AnimesPage
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.online.AnimeHttpSource
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import okhttp3.Response
import org.jsoup.Jsoup

/** Searches the local test server (modules/core-aniyomi/test-server, reached from the emulator as 10.0.2.2). */
class TestSource : AnimeHttpSource(), ConfigurableAnimeSource {
    override val name = "Seanime Test Source"
    override val baseUrl = "http://10.0.2.2:8790"
    override val lang = "en"
    override val supportsLatest = false

    override fun searchAnimeRequest(page: Int, query: String, filters: AnimeFilterList): Request {
        val url = "$baseUrl/search".toHttpUrl().newBuilder()
            .addQueryParameter("q", query)
            .addQueryParameter("page", page.toString())
            .build()
        return Request.Builder().url(url).headers(headers).build()
    }

    override fun searchAnimeParse(response: Response): AnimesPage {
        val document = Jsoup.parse(response.body.string(), baseUrl)
        val animes = document.select("a.item").map { link ->
            SAnime.create().apply {
                url = link.attr("href")
                title = link.text()
            }
        }
        return AnimesPage(animes, false)
    }

    override fun setupPreferenceScreen(screen: PreferenceScreen) {
        val context = screen.context
        screen.addPreference(ListPreference(context).apply {
            key = "test_quality"
            title = "Quality"
            entries = arrayOf("1080p", "720p")
            entryValues = arrayOf("1080", "720")
            setDefaultValue("1080")
        })
        screen.addPreference(EditTextPreference(context).apply {
            key = "test_domain"
            title = "Domain"
            setDefaultValue(baseUrl)
        })
        screen.addPreference(SwitchPreferenceCompat(context).apply {
            key = "test_switch"
            title = "Switch"
            setDefaultValue(true)
        })
    }
}

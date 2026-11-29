// geschrieben nach: Aniyomi-Plan 10.5 Lauf 0.5 (neutrale Test-Quelle mit Suche gegen den Test-Server), Phase 1 Prüfung
// am Emulator (Folgen, Video nur mit Header X-Test-Video und dem bei der Suche gesetzten Cookie, Untertitel-Spur)
package com.seanime.testextension

import androidx.preference.EditTextPreference
import androidx.preference.ListPreference
import androidx.preference.PreferenceScreen
import androidx.preference.SwitchPreferenceCompat
import eu.kanade.tachiyomi.animesource.ConfigurableAnimeSource
import eu.kanade.tachiyomi.animesource.model.AnimeFilterList
import eu.kanade.tachiyomi.animesource.model.AnimesPage
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import eu.kanade.tachiyomi.animesource.model.Track
import eu.kanade.tachiyomi.animesource.model.Video
import eu.kanade.tachiyomi.animesource.online.AnimeHttpSource
import okhttp3.Headers
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Request
import okhttp3.Response
import org.jsoup.Jsoup

/** Searches the local test server (modules/core-aniyomi/test-server, reached as 127.0.0.1 via adb reverse tcp:8790 tcp:8790). */
class TestSource : AnimeHttpSource(), ConfigurableAnimeSource {
    override val name = "Seanime Test Source"
    override val baseUrl = "http://127.0.0.1:8790"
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

    // every request carries the header; the server hands out the protected video only with it and the search cookie
    override fun headersBuilder(): Headers.Builder = super.headersBuilder().add("X-Test-Video", "1")

    override fun animeDetailsRequest(anime: SAnime): Request = Request.Builder().url(baseUrl + anime.url).headers(headers).build()

    override fun animeDetailsParse(response: Response): SAnime {
        val document = Jsoup.parse(response.body.string(), baseUrl)
        return SAnime.create().apply {
            title = document.selectFirst("h1")?.text().orEmpty()
            description = document.selectFirst("p.description")?.text()
            status = SAnime.COMPLETED
            initialized = true
        }
    }

    override fun episodeListRequest(anime: SAnime): Request =
        Request.Builder().url("$baseUrl${anime.url}/episodes").headers(headers).build()

    // newest first, as sources deliver them; the special has no data-num, so its number stays unset
    override fun episodeListParse(response: Response): List<SEpisode> {
        val document = Jsoup.parse(response.body.string(), baseUrl)
        return document.select("a.episode").map { link ->
            SEpisode.create().apply {
                url = link.attr("href")
                name = link.text()
                link.attr("data-num").toFloatOrNull()?.let { episode_number = it }
                date_upload = link.attr("data-date").toLongOrNull() ?: 0L
            }
        }
    }

    override fun videoListRequest(episode: SEpisode): Request =
        Request.Builder().url("$baseUrl${episode.url}/videos").headers(headers).build()

    override fun videoListParse(response: Response): List<Video> {
        val document = Jsoup.parse(response.body.string(), baseUrl)
        return document.select("video").map { tag ->
            val src = tag.absUrl("src")
            val subtitles = tag.select("track[kind=subtitles]").map { Track(it.absUrl("src"), it.attr("label")) }
            Video(src, tag.attr("data-quality"), src, headers, subtitles, emptyList())
        }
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

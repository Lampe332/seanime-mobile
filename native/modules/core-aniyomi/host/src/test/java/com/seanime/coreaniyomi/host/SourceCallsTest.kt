package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.animesource.model.FetchType
import eu.kanade.tachiyomi.animesource.model.Hoster
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import eu.kanade.tachiyomi.animesource.model.Track
import eu.kanade.tachiyomi.animesource.model.Video
import eu.kanade.tachiyomi.animesource.online.AnimeHttpSource
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import mihon.core.common.extensions.EMPTY
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.Headers
import okhttp3.HttpUrl
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private const val UA = "TestAgent/1.0"
private const val CDN = "https://cdn.example.invalid"

/** Cookies for every url of cdn.example.invalid */
private object TestJar : CookieJar {
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) = Unit
    override fun loadForRequest(url: HttpUrl): List<Cookie> =
        if (url.host != "cdn.example.invalid") emptyList()
        else listOf(cookie("pass", "1"), cookie("seen", "yes"))

    private fun cookie(name: String, value: String) =
        Cookie.Builder().name(name).value(value).domain("cdn.example.invalid").build()
}

private abstract class TestSource : AnimeHttpSource() {
    override val name = "Test"
    override val lang = "en"
    override val baseUrl = "https://site.example.invalid"
    override val supportsLatest = false
    override fun headersBuilder(): Headers.Builder = Headers.Builder().add("User-Agent", UA)
}

/** Old interface (ext lib < 16): getVideoList(episode), sortVideos by resolution, resolveVideo may fail */
private class OldSource : TestSource() {
    var lastAnime: SAnime? = null

    override suspend fun getEpisodeList(anime: SAnime): List<SEpisode> {
        lastAnime = anime
        return listOf(
            SEpisode.create().apply { url = "/ep/2"; name = "Episode 2"; episode_number = 2f; date_upload = 1_700_000_000_000 },
            SEpisode.create().apply { url = "/ep/x"; name = "Special"; scanlator = "Group" },
        )
    }

    override suspend fun getVideoList(episode: SEpisode): List<Video> = listOf(
        Video(videoUrl = "$CDN/${episode.url.substringAfterLast('/')}/480.mp4", videoTitle = "480p", resolution = 480),
        Video(videoUrl = "$CDN/drop.mp4", videoTitle = "broken", resolution = 2160),
        Video(
            videoUrl = "$CDN/1080.m3u8", videoTitle = "1080p", resolution = 1080,
            headers = Headers.headersOf("Referer", "https://site.example.invalid/", "Cookie", "pass=0"),
            subtitleTracks = listOf(Track("$CDN/en.vtt", "English")),
            audioTracks = listOf(Track("$CDN/ja.m4a", "Japanese")),
            mpvArgs = listOf("demuxer-max-bytes" to "50M"),
        ),
    )

    override fun List<Video>.sortVideos(): List<Video> = sortedByDescending { it.resolution ?: 0 }

    override suspend fun resolveVideo(video: Video): Video? = when {
        video.videoUrl.endsWith("drop.mp4") -> throw IllegalStateException("kaputt")
        else -> video.copy(videoUrl = video.videoUrl + "?ok=1")
    }
}

/** New interface (ext lib 16+): hosters, one with videos, one lazy, one failing; old-style Video with url "null" */
private class NewSource : TestSource() {
    override suspend fun getHosterList(episode: SEpisode): List<Hoster> = listOf(
        Hoster(hosterName = "A", videoList = listOf(Video(videoUrl = "$CDN/a.mp4", videoTitle = "A 720p", initialized = true)), memo = JsonObject.EMPTY),
        Hoster(hosterUrl = "$CDN/b", hosterName = "B", lazy = true, memo = JsonObject.EMPTY),
        Hoster(hosterUrl = "$CDN/c", hosterName = "C", memo = JsonObject.EMPTY),
    )

    override fun List<Hoster>.sortHosters(): List<Hoster> = sortedByDescending { it.hosterName }

    override suspend fun getVideoList(hoster: Hoster): List<Video> = when (hoster.hosterName) {
        "B" -> listOf(Video("$CDN/b/page", "B 1080p", null as String?, subtitleTracks = emptyList()), Video(videoUrl = "http://127.0.0.1:8123/b.m3u8", videoTitle = "B local"))
        else -> throw IllegalStateException("Hoster C down")
    }

    override suspend fun getVideoUrl(video: Video): String = "$CDN/b/resolved.mp4"

    override suspend fun resolveVideo(video: Video): Video? = video.copy(videoTitle = video.videoTitle + " ok")
}

private class FailingSource : TestSource() {
    override suspend fun getHosterList(episode: SEpisode): List<Hoster> = listOf(Hoster(hosterUrl = "$CDN/x", hosterName = "X", memo = JsonObject.EMPTY))
    override suspend fun getVideoList(hoster: Hoster): List<Video> = throw IllegalStateException("alles down")
}

class SourceCallsTest {
    private fun parse(json: String) = HostRuntime.json.parseToJsonElement(json)
    private fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content
    private val episodeArgs = """{"episode":{"url":"/ep/7","name":"Episode 7","number":7,"memo":"{\"k\":1}"}}"""

    @Test
    fun episodeMapsToWire() {
        val ep = SEpisode.create().apply {
            url = "/ep/12"; name = "Episode 12.5"; episode_number = 12.5f; date_upload = 1_600_000_000_000
            scanlator = "Group"
        }
        val json = parse(HostRuntime.json.encodeToString(SourceCalls.wire(ep))).jsonObject
        assertEquals("/ep/12", json.text("url"))
        assertEquals(12.5, json.getValue("number").jsonPrimitive.double, 0.0)
        assertEquals(1_600_000_000_000, json.getValue("date").jsonPrimitive.long)
        assertEquals("Group", json.text("scanlator"))
        assertFalse("memo" in json)

        val unknown = SourceCalls.wire(SEpisode.create().apply { url = "/u"; name = "U"; episode_number = 0.1f })
        assertEquals(0.1, unknown.number, 0.0)
        val none = parse(HostRuntime.json.encodeToString(SourceCalls.wire(SEpisode.create().apply { url = "/n"; name = "N" }))).jsonObject
        assertEquals(-1.0, none.getValue("number").jsonPrimitive.double, 0.0)
        assertFalse("date" in none)
        assertFalse("scanlator" in none)
    }

    @Test
    fun episodeRoundTripsFromWire() {
        val ep = SourceCalls.episode(WireEpisode(url = "/ep/3", name = "E3", number = 3.0, date = 5, memo = """{"id":"x"}"""))
        assertEquals(3f, ep.episode_number)
        assertEquals(5L, ep.date_upload)
        assertEquals("x", ep.memo.getValue("id").jsonPrimitive.content)
        assertTrue(SourceCalls.episode(WireEpisode(url = "/e", name = "E", number = -1.0, memo = "kein json")).memo.isEmpty())
    }

    @Test
    fun animeCarriesFetchType() {
        val encoded = parse(HostRuntime.json.encodeToString(WireAnime(url = "/a", title = "A"))).jsonObject
        assertEquals("episodes", encoded.text("fetchType"))
        val decoded = HostRuntime.json.decodeFromString<WireAnime>("""{"url":"/a","title":"A"}""")
        assertEquals("episodes", decoded.fetchType)
    }

    @Test
    fun episodesCallPassesAnimeAndAnswersArray() = runBlocking {
        val source = OldSource()
        val args = """{"anime":{"url":"/anime/1","title":"T","thumbnail":"$CDN/t.jpg","memo":"{\"k\":\"v\"}","fetchType":"seasons"}}"""
        val list = parse(SourceCalls.episodes(source, args)).jsonArray
        val anime = source.lastAnime!!
        assertEquals("/anime/1", anime.url)
        assertEquals(FetchType.Seasons, anime.fetch_type)
        assertEquals("v", anime.memo.getValue("k").jsonPrimitive.content)
        assertEquals(2, list.size)
        assertEquals(2.0, list[0].jsonObject.getValue("number").jsonPrimitive.double, 0.0)
        assertEquals(-1.0, list[1].jsonObject.getValue("number").jsonPrimitive.double, 0.0)
        assertEquals("Special", list[1].jsonObject.text("name"))
    }

    @Test
    fun headersCarryCookiesAndUserAgent() {
        val source = Headers.headersOf("User-Agent", UA)
        val own = Video(videoUrl = "$CDN/v.mp4", headers = Headers.headersOf("Referer", "https://site.example.invalid/", "cookie", "pass=0"))
        val headers = SourceCalls.headersFor(own, source, TestJar)
        assertEquals("https://site.example.invalid/", headers["Referer"])
        assertEquals(UA, headers["User-Agent"])
        assertEquals("pass=0; seen=yes", headers["cookie"])

        val plain = SourceCalls.headersFor(Video(videoUrl = "$CDN/v.mp4"), source, TestJar)
        assertEquals(mapOf("User-Agent" to UA, "Cookie" to "pass=1; seen=yes"), plain)

        val customUa = Video(videoUrl = "https://other.example.invalid/v.mp4", headers = Headers.headersOf("user-agent", "Own/2"))
        assertEquals(mapOf("user-agent" to "Own/2"), SourceCalls.headersFor(customUa, source, TestJar))
    }

    @Test
    fun detectsLocalServer() {
        assertTrue(SourceCalls.needsHostServer("http://127.0.0.1:8123/v.m3u8"))
        assertTrue(SourceCalls.needsHostServer("http://localhost:9000/master.m3u8"))
        assertTrue(SourceCalls.needsHostServer("http://[::1]:9000/a.mp4"))
        assertFalse(SourceCalls.needsHostServer("$CDN/v.mp4"))
        assertFalse(SourceCalls.needsHostServer("https://localhost.example.invalid/v.mp4"))
        assertFalse(SourceCalls.needsHostServer("content://media/1"))
    }

    @Test
    fun oldInterfaceSortsResolvesAndMaps() = runBlocking {
        val source = OldSource()
        assertFalse(SourceCalls.hasHosters(source))
        val list = parse(SourceCalls.videos(source, episodeArgs, TestJar)).jsonArray.map { it.jsonObject }
        assertEquals(listOf("1080p", "480p"), list.map { it.text("title") })
        val best = list[0]
        assertEquals("$CDN/1080.m3u8?ok=1", best.text("url"))
        assertEquals("", best.text("hoster"))
        assertEquals(1080, best.getValue("resolution").jsonPrimitive.int)
        val headers = best.getValue("headers").jsonObject
        assertEquals("pass=0; seen=yes", headers.text("Cookie"))
        assertEquals(UA, headers.text("User-Agent"))
        assertEquals("https://site.example.invalid/", headers.text("Referer"))
        assertEquals("English", best.getValue("subtitles").jsonArray[0].jsonObject.text("lang"))
        assertEquals("$CDN/ja.m4a", best.getValue("audios").jsonArray[0].jsonObject.text("url"))
        assertEquals(JsonArray(listOf(parse("""["demuxer-max-bytes","50M"]"""))), best.getValue("mpvArgs"))
        assertFalse(best.getValue("needsHostServer").jsonPrimitive.boolean)
        assertEquals("$CDN/7/480.mp4?ok=1", list[1].text("url"))
        assertEquals(480, list[1].getValue("resolution").jsonPrimitive.int)
    }

    @Test
    fun newInterfaceLoadsEveryHoster() = runBlocking {
        val source = NewSource()
        assertTrue(SourceCalls.hasHosters(source))
        val list = parse(SourceCalls.videos(source, episodeArgs, TestJar)).jsonArray.map { it.jsonObject }
        assertEquals(listOf("B", "B", "A"), list.map { it.text("hoster") })
        assertEquals(listOf("B 1080p ok", "B local ok", "A 720p"), list.map { it.text("title") })
        assertEquals("$CDN/b/resolved.mp4", list[0].text("url"))
        assertTrue(list[1].getValue("needsHostServer").jsonPrimitive.boolean)
        assertEquals(mapOf("User-Agent" to UA), list[1].getValue("headers").jsonObject.mapValues { it.value.jsonPrimitive.content })
        assertNull(list[2]["resolution"])
        assertEquals("pass=1; seen=yes", list[2].getValue("headers").jsonObject.text("Cookie"))
    }

    @Test
    fun allHostersFailingRaisesTheError() = runBlocking {
        val error = runCatching { SourceCalls.videos(FailingSource(), episodeArgs, TestJar) }.exceptionOrNull()
        assertEquals("alles down", error?.message)
    }
}

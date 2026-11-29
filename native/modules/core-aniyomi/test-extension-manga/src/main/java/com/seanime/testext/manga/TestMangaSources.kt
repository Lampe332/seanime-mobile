// geschrieben nach: Aniyomi-Plan 11.6 (Test-Manga-Erweiterung: "Test Plain" und "Test Coded" gegen den Test-Server)
package com.seanime.testext.manga

import eu.kanade.tachiyomi.source.MangaSource
import eu.kanade.tachiyomi.source.SourceFactory
import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.MangasPage
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.online.HttpSource
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONArray
import org.json.JSONObject
import org.jsoup.Jsoup

/** Both test sources of the APK. */
class TestMangaFactory : SourceFactory {
    override fun createSources(): List<MangaSource> = listOf(TestPlain(), TestCoded())
}

/** Same data for both sources; [mode] picks plain PNGs or XOR-coded images on the server. */
abstract class TestMangaSource(override val name: String, private val mode: String) : HttpSource() {
    override val baseUrl = "http://127.0.0.1:8790"
    override val lang = "en"
    override val supportsLatest = false

    private fun url(path: String, vararg query: Pair<String, String>): String {
        val builder = "$baseUrl$path".toHttpUrl().newBuilder().addQueryParameter("mode", mode)
        query.forEach { (k, v) -> builder.addQueryParameter(k, v) }
        return builder.build().toString()
    }

    private fun get(url: String) = Request.Builder().url(url).headers(headers).build()

    private fun absolute(path: String) = if (path.startsWith("http")) path else baseUrl + path

    override fun popularMangaRequest(page: Int) = searchMangaRequest(page, "", FilterList())

    override fun popularMangaParse(response: Response) = searchMangaParse(response)

    override fun latestUpdatesRequest(page: Int) = searchMangaRequest(page, "", FilterList())

    override fun latestUpdatesParse(response: Response) = searchMangaParse(response)

    override fun searchMangaRequest(page: Int, query: String, filters: FilterList) =
        get(url("/manga/search", "q" to query, "page" to page.toString()))

    override fun searchMangaParse(response: Response): MangasPage {
        val json = JSONObject(response.body.string())
        val list = json.getJSONArray("mangas")
        val mangas = (0 until list.length()).map { manga(list.getJSONObject(it)) }
        return MangasPage(mangas, json.optBoolean("hasNextPage", false))
    }

    private fun manga(obj: JSONObject) = SManga.create().apply {
        url = obj.getString("url")
        title = obj.getString("title")
        thumbnail_url = obj.optString("thumbnail").takeIf { it.isNotEmpty() }?.let(::absolute)
        description = obj.optString("description").takeIf { it.isNotEmpty() }
        initialized = true
    }

    override fun mangaDetailsRequest(manga: SManga) = get(url(manga.url))

    override fun mangaDetailsParse(response: Response) = manga(JSONObject(response.body.string()))

    override fun chapterListRequest(manga: SManga) = get(url(manga.url + "/chapters"))

    /** Server order: newest first */
    override fun chapterListParse(response: Response): List<SChapter> {
        val list = JSONArray(response.body.string())
        return (0 until list.length()).map { i -> chapter(list.getJSONObject(i)) }
    }

    private fun chapter(obj: JSONObject) = SChapter.create().apply {
        url = obj.getString("url")
        name = obj.getString("name")
        chapter_number = obj.optDouble("number", -1.0).toFloat()
        date_upload = obj.optLong("date", 0L)
        scanlator = obj.optString("scanlator").takeIf { it.isNotEmpty() }
    }

    override fun chapterPageParse(response: Response) = chapter(JSONObject(response.body.string()))

    override fun pageListRequest(chapter: SChapter) = get(url(chapter.url + "/pages"))

    /** A page has imageUrl, or only url to an HTML page for imageUrlParse */
    override fun pageListParse(response: Response): List<Page> {
        val list = JSONArray(response.body.string())
        return (0 until list.length()).map { i ->
            val obj = list.getJSONObject(i)
            val image = obj.optString("imageUrl")
            Page(obj.getInt("index"), obj.optString("url").takeIf { it.isNotEmpty() }?.let(::absolute) ?: "",
                image.takeIf { it.isNotEmpty() }?.let(::absolute))
        }
    }

    override fun imageUrlParse(response: Response): String {
        val document = Jsoup.parse(response.body.string(), baseUrl)
        return document.selectFirst("img#page")?.absUrl("src")?.takeIf { it.isNotEmpty() }
            ?: error("no img#page")
    }

    override fun getChapterUrl(chapter: SChapter) = baseUrl + chapter.url
}

class TestPlain : TestMangaSource("Test Plain", "plain")

/** Images need X-Test-Page: 1 and are XOR 0x5A coded; the client's interceptor adds the header and decodes them */
class TestCoded : TestMangaSource("Test Coded", "coded") {
    override val client: OkHttpClient by lazy {
        network.client.newBuilder().addInterceptor(::decode).build()
    }

    private fun decode(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (!request.url.encodedPath.startsWith(CODED_PATH)) return chain.proceed(request)
        val response = chain.proceed(request.newBuilder().header("X-Test-Page", "1").build())
        if (!response.isSuccessful) return response
        val bytes = response.body.bytes()
        for (i in bytes.indices) bytes[i] = (bytes[i].toInt() xor KEY).toByte()
        return response.newBuilder()
            .header("Content-Type", PNG)
            .header("Content-Length", bytes.size.toString())
            .body(bytes.toResponseBody(PNG.toMediaType()))
            .build()
    }

    private companion object {
        const val CODED_PATH = "/manga/img/coded/"
        const val KEY = 0x5A
        const val PNG = "image/png"
    }
}

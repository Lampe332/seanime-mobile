// geschrieben nach: Aniyomi-Plan 11.2 (b) (mangaSearch, mangaChapters, mangaPages; Kodierung der IDs, Kapitelnummer-Regeln)
package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import okio.ByteString.Companion.decodeBase64
import okio.ByteString.Companion.encodeUtf8
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

@Serializable
data class WireMangaSearchArgs(val query: String = "", val page: Int = 1)

@Serializable
data class WireManga(val id: String, val title: String, val image: String? = null)

/** mangaPopular / mangaLatest: the search hits of one page */
@Serializable
data class WireMangaPage(val mangas: List<WireManga>, val hasNextPage: Boolean)

@Serializable
data class WireMangaChaptersArgs(val mangaId: String)

/** chapter: number as text; index 0 is the oldest chapter; updatedAt: ISO-8601 UTC */
@Serializable
data class WireChapter(
    val id: String,
    val url: String,
    val title: String,
    val chapter: String,
    val index: Int,
    val scanlator: String? = null,
    val updatedAt: String? = null,
)

@Serializable
data class WireMangaPagesArgs(val chapterId: String)

@Serializable
data class WirePage(val index: Int, val url: String, val imageUrl: String? = null)

@Serializable
data class WireImageUrlArgs(val index: Int, val url: String)

@Serializable
data class WireImageUrl(val imageUrl: String)

@Serializable
data class MangaKey(@SerialName("u") val url: String, @SerialName("t") val title: String)

@Serializable
data class ChapterKey(@SerialName("u") val url: String, @SerialName("n") val name: String, @SerialName("m") val mangaId: String)

/** JSON forms of the manga calls and the base64url ids of manga and chapters */
object MangaWire {
    private val NUMBER = Regex("""\d+(?:\.\d+)?""")

    fun encode(text: String): String = text.encodeUtf8().base64Url().trimEnd('=')

    fun decode(id: String): String =
        id.decodeBase64()?.utf8() ?: throw HostFailure("source", "ungültige Kennung")

    fun mangaId(manga: SManga): String =
        encode(HostRuntime.json.encodeToString(MangaKey(manga.url, manga.title)))

    fun mangaKey(id: String): MangaKey = parse { HostRuntime.json.decodeFromString<MangaKey>(decode(id)) }

    fun chapterId(chapter: SChapter, mangaId: String): String =
        encode(HostRuntime.json.encodeToString(ChapterKey(chapter.url, chapter.name, mangaId)))

    fun chapterKey(id: String): ChapterKey = parse { HostRuntime.json.decodeFromString<ChapterKey>(decode(id)) }

    fun manga(id: String): SManga = mangaKey(id).let { key ->
        SManga.create().apply {
            url = key.url
            title = key.title
        }
    }

    fun chapter(id: String): SChapter = chapterKey(id).let { key ->
        SChapter.create().apply {
            url = key.url
            name = key.name
        }
    }

    fun wire(manga: SManga) = WireManga(
        id = mangaId(manga),
        title = manga.title,
        image = manga.thumbnail_url?.takeIf { it.isNotBlank() },
    )

    /** Source order is newest first; the answer is oldest first with index 0 for the oldest chapter */
    fun chapters(list: List<SChapter>, mangaId: String, urlOf: (SChapter) -> String): List<WireChapter> =
        list.asReversed().mapIndexed { index, chapter ->
            WireChapter(
                id = chapterId(chapter, mangaId),
                url = urlOf(chapter),
                title = chapter.name,
                chapter = number(chapter, index),
                index = index,
                scanlator = chapter.scanlator?.takeIf { it.isNotBlank() },
                updatedAt = chapter.date_upload.takeIf { it > 0 }?.let(::iso),
            )
        }

    /** chapter_number when at least 0 (no trailing ".0"), else the first number in the name, else index + 1 */
    fun number(chapter: SChapter, index: Int): String {
        val n = chapter.chapter_number
        if (n.isFinite() && n >= 0f) return n.toString().removeSuffix(".0")
        val found = NUMBER.find(chapter.name)?.value ?: return (index + 1).toString()
        return found.toDoubleOrNull()?.toString()?.removeSuffix(".0") ?: found
    }

    fun wire(page: Page) = WirePage(page.index, page.url, page.imageUrl?.takeIf { it.isNotBlank() })

    fun iso(millis: Long): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        .apply { timeZone = TimeZone.getTimeZone("UTC") }
        .format(Date(millis))

    private fun <T> parse(block: () -> T): T =
        try {
            block()
        } catch (e: HostFailure) {
            throw e
        } catch (e: Exception) {
            throw HostFailure("source", "ungültige Kennung: ${e.message}", e)
        }
}

// geschrieben nach: Aniyomi-Plan 11.2 (b); Ablauf nach Aniyomi app/src/main/java/eu/kanade/tachiyomi/ui/reader/loader/HttpPageLoader.kt
// (getImageUrl bei fehlender imageUrl) und den Aufrufen von prepareNewChapter beim Abgleich der Kapitel
package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.source.CatalogueSource
import eu.kanade.tachiyomi.source.MangaSource
import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.online.HttpSource
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout

/** The manga calls a source answers; every answer is a JSON string. */
object MangaCalls {
    const val SEARCH_MS = 30_000L
    const val CHAPTERS_MS = 45_000L
    const val PAGES_MS = 45_000L
    const val IMAGE_URL_MS = 30_000L

    /** getSearchManga(1, query, getFilterList()); page is always 1 */
    suspend fun search(source: MangaSource, argsJson: String): String = limited(SEARCH_MS, "Suche") {
        val catalogue = source as? CatalogueSource
            ?: throw HostFailure("unsupported", "Quelle ${source.id} kann nicht suchen")
        val args = HostRuntime.json.decodeFromString<WireMangaSearchArgs>(argsJson.ifBlank { "{}" })
        val page = catalogue.getSearchManga(1, args.query, catalogue.getFilterList())
        HostRuntime.json.encodeToString(page.mangas.map(MangaWire::wire))
    }

    /** mangaPopular {page} -> WireMangaPage, the source's popular list */
    suspend fun popular(source: MangaSource, argsJson: String): String = limited(SEARCH_MS, "Beliebt-Liste") {
        val catalogue = source as? CatalogueSource
            ?: throw HostFailure("unsupported", "Quelle ${source.id} hat keine Listen")
        val args = HostRuntime.json.decodeFromString<WireBrowseArgs>(argsJson.ifBlank { "{}" })
        val page = catalogue.getPopularManga(args.page)
        HostRuntime.json.encodeToString(WireMangaPage(page.mangas.map(MangaWire::wire), page.hasNextPage))
    }

    /** mangaLatest {page} -> WireMangaPage; a source without supportsLatest is unsupported */
    suspend fun latest(source: MangaSource, argsJson: String): String = limited(SEARCH_MS, "Neu-Liste") {
        val catalogue = source as? CatalogueSource
            ?: throw HostFailure("unsupported", "Quelle ${source.id} hat keine Listen")
        if (!catalogue.supportsLatest) throw HostFailure("unsupported", "Quelle ${source.id} hat keine neuesten Eintraege")
        val args = HostRuntime.json.decodeFromString<WireBrowseArgs>(argsJson.ifBlank { "{}" })
        val page = catalogue.getLatestUpdates(args.page)
        HostRuntime.json.encodeToString(WireMangaPage(page.mangas.map(MangaWire::wire), page.hasNextPage))
    }

    /** getMangaUpdate for the chapters alone (lib 1.4/1.5: getChapterList behind it), prepareNewChapter for each, oldest first */
    suspend fun chapters(source: MangaSource, argsJson: String): String = limited(CHAPTERS_MS, "Kapitelliste") {
        val args = HostRuntime.json.decodeFromString<WireMangaChaptersArgs>(argsJson)
        val manga = MangaWire.manga(args.mangaId)
        val http = source as? HttpSource
        val list = source.getMangaUpdate(manga, emptyList(), fetchDetails = false, fetchChapters = true).chapters
        if (http != null) list.forEach { http.prepareNewChapter(it, manga) }
        val answer = MangaWire.chapters(list, args.mangaId) { chapter -> chapterUrl(http, chapter) }
        HostRuntime.json.encodeToString(answer)
    }

    suspend fun pages(source: MangaSource, argsJson: String): String = limited(PAGES_MS, "Seitenliste") {
        val args = HostRuntime.json.decodeFromString<WireMangaPagesArgs>(argsJson)
        HostRuntime.json.encodeToString(source.getPageList(MangaWire.chapter(args.chapterId)).map(MangaWire::wire))
    }

    /** getImageUrl for a page without imageUrl (HttpPageLoader order) */
    suspend fun imageUrl(source: MangaSource, argsJson: String): String = limited(IMAGE_URL_MS, "Bildadresse") {
        val http = source as? HttpSource
            ?: throw HostFailure("unsupported", "Quelle ${source.id} hat keine Bildadressen")
        val args = HostRuntime.json.decodeFromString<WireImageUrlArgs>(argsJson)
        val url = http.getImageUrl(Page(args.index, args.url))
        if (url.isBlank()) throw HostFailure("source", "leere Bildadresse")
        HostRuntime.json.encodeToString(WireImageUrl(url))
    }

    /** getChapterUrl, on failure baseUrl + chapter.url */
    private fun chapterUrl(http: HttpSource?, chapter: eu.kanade.tachiyomi.source.model.SChapter): String {
        if (http == null) return chapter.url
        return try {
            http.getChapterUrl(chapter)
        } catch (e: Exception) {
            http.baseUrl + chapter.url
        }
    }

    private suspend fun <T> limited(ms: Long, what: String, block: suspend () -> T): T =
        try {
            withTimeout(ms) { block() }
        } catch (e: TimeoutCancellationException) {
            throw HostFailure("timeout", "$what nach ${ms / 1000} s abgebrochen", e)
        }
}

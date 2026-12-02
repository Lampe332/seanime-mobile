package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.source.MangaSource
import eu.kanade.tachiyomi.source.Source
import eu.kanade.tachiyomi.source.model.FilterList
import eu.kanade.tachiyomi.source.model.MangasPage
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import eu.kanade.tachiyomi.source.model.SMangaUpdate
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private fun chapter(n: Int) = SChapter.create().apply {
    url = "/c/$n"
    name = "Chapter $n"
    chapter_number = n.toFloat()
}

/** A source as extensions-lib 1.6 has it: the lists and getMangaUpdate, no getChapterList */
private class Lib16Source : Source {
    override val id = 16L
    override val name = "Lib 1.6"
    override val lang = "en"
    override val supportsLatest = false
    var asked: Pair<Boolean, Boolean>? = null

    override suspend fun getPopularManga(page: Int) = MangasPage(emptyList(), false)

    override suspend fun getLatestUpdates(page: Int) = MangasPage(emptyList(), false)

    override suspend fun getSearchManga(page: Int, query: String, filters: FilterList) = MangasPage(emptyList(), false)

    override suspend fun getMangaUpdate(
        manga: SManga,
        chapters: List<SChapter>,
        fetchDetails: Boolean,
        fetchChapters: Boolean,
    ): SMangaUpdate {
        asked = fetchDetails to fetchChapters
        return SMangaUpdate(manga, listOf(chapter(2), chapter(1)))
    }
}

/** A source as lib 1.5 has it: getChapterList */
private class Lib15Source : MangaSource {
    override val id = 15L
    override val name = "Lib 1.5"
    override val lang = "en"

    override suspend fun getChapterList(manga: SManga) = listOf(chapter(3))
}

class MangaCallsTest {
    private fun chapters(source: MangaSource): List<WireChapter> {
        val manga = SManga.create().apply {
            url = "/m"
            title = "M"
        }
        val args = HostRuntime.json.encodeToString(WireMangaChaptersArgs(MangaWire.mangaId(manga)))
        return HostRuntime.json.decodeFromString<List<WireChapter>>(runBlocking { MangaCalls.chapters(source, args) })
    }

    @Test
    fun lib16SourceAnswersThroughGetMangaUpdate() {
        val source = Lib16Source()
        assertEquals(listOf("Chapter 1", "Chapter 2"), chapters(source).map { it.title })
        assertEquals(false to true, source.asked)
        assertTrue(source.getFilterList().isEmpty())
    }

    @Test
    fun olderSourceStillAnswersThroughGetChapterList() {
        assertEquals(listOf("3"), chapters(Lib15Source()).map { it.chapter })
    }

    @Test
    fun memoStartsEmptyAndIsCopied() {
        assertTrue(SManga.create().memo.isEmpty())
        val memo = JsonObject(mapOf("k" to JsonPrimitive("v")))
        val manga = SManga.create().apply {
            url = "/m"
            title = "M"
            this.memo = memo
        }
        assertEquals(memo, manga.copy().memo)
        val from = chapter(1).apply { this.memo = memo }
        assertEquals(memo, SChapter.create().apply { copyFrom(from) }.memo)
    }
}

package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.source.model.Page
import eu.kanade.tachiyomi.source.model.SChapter
import eu.kanade.tachiyomi.source.model.SManga
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test

class MangaWireTest {
    private fun chapter(name: String, number: Float, url: String = "/c/$name", date: Long = 0L) = SChapter.create().apply {
        this.url = url
        this.name = name
        chapter_number = number
        date_upload = date
    }

    @Test
    fun mangaIdRoundTrip() {
        val manga = SManga.create().apply {
            url = "/manga/m1?x=ä&y=/+"
            title = "Titel \"mit\" Zeichen"
            thumbnail_url = "http://127.0.0.1:8790/t.png"
        }
        val wire = MangaWire.wire(manga)
        assertFalse(wire.id.contains('=') || wire.id.contains('+') || wire.id.contains('/'))
        val back = MangaWire.manga(wire.id)
        assertEquals(manga.url, back.url)
        assertEquals(manga.title, back.title)
        assertEquals("http://127.0.0.1:8790/t.png", wire.image)
        assertEquals("""{"u":"/manga/m1?x=ä&y=/+","t":"Titel \"mit\" Zeichen"}""", MangaWire.decode(wire.id))
    }

    @Test
    fun chapterIdRoundTrip() {
        val mangaId = MangaWire.mangaId(SManga.create().apply { url = "/m"; title = "M" })
        val id = MangaWire.chapterId(chapter("Kapitel 2", 2f, "/manga/chapter/m1-c2"), mangaId)
        val key = MangaWire.chapterKey(id)
        assertEquals(ChapterKey("/manga/chapter/m1-c2", "Kapitel 2", mangaId), key)
        val back = MangaWire.chapter(id)
        assertEquals("/manga/chapter/m1-c2", back.url)
        assertEquals("Kapitel 2", back.name)
    }

    @Test
    fun badIdIsSourceFailure() {
        try {
            MangaWire.mangaKey("bm90LWpzb24")
            fail("expected failure")
        } catch (e: HostFailure) {
            assertEquals("source", e.kind)
        }
    }

    @Test
    fun chaptersAreReversedOldestFirst() {
        val newestFirst = listOf(chapter("C3", 3f), chapter("C2", 2f), chapter("C1", 1f))
        val list = MangaWire.chapters(newestFirst, "mid") { "http://127.0.0.1:8790" + it.url }
        assertEquals(listOf("C1", "C2", "C3"), list.map { it.title })
        assertEquals(listOf(0, 1, 2), list.map { it.index })
        assertEquals("http://127.0.0.1:8790/c/C1", list[0].url)
        assertEquals("mid", MangaWire.chapterKey(list[2].id).mangaId)
        assertEquals("C3", MangaWire.chapterKey(list[2].id).name)
    }

    @Test
    fun chapterNumberRules() {
        assertEquals("3", MangaWire.number(chapter("x", 3f), 0))
        assertEquals("2.5", MangaWire.number(chapter("x", 2.5f), 0))
        assertEquals("0", MangaWire.number(chapter("Prolog", 0f), 4))
        assertEquals("12.5", MangaWire.number(chapter("Vol. 12.5 Extra 7", -1f), 0))
        assertEquals("7", MangaWire.number(chapter("Kapitel 007", -1f), 0))
        assertEquals("5", MangaWire.number(chapter("Bonus", -1f), 4))
        assertEquals("1", MangaWire.number(chapter("Bonus", Float.NaN), 0))
    }

    @Test
    fun chapterFields() {
        val c = chapter("C1", 1f, date = 86_400_000L).apply { scanlator = " " }
        val w = MangaWire.chapters(listOf(c), "m") { it.url }.single()
        assertEquals("1970-01-02T00:00:00.000Z", w.updatedAt)
        assertNull(w.scanlator)
        assertNull(MangaWire.chapters(listOf(chapter("C0", 0f)), "m") { it.url }.single().updatedAt)
    }

    @Test
    fun pageWire() {
        assertEquals(WirePage(0, "/p/0.html", null), MangaWire.wire(Page(0, "/p/0.html", "")))
        assertEquals(WirePage(1, "", "http://127.0.0.1:8790/i.png"), MangaWire.wire(Page(1, "", "http://127.0.0.1:8790/i.png")))
        assertEquals("""{"index":0,"url":"/p"}""", HostRuntime.json.encodeToString(WirePage(0, "/p")))
    }
}

package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.animesource.model.FetchType
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.online.AnimeHttpSource
import eu.kanade.tachiyomi.source.MangaSource
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test

/** Source with fetchType seasons: two seasons below one parent entry */
private class SeasonSource : AnimeHttpSource() {
    override val name = "Seasons"
    override val lang = "en"
    override val baseUrl = "https://site.example.invalid"
    override val supportsLatest = false
    var parent: SAnime? = null

    @Deprecated("Use the combined API instead")
    override suspend fun getSeasonList(anime: SAnime): List<SAnime> {
        parent = anime
        return listOf(1.0, 2.0).map { n ->
            SAnime.create().apply {
                url = "/anime/1/s$n"
                title = "Staffel ${n.toInt()}"
                season_number = n
                fetch_type = FetchType.Episodes
            }
        }
    }
}

/** A source whose class init fails as a missing library class would (3.5) */
class BrokenSource : MangaSource {
    override val id = 9L
    override val name = "Broken"
    override val lang = "en"

    companion object {
        init {
            if (System.nanoTime() != 0L) throw NoClassDefFoundError("org/example/lib/Missing")
        }
    }
}

class Phase3Test {
    private fun failure(block: () -> Unit): HostFailure {
        try {
            block()
        } catch (e: HostFailure) {
            return e
        }
        fail("HostFailure erwartet")
        throw AssertionError()
    }

    @Test
    fun seasonsAnswerOneEntryPerSeason() = runBlocking {
        val source = SeasonSource()
        val args = """{"anime":{"url":"/anime/1","title":"T","fetchType":"seasons","season":0.0}}"""
        val list = HostRuntime.json.parseToJsonElement(SourceCalls.seasons(source, args)).jsonArray.map { it.jsonObject }
        assertEquals("/anime/1", source.parent!!.url)
        assertEquals(FetchType.Seasons, source.parent!!.fetch_type)
        assertEquals(0.0, source.parent!!.season_number, 0.0)
        assertEquals(2, list.size)
        assertEquals(listOf("/anime/1/s1.0", "/anime/1/s2.0"), list.map { it.getValue("url").jsonPrimitive.content })
        assertEquals(1.0, list[0].getValue("season").jsonPrimitive.double, 0.0)
        assertEquals(2.0, list[1].getValue("season").jsonPrimitive.double, 0.0)
        assertEquals("episodes", list[0].getValue("fetchType").jsonPrimitive.content)
    }

    @Test
    fun unknownSeasonIsLeftOut() {
        val wire = SourceCalls.wire(SAnime.create().apply { url = "/a"; title = "A" })
        assertNull(wire.season)
    }

    @Test
    fun linkageErrorIsIncompatibleWithClassName() {
        val loader = javaClass.classLoader!!
        val e = failure { ExtensionLoader.createAll(ExtensionKind.MANGA, listOf(BrokenSource::class.java.name), loader) { loader } }
        assertEquals("incompatible", e.kind)
        assertEquals("org.example.lib.Missing", e.message)
    }

    @Test
    fun linkageClassNamesTheClass() {
        assertEquals("org.example.Foo", linkageClass(VerifyError("Verifier rejected class org.example.Foo: [0x3] bad")))
        assertEquals("org.example.lib.Missing", linkageClass(NoClassDefFoundError("Failed resolution of: Lorg/example/lib/Missing;")))
        assertNull(linkageClass(LinkageError("kaputt")))
        assertEquals("incompatible", failureKind(NoClassDefFoundError("org/example/lib/Missing")))
        assertEquals("org.example.lib.Missing", failureMessage(NoClassDefFoundError("org/example/lib/Missing")))
        assertEquals("plain", failureMessage(IllegalStateException("plain")))
    }

    @Test
    fun expectedKindTravelsInExpectedPkg() {
        assertEquals("org.example.ext" to ExtensionKind.MANGA, ExtensionLoader.expected("org.example.ext#manga"))
        assertEquals("org.example.ext" to ExtensionKind.ANIME, ExtensionLoader.expected("org.example.ext#anime"))
        assertEquals("org.example.ext" to null, ExtensionLoader.expected("org.example.ext"))
        assertEquals("unsupported", failure { ExtensionLoader.expected("org.example.ext#x") }.kind)
    }

    @Test
    fun wrongExpectedKindIsIncompatible() {
        val (_, kind) = ExtensionLoader.expected("org.example.ext#manga")
        assertEquals("incompatible", failure { ExtensionLoader.checkKind(ExtensionKind.ANIME, kind) }.kind)
        ExtensionLoader.checkKind(ExtensionKind.MANGA, kind)
    }
}

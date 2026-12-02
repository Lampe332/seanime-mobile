package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.source.MangaSource
import eu.kanade.tachiyomi.source.SourceFactory
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.fail
import org.junit.Test

class TestMangaSource(override val id: Long = 7L) : MangaSource {
    override val name = "Test Manga $id"
    override val lang = "en"
}

class TestMangaFactory : SourceFactory {
    override fun createSources(): List<MangaSource> = listOf(TestMangaSource(1L), TestMangaSource(2L))
}

class ExtensionKindTest {
    private fun failureKind(block: () -> Unit): String {
        try {
            block()
        } catch (e: HostFailure) {
            return e.kind
        }
        fail("HostFailure erwartet")
        throw IllegalStateException()
    }

    @Test
    fun kindFromFeatures() {
        assertEquals(ExtensionKind.ANIME, ExtensionLoader.kindOf(listOf("android.hardware.touchscreen", "tachiyomi.animeextension")))
        assertEquals(ExtensionKind.MANGA, ExtensionLoader.kindOf(listOf("tachiyomi.extension")))
        assertNull(ExtensionLoader.kindOf(listOf("android.hardware.camera")))
        assertNull(ExtensionLoader.kindOf(emptyList()))
        assertEquals("unsupported", failureKind { ExtensionLoader.kindOf(listOf("tachiyomi.extension", "tachiyomi.animeextension")) })
    }

    @Test
    fun kindMismatchIsIncompatible() {
        ExtensionLoader.checkKind(ExtensionKind.MANGA, null)
        ExtensionLoader.checkKind(ExtensionKind.MANGA, ExtensionKind.MANGA)
        assertEquals("incompatible", failureKind { ExtensionLoader.checkKind(ExtensionKind.MANGA, ExtensionKind.ANIME) })
        assertEquals("incompatible", failureKind { ExtensionLoader.checkKind(ExtensionKind.ANIME, ExtensionKind.MANGA) })
    }

    private fun mangaLib(versionName: String) =
        ExtensionLoader.checkLib(ExtensionKind.MANGA, ExtensionLoader.libVersion(ExtensionKind.MANGA, 0, versionName))

    private fun animeLib(versionName: String) =
        ExtensionLoader.checkLib(ExtensionKind.ANIME, ExtensionLoader.libVersion(ExtensionKind.ANIME, 0, versionName))

    @Test
    fun mangaLibBounds() {
        assertEquals("lib-version", failureKind { mangaLib("1.3.9") })
        mangaLib("1.4.0")
        mangaLib("1.4.27")
        mangaLib("1.5.3")
        mangaLib("1.6.1")
        assertEquals("lib-version", failureKind { mangaLib("1.7.0") })
        assertEquals("lib-version", failureKind { mangaLib("14.5") })
        assertEquals("lib-version", failureKind { mangaLib("") })
    }

    @Test
    fun animeLibBoundsUnchanged() {
        animeLib("14.5")
        animeLib("16.1")
        assertEquals("lib-version", failureKind { animeLib("1.4.0") })
        assertEquals("lib-version", failureKind { animeLib("15.0") })
    }

    @Test
    fun libVersionSource() {
        assertEquals(16.0, ExtensionLoader.libVersion(ExtensionKind.ANIME, 16, "1.4.3")!!, 0.0)
        assertEquals(1.4, ExtensionLoader.libVersion(ExtensionKind.MANGA, 16, "1.4.3")!!, 0.0)
        assertEquals(1.6, ExtensionLoader.libVersion(ExtensionKind.MANGA, 0, "2.0.3", 1.6f)!!, 0.0)
        assertEquals(14.0, ExtensionLoader.libVersion(ExtensionKind.ANIME, 0, "14.2")!!, 0.0)
    }

    @Test
    fun classNamesWithLeadingDot() {
        assertEquals(
            listOf("org.example.ext.all.Src", "org.example.other.Full"),
            ExtensionLoader.classNames(" .all.Src ; org.example.other.Full ;", "org.example.ext"),
        )
        assertEquals(listOf("org.example.ext.One"), ExtensionLoader.classNames(".One", "org.example.ext"))
        assertEquals("unsupported", failureKind { ExtensionLoader.classNames(null, "org.example.ext") })
        assertEquals("unsupported", failureKind { ExtensionLoader.classNames(" ; ", "org.example.ext") })
    }

    @Test
    fun factoryAndSingleSource() {
        val loader = javaClass.classLoader!!
        val many = ExtensionLoader.create(ExtensionKind.MANGA, TestMangaFactory::class.java.name, loader)
        assertEquals(listOf(1L, 2L), many.map { (it as MangaSource).id })
        val one = ExtensionLoader.create(ExtensionKind.MANGA, TestMangaSource::class.java.name, loader)
        assertEquals(listOf(7L), one.map { (it as MangaSource).id })
        assertEquals("unsupported", failureKind { ExtensionLoader.create(ExtensionKind.ANIME, TestMangaSource::class.java.name, loader) })
        assertEquals("unsupported", failureKind { ExtensionLoader.create(ExtensionKind.MANGA, ExtensionKindTest::class.java.name, loader) })
    }

    @Test
    fun sourcesCarryKind() {
        val created = ExtensionLoader.create(ExtensionKind.MANGA, TestMangaFactory::class.java.name, javaClass.classLoader!!)
        val ext = ExtensionLoader.extension("org.example.ext", ExtensionKind.MANGA, created)
        assertEquals(ExtensionKind.MANGA, ext.kind)
        assertEquals(0, ext.sources.size)
        assertEquals(2, ext.mangaSources.size)
        val list = Json.parseToJsonElement(SourceCalls.sources(listOf(ext), "{}")).jsonArray
        assertEquals(2, list.size)
        val first = list[0].jsonObject
        assertEquals("1", first["id"]!!.jsonPrimitive.content)
        assertEquals("manga", first["kind"]!!.jsonPrimitive.content)
        assertEquals("org.example.ext", first["pkg"]!!.jsonPrimitive.content)
        assertEquals(false, first["supportsLatest"]!!.jsonPrimitive.boolean)
        assertEquals(false, first["configurable"]!!.jsonPrimitive.boolean)
        val none = Json.parseToJsonElement(SourceCalls.sources(listOf(ext), "{\"pkg\":\"org.example.none\"}")).jsonArray
        assertEquals(0, none.size)
    }
}

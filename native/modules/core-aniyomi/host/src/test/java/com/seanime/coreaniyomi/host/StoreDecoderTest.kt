package com.seanime.coreaniyomi.host

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.Base64

class StoreDecoderTest {
    /** Minimal protobuf writer, independent of the decoder's own classes. */
    private class Pb {
        private val out = ByteArrayOutputStream()
        private fun varint(value: Long) {
            var v = value
            while (v and 0x7FL.inv() != 0L) {
                out.write(((v and 0x7F) or 0x80).toInt())
                v = v ushr 7
            }
            out.write(v.toInt())
        }
        fun num(field: Int, value: Long) = apply { varint((field shl 3).toLong()); varint(value) }
        fun bytes(field: Int, value: ByteArray) = apply {
            varint(((field shl 3) or 2).toLong()); varint(value.size.toLong()); out.write(value)
        }
        fun str(field: Int, value: String) = bytes(field, value.toByteArray())
        fun msg(field: Int, value: Pb) = bytes(field, value.build())
        fun build(): ByteArray = out.toByteArray()
    }

    private val bigId = 7_000_000_000_000_000_123L

    private fun extension() = Pb()
        .str(1, "Test Ext")
        .str(2, "com.example.ext")
        .msg(3, Pb().str(1, "apk/test.apk").str(2, "icon/test.png"))
        .str(4, "16")
        .num(5, 12)
        .str(6, "16.12")
        .num(7, 3)
        .num(8, 1)
        .msg(9, Pb().num(1, bigId).str(2, "Test Source").str(3, "en").str(4, "https://example.invalid"))

    private fun list() = Pb().msg(1, extension())

    private fun call(bytes: ByteArray): JsonObject {
        val args = """{"data":"${Base64.getEncoder().encodeToString(bytes)}"}"""
        return HostRuntime.json.parseToJsonElement(StoreDecoder.decode(args)).jsonObject
    }

    private fun assertExtensions(obj: JsonObject) {
        val ext = obj["extensions"]!!.jsonArray.single().jsonObject
        assertEquals("com.example.ext", ext["packageName"]!!.jsonPrimitive.content)
        assertEquals("apk/test.apk", ext["resources"]!!.jsonObject["apkUrl"]!!.jsonPrimitive.content)
        assertEquals(12L, ext["versionCode"]!!.jsonPrimitive.long)
        assertEquals("NSFW", ext["contentWarning"]!!.jsonPrimitive.content)
        assertTrue(ext["isTorrent"]!!.jsonPrimitive.boolean)
        val src = ext["sources"]!!.jsonArray.single().jsonObject
        val id = src["id"] as JsonPrimitive
        assertTrue(id.isString)
        assertEquals("7000000000000000123", id.content)
        assertEquals("en", src["language"]!!.jsonPrimitive.content)
    }

    @Test
    fun decodesWholeStore() {
        val store = Pb()
            .str(1, "Test Repo")
            .str(2, "TR")
            .str(3, "abcdef")
            .msg(4, Pb().str(1, "https://example.invalid"))
            .msg(101, list())
            .str(102, "list.pb")
        val obj = call(store.build())
        assertEquals("Test Repo", obj["name"]!!.jsonPrimitive.content)
        assertEquals("TR", obj["badgeLabel"]!!.jsonPrimitive.content)
        assertEquals("abcdef", obj["signingKey"]!!.jsonPrimitive.content)
        assertEquals("https://example.invalid", obj["contact"]!!.jsonObject["website"]!!.jsonPrimitive.content)
        assertFalse(obj["contact"]!!.jsonObject.containsKey("discord"))
        assertEquals("list.pb", obj["extensionListUrl"]!!.jsonPrimitive.content)
        assertExtensions(obj["extensionList"]!!.jsonObject)
    }

    @Test
    fun storeWithoutListKeepsOnlyTheAddress() {
        val store = Pb().str(1, "R").str(2, "B").str(3, "k")
            .msg(4, Pb().str(1, "https://example.invalid").str(2, "https://chat.example.invalid"))
            .str(102, "list.pb")
        val obj = call(store.build())
        assertFalse(obj.containsKey("extensionList"))
        assertEquals("https://chat.example.invalid", obj["contact"]!!.jsonObject["discord"]!!.jsonPrimitive.content)
    }

    @Test
    fun decodesBareExtensionList() {
        val obj = call(list().build())
        assertEquals(setOf("extensions"), obj.keys)
        assertExtensions(obj)
    }

    private fun assertIncompatible(argsJson: String) {
        try {
            StoreDecoder.decode(argsJson)
            fail("expected HostFailure")
        } catch (e: HostFailure) {
            assertEquals("incompatible", e.kind)
        }
    }

    @Test
    fun brokenInputFailsAsIncompatible() {
        assertIncompatible("""{"data":"${Base64.getEncoder().encodeToString(byteArrayOf(0x0A, 0x7F, 0x01))}"}""")
        assertIncompatible("""{"data":"@@nicht base64@@"}""")
        assertIncompatible("""{}""")
    }
}

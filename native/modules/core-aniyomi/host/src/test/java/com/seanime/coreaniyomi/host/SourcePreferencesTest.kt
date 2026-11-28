package com.seanime.coreaniyomi.host

import android.content.SharedPreferences
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** In-memory SharedPreferences; android.jar only has stubs in JVM tests */
class MemoryPrefs : SharedPreferences {
    val map = LinkedHashMap<String, Any?>()

    override fun getAll(): MutableMap<String, *> = map
    override fun getString(key: String?, defValue: String?): String? = map[key] as? String ?: defValue

    @Suppress("UNCHECKED_CAST")
    override fun getStringSet(key: String?, defValues: MutableSet<String>?): MutableSet<String>? =
        (map[key] as? Set<String>)?.toMutableSet() ?: defValues
    override fun getInt(key: String?, defValue: Int): Int = map[key] as? Int ?: defValue
    override fun getLong(key: String?, defValue: Long): Long = map[key] as? Long ?: defValue
    override fun getFloat(key: String?, defValue: Float): Float = map[key] as? Float ?: defValue
    override fun getBoolean(key: String?, defValue: Boolean): Boolean = map[key] as? Boolean ?: defValue
    override fun contains(key: String?): Boolean = map.containsKey(key)
    override fun edit(): SharedPreferences.Editor = MemoryEditor()
    override fun registerOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit
    override fun unregisterOnSharedPreferenceChangeListener(l: SharedPreferences.OnSharedPreferenceChangeListener?) = Unit

    inner class MemoryEditor : SharedPreferences.Editor {
        private val pending = LinkedHashMap<String, Any?>()
        private fun put(key: String?, value: Any?): SharedPreferences.Editor {
            pending[key!!] = value
            return this
        }
        override fun putString(key: String?, value: String?) = put(key, value)
        override fun putStringSet(key: String?, values: MutableSet<String>?) = put(key, values?.toSet())
        override fun putInt(key: String?, value: Int) = put(key, value)
        override fun putLong(key: String?, value: Long) = put(key, value)
        override fun putFloat(key: String?, value: Float) = put(key, value)
        override fun putBoolean(key: String?, value: Boolean) = put(key, value)
        override fun remove(key: String?) = put(key, null)
        override fun clear(): SharedPreferences.Editor {
            map.clear()
            return this
        }
        override fun commit(): Boolean {
            pending.forEach { (k, v) -> if (v == null) map.remove(k) else map[k] = v }
            return true
        }
        override fun apply() {
            commit()
        }
    }
}

/** A small configurable source: five entries over its source_<id> store, a listener that rejects "verboten" */
class PrefTestSource(val id: Long, private val store: SharedPreferences) {
    val heard = mutableListOf<Pair<String, Any>>()
    val shown = mutableMapOf<String, Any>()

    private fun listener(key: String): (Any) -> Boolean = { value ->
        heard += key to value
        value != "verboten"
    }

    fun entries(): List<SourcePref> = listOf(
        SourcePref(
            "quality", PreferenceCalls.LIST, "Qualität", "%s", listOf("1080p", "720p"), listOf("1080", "720"),
            read = { store.getString("quality", "720") }, change = listener("quality"), apply = { shown["quality"] = it },
        ),
        SourcePref(
            "domain", PreferenceCalls.TEXT, "Domain",
            read = { store.getString("domain", "") }, change = listener("domain"), apply = { shown["domain"] = it },
        ),
        SourcePref(
            "dub", PreferenceCalls.SWITCH, "Synchro",
            read = { store.getBoolean("dub", true) }, change = listener("dub"), apply = { shown["dub"] = it },
        ),
        SourcePref(
            "hosts", PreferenceCalls.MULTI, "Hoster", null, listOf("A", "B"), listOf("a", "b"),
            read = { store.getStringSet("hosts", mutableSetOf("a")) }, change = listener("hosts"), apply = { shown["hosts"] = it },
        ),
        SourcePref(
            "adult", PreferenceCalls.CHECK, "Ab 18",
            read = { store.getBoolean("adult", false) }, change = listener("adult"), apply = { shown["adult"] = it },
        ),
    )
}

class SourcePreferencesTest {
    private val store = MemoryPrefs()
    private val source = PrefTestSource(42L, store)
    private val opened = mutableListOf<String>()
    private val open: (String) -> SharedPreferences = { opened += it; store }

    private fun set(key: String, value: String) =
        Json.parseToJsonElement(PreferenceCalls.set(source.id, source.entries(), """{"key":"$key","value":$value}""", open)).jsonObject

    private fun unsupported(key: String, value: String) {
        try {
            set(key, value)
            fail("HostFailure erwartet")
        } catch (e: HostFailure) {
            assertEquals("unsupported", e.kind)
        }
    }

    @Test
    fun readsAllFiveKinds() {
        val list = Json.parseToJsonElement(PreferenceCalls.list(source.entries())).jsonArray.map { it.jsonObject }
        assertEquals(listOf("list", "text", "switch", "multi", "check"), list.map { it["type"]!!.jsonPrimitive.content })
        assertEquals(listOf("quality", "domain", "dub", "hosts", "adult"), list.map { it["key"]!!.jsonPrimitive.content })
        assertEquals("720", list[0]["value"]!!.jsonPrimitive.content)
        assertEquals(listOf("1080p", "720p"), list[0]["entries"]!!.jsonArray.map { it.jsonPrimitive.content })
        assertEquals(listOf("1080", "720"), list[0]["entryValues"]!!.jsonArray.map { it.jsonPrimitive.content })
        assertEquals("%s", list[0]["summary"]!!.jsonPrimitive.content)
        assertEquals("", list[1]["value"]!!.jsonPrimitive.content)
        assertNull(list[1]["entries"])
        assertNull(list[1]["summary"])
        assertTrue(list[2]["value"]!!.jsonPrimitive.boolean)
        assertEquals(listOf("a"), list[3]["value"]!!.jsonArray.map { it.jsonPrimitive.content })
        assertFalse(list[4]["value"]!!.jsonPrimitive.boolean)
        assertEquals("Ab 18", list[4]["title"]!!.jsonPrimitive.content)
    }

    @Test
    fun changeWritesSourceStoreAndCallsListener() {
        val answer = set("quality", "\"1080\"")
        assertTrue(answer["ok"]!!.jsonPrimitive.boolean)
        assertEquals("1080", answer["value"]!!.jsonPrimitive.content)
        assertEquals(listOf("source_42"), opened)
        assertEquals("1080", store.getString("quality", null))
        assertEquals(listOf<Pair<String, Any>>("quality" to "1080"), source.heard)
        assertEquals("1080", source.shown["quality"])

        assertTrue(set("dub", "false")["ok"]!!.jsonPrimitive.boolean)
        assertEquals(false, store.map["dub"])
        assertTrue(set("adult", "true")["ok"]!!.jsonPrimitive.boolean)
        assertEquals(true, store.map["adult"])
        assertTrue(set("domain", "\"example.invalid\"")["ok"]!!.jsonPrimitive.boolean)
        assertEquals("example.invalid", store.map["domain"])
        val multi = set("hosts", "[\"b\",\"a\"]")
        assertEquals(listOf("a", "b"), (multi["value"] as JsonArray).map { it.jsonPrimitive.content })
        assertEquals(setOf("a", "b"), store.map["hosts"])

        val reread = Json.parseToJsonElement(PreferenceCalls.list(source.entries())).jsonArray
        assertEquals("1080", reread[0].jsonObject["value"]!!.jsonPrimitive.content)
        assertEquals(5, source.heard.size)
    }

    @Test
    fun rejectedChangeKeepsOldValue() {
        store.edit().putString("domain", "old.invalid").commit()
        val answer = set("domain", "\"verboten\"")
        assertFalse(answer["ok"]!!.jsonPrimitive.boolean)
        assertEquals("old.invalid", answer["value"]!!.jsonPrimitive.content)
        assertEquals("old.invalid", store.map["domain"])
        assertEquals(1, source.heard.size)
        assertTrue(opened.isEmpty())
        assertTrue(source.shown.isEmpty())
    }

    @Test
    fun wrongValueIsUnsupported() {
        unsupported("quality", "\"480\"")
        unsupported("quality", "1080")
        unsupported("dub", "\"true\"")
        unsupported("hosts", "[\"c\"]")
        unsupported("hosts", "\"a\"")
        unsupported("missing", "\"x\"")
        assertTrue(source.heard.isEmpty())
        assertTrue(store.map.isEmpty())
    }

    @Test
    fun storeNameIsSourceId() {
        assertEquals("source_7", PreferenceCalls.storeName(7L))
    }
}

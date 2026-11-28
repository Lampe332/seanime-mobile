// geschrieben nach: Aniyomi app/src/main/java/eu/kanade/tachiyomi/ui/browse/anime/extension/details/AnimeSourcePreferencesScreen.kt
// (populateScreen: PreferenceDataStore über source_<id>, setupPreferenceScreen) und Aniyomi-Plan Phase 3.1, ohne Oberfläche
package com.seanime.coreaniyomi.host

import android.content.Context
import android.content.SharedPreferences
import androidx.preference.CheckBoxPreference
import androidx.preference.EditTextPreference
import androidx.preference.ListPreference
import androidx.preference.MultiSelectListPreference
import androidx.preference.Preference
import androidx.preference.PreferenceDataStore
import androidx.preference.PreferenceGroup
import androidx.preference.PreferenceManager
import androidx.preference.PreferenceScreen
import androidx.preference.TwoStatePreference
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull

/** One entry of a source's preference screen, independent of androidx */
class SourcePref(
    val key: String,
    val type: String,
    val title: String,
    val summary: String? = null,
    val entries: List<String>? = null,
    val entryValues: List<String>? = null,
    val read: () -> Any?,
    /** the source's change listener; false keeps the old value */
    val change: (Any) -> Boolean,
    /** shows the accepted value in the entry */
    val apply: (Any) -> Unit,
)

/** preferences {} -> [WirePreference]; setPreference {key, value} -> {ok, value} */
object PreferenceCalls {
    const val LIST = "list"
    const val TEXT = "text"
    const val SWITCH = "switch"
    const val MULTI = "multi"
    const val CHECK = "check"

    fun storeName(sourceId: Long) = "source_$sourceId"

    fun list(prefs: List<SourcePref>): String = HostRuntime.json.encodeToString(prefs.map(::wire))

    fun wire(p: SourcePref) = WirePreference(p.key, p.type, p.title, p.summary, json(p.type, p.read()), p.entries, p.entryValues)

    /** Asks the source's listener, then writes source_<id> and the entry, as the preference screen does on a change */
    fun set(sourceId: Long, prefs: List<SourcePref>, argsJson: String, open: (String) -> SharedPreferences): String {
        val args = HostRuntime.json.decodeFromString<WireSetPreferenceArgs>(argsJson)
        val pref = prefs.firstOrNull { it.key == args.key }
            ?: throw HostFailure("unsupported", "Einstellung ${args.key} fehlt")
        val value = value(pref, args.value)
        val ok = pref.change(value)
        if (ok) {
            write(open(storeName(sourceId)), pref.key, value)
            pref.apply(value)
        }
        return HostRuntime.json.encodeToString(WireSetPreferenceResult(ok, json(pref.type, if (ok) value else pref.read())))
    }

    fun json(type: String, v: Any?): JsonElement = when (type) {
        SWITCH, CHECK -> JsonPrimitive(v as? Boolean ?: false)
        MULTI -> JsonArray((v as? Collection<*>).orEmpty().map { it.toString() }.sorted().map(::JsonPrimitive))
        else -> JsonPrimitive(v as? String)
    }

    /** The wire value as the entry's own type; a list or multi value must be one of entryValues */
    fun value(pref: SourcePref, el: JsonElement): Any {
        val wrong = HostFailure("unsupported", "Wert für ${pref.key} passt nicht zu ${pref.type}")
        val allowed = pref.entryValues
        return when (pref.type) {
            SWITCH, CHECK -> (el as? JsonPrimitive)?.takeUnless { it.isString }?.booleanOrNull ?: throw wrong
            MULTI -> (el as? JsonArray)
                ?.map { item -> (item as? JsonPrimitive)?.takeIf { it.isString }?.content ?: throw wrong }
                ?.toCollection(LinkedHashSet())
                ?.also { set -> if (allowed != null && !allowed.containsAll(set)) throw wrong }
                ?: throw wrong
            else -> (el as? JsonPrimitive)?.takeIf { it.isString }?.content
                ?.also { if (pref.type == LIST && allowed != null && it !in allowed) throw wrong }
                ?: throw wrong
        }
    }

    private fun write(store: SharedPreferences, key: String, value: Any) {
        val edit = store.edit()
        @Suppress("UNCHECKED_CAST")
        when (value) {
            is Boolean -> edit.putBoolean(key, value)
            is Set<*> -> edit.putStringSet(key, value as Set<String>)
            else -> edit.putString(key, value.toString())
        }
        edit.commit()
    }
}

/** The source's own screen built headless as AnimeSourcePreferencesScreen builds it, its entries flattened */
object AndroidPreferences {
    fun screen(context: Context, store: SharedPreferences, setup: (PreferenceScreen) -> Unit): List<SourcePref> {
        val manager = PreferenceManager(context)
        manager.preferenceDataStore = StoreDataStore(store)
        val screen = manager.createPreferenceScreen(context)
        setup(screen)
        return flatten(screen).mapNotNull(::of)
    }

    private fun flatten(group: PreferenceGroup): List<Preference> =
        (0 until group.preferenceCount).flatMap { i ->
            val p = group.getPreference(i)
            if (p is PreferenceGroup) flatten(p) else listOf(p)
        }

    @Suppress("UNCHECKED_CAST")
    fun of(p: Preference): SourcePref? {
        val key = p.key ?: return null
        if (!p.isVisible) return null
        val title = p.title?.toString() ?: key
        val summary = runCatching { p.summary?.toString() }.getOrNull()
        val change: (Any) -> Boolean = { p.callChangeListener(it) }
        return when (p) {
            is MultiSelectListPreference -> SourcePref(
                key, PreferenceCalls.MULTI, title, summary, p.entries.strings(), p.entryValues.strings(),
                read = { p.values }, change = change, apply = { p.values = it as Set<String> },
            )
            is ListPreference -> SourcePref(
                key, PreferenceCalls.LIST, title, summary, p.entries.strings(), p.entryValues.strings(),
                read = { p.value }, change = change, apply = { p.value = it as String },
            )
            is EditTextPreference -> SourcePref(
                key, PreferenceCalls.TEXT, title, summary,
                read = { p.text }, change = change, apply = { p.text = it as String },
            )
            is TwoStatePreference -> SourcePref(
                key, if (p is CheckBoxPreference) PreferenceCalls.CHECK else PreferenceCalls.SWITCH, title, summary,
                read = { p.isChecked }, change = change, apply = { p.isChecked = it as Boolean },
            )
            else -> null
        }
    }

    private fun Array<CharSequence>?.strings() = this?.map { it.toString() }
}

/** SharedPreferencesDataStore of Aniyomi: the screen reads and writes source_<id> */
private class StoreDataStore(private val store: SharedPreferences) : PreferenceDataStore() {
    override fun getString(key: String, defValue: String?): String? = store.getString(key, defValue)
    override fun putString(key: String, value: String?) { store.edit().putString(key, value).apply() }
    override fun getStringSet(key: String, defValues: MutableSet<String>?): MutableSet<String>? = store.getStringSet(key, defValues)
    override fun putStringSet(key: String, values: MutableSet<String>?) { store.edit().putStringSet(key, values).apply() }
    override fun getBoolean(key: String, defValue: Boolean): Boolean = store.getBoolean(key, defValue)
    override fun putBoolean(key: String, value: Boolean) { store.edit().putBoolean(key, value).apply() }
    override fun getInt(key: String, defValue: Int): Int = store.getInt(key, defValue)
    override fun putInt(key: String, value: Int) { store.edit().putInt(key, value).apply() }
    override fun getLong(key: String, defValue: Long): Long = store.getLong(key, defValue)
    override fun putLong(key: String, value: Long) { store.edit().putLong(key, value).apply() }
    override fun getFloat(key: String, defValue: Float): Float = store.getFloat(key, defValue)
    override fun putFloat(key: String, value: Float) { store.edit().putFloat(key, value).apply() }
}

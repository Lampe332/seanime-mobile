// geschrieben nach: Aniyomi-Plan Abschnitt 5 (TypeScript-Typen AniyomiSource, AniyomiAnime) und 10.1
package com.seanime.coreaniyomi.host

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

/** A failure with one of the kinds from plan section 5 (untrusted, lib-version, linkage, not-loaded, ...) */
class HostFailure(val kind: String, message: String, cause: Throwable? = null) : Exception(message, cause)

@Serializable
data class WireFailure(val kind: String, val message: String)

@Serializable
data class WireSource(
    val id: String,
    val name: String,
    val lang: String,
    val pkg: String,
    val configurable: Boolean,
    val kind: String,
    val supportsLatest: Boolean,
)

@Serializable
data class WireAnime(
    val url: String,
    val title: String,
    val thumbnail: String? = null,
    val memo: String? = null,
    /** season number of a season entry (3.4); absent when unknown */
    val season: Double? = null,
    @OptIn(ExperimentalSerializationApi::class)
    @EncodeDefault
    val fetchType: String = "episodes",
)

@Serializable
data class WireAnimePage(val animes: List<WireAnime>, val hasNextPage: Boolean)

@Serializable
data class WireSearchArgs(val query: String = "", val page: Int = 1)

/** popular / latest and mangaPopular / mangaLatest: the page of the source's own list */
@Serializable
data class WireBrowseArgs(val page: Int = 1)

@Serializable
data class WireSourcesArgs(val pkg: String? = null)

@Serializable
data class WireProbeArgs(val base: String)

@Serializable
data class WireProbes(val prefs: String, val okhttp: String, val quickjs: String)

@Serializable
data class WireEpisodesArgs(val anime: WireAnime)

/** number: episode_number of the source, -1 when unknown; date: epoch millis */
@Serializable
data class WireEpisode(
    val url: String,
    val name: String,
    val number: Double,
    val date: Long? = null,
    val scanlator: String? = null,
    val memo: String? = null,
)

@Serializable
data class WireVideosArgs(val episode: WireEpisode)

@Serializable
data class WireTrack(val url: String, val lang: String)

/** headers already carry the cookies and the User-Agent; needsHostServer: url points at the extension's local server */
@Serializable
data class WireVideo(
    val url: String,
    val title: String,
    val hoster: String,
    val resolution: Int? = null,
    val headers: Map<String, String>,
    val subtitles: List<WireTrack>,
    val audios: List<WireTrack>,
    val mpvArgs: List<List<String>>,
    val needsHostServer: Boolean,
)

@Serializable
data class WireSeasonsArgs(val anime: WireAnime)

/** One entry of a source's preference screen (3.1); value is a string (list, text), a boolean (switch, check) or a string array (multi) */
@Serializable
data class WirePreference(
    val key: String,
    val type: String,
    val title: String,
    val summary: String? = null,
    val value: JsonElement,
    val entries: List<String>? = null,
    val entryValues: List<String>? = null,
)

@Serializable
data class WireSetPreferenceArgs(val key: String, val value: JsonElement)

@Serializable
data class WireSetPreferenceResult(val ok: Boolean, val value: JsonElement)

/** The class a LinkageError names (missing, unverifiable or not initialized), dotted; null when the message names none */
fun linkageClass(e: LinkageError): String? {
    val m = CLASS_NAME.find(e.message ?: return null) ?: return null
    val raw = m.groupValues[1]
    val name = if (m.groupValues[2] == ";" && raw.startsWith("L") && '/' in raw) raw.substring(1) else raw
    return name.replace('/', '.')
}

private val CLASS_NAME = Regex("""([A-Za-z_$][\w$]*(?:[/.][A-Za-z_$][\w$]*)+)(;?)""")

/** Message for the wire; a LinkageError names its class (3.5) */
internal fun failureMessage(e: Throwable): String =
    (e as? LinkageError)?.let(::linkageClass) ?: e.message ?: e.javaClass.simpleName

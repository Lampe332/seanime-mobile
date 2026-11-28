// geschrieben nach: Aniyomi-Plan Abschnitt 5 (TypeScript-Typen AniyomiSource, AniyomiAnime) und 10.1
package com.seanime.coreaniyomi.host

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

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
    @OptIn(ExperimentalSerializationApi::class)
    @EncodeDefault
    val fetchType: String = "episodes",
)

@Serializable
data class WireAnimePage(val animes: List<WireAnime>, val hasNextPage: Boolean)

@Serializable
data class WireSearchArgs(val query: String = "", val page: Int = 1)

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

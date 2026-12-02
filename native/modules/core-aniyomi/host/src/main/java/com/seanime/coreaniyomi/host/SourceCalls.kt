// geschrieben nach: Aniyomi-Plan Abschnitt 5 (SourceCalls) und Phase 1; Hoster-Ablauf nach Aniyomi
// app/src/main/java/eu/kanade/tachiyomi/ui/player/loader/EpisodeLoader.kt und HosterLoader.kt (getResolvedVideo)
package com.seanime.coreaniyomi.host

import eu.kanade.tachiyomi.animesource.AnimeCatalogueSource
import eu.kanade.tachiyomi.animesource.AnimeSource
import eu.kanade.tachiyomi.animesource.ConfigurableAnimeSource
import eu.kanade.tachiyomi.animesource.model.FetchType
import eu.kanade.tachiyomi.animesource.model.Hoster
import eu.kanade.tachiyomi.animesource.model.Hoster.Companion.toHosterList
import eu.kanade.tachiyomi.animesource.model.SAnime
import eu.kanade.tachiyomi.animesource.model.SEpisode
import eu.kanade.tachiyomi.animesource.model.Video
import eu.kanade.tachiyomi.animesource.online.AnimeHttpSource
import eu.kanade.tachiyomi.animesource.online.ParsedAnimeHttpSource
import eu.kanade.tachiyomi.source.CatalogueSource
import eu.kanade.tachiyomi.source.ConfigurableSource
import eu.kanade.tachiyomi.source.MangaSource
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import mihon.core.common.extensions.EMPTY
import okhttp3.CookieJar
import okhttp3.Headers
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/** The calls a source answers; every answer is a JSON string. */
object SourceCalls {
    const val SEARCH_MS = 30_000L
    const val EPISODES_MS = 45_000L
    const val VIDEOS_MS = 60_000L

    fun wire(pkg: String, source: AnimeSource) = WireSource(
        id = source.id.toString(),
        name = source.name,
        lang = source.lang,
        pkg = pkg,
        configurable = source is ConfigurableAnimeSource,
        kind = ExtensionKind.ANIME.wire,
        supportsLatest = source.supportsLatest,
    )

    fun wire(pkg: String, source: MangaSource) = WireSource(
        id = source.id.toString(),
        name = source.name,
        lang = source.lang,
        pkg = pkg,
        configurable = source is ConfigurableSource,
        kind = ExtensionKind.MANGA.wire,
        supportsLatest = (source as? CatalogueSource)?.supportsLatest ?: false,
    )

    /** Wire form of every source of one extension, anime and manga */
    fun wire(ext: LoadedExtension): List<WireSource> =
        ext.sources.map { wire(ext.pkg, it) } + ext.mangaSources.map { wire(ext.pkg, it) }

    /** All loaded sources, or those of one package */
    fun sources(extensions: Collection<LoadedExtension>, argsJson: String): String {
        val args = HostRuntime.json.decodeFromString<WireSourcesArgs>(argsJson.ifBlank { "{}" })
        val list = extensions.filter { args.pkg == null || it.pkg == args.pkg }
            .flatMap { wire(it) }
        return HostRuntime.json.encodeToString(list)
    }

    suspend fun search(source: AnimeSource, argsJson: String): String = limited(SEARCH_MS, "Suche") {
        val catalogue = source as? AnimeCatalogueSource
            ?: throw HostFailure("unsupported", "Quelle ${source.id} kann nicht suchen")
        val args = HostRuntime.json.decodeFromString<WireSearchArgs>(argsJson.ifBlank { "{}" })
        val page = catalogue.getSearchAnime(args.page, args.query, catalogue.getFilterList())
        HostRuntime.json.encodeToString(WireAnimePage(page.animes.map(::wire), page.hasNextPage))
    }

    /** popular {page} -> WireAnimePage, the source's popular list */
    suspend fun popular(source: AnimeSource, argsJson: String): String = limited(SEARCH_MS, "Beliebt-Liste") {
        val args = HostRuntime.json.decodeFromString<WireBrowseArgs>(argsJson.ifBlank { "{}" })
        val page = source.getPopularAnime(args.page)
        HostRuntime.json.encodeToString(WireAnimePage(page.animes.map(::wire), page.hasNextPage))
    }

    /** latest {page} -> WireAnimePage; a source without supportsLatest is unsupported */
    suspend fun latest(source: AnimeSource, argsJson: String): String = limited(SEARCH_MS, "Neu-Liste") {
        if (!source.supportsLatest) throw HostFailure("unsupported", "Quelle ${source.id} hat keine neuesten Eintraege")
        val args = HostRuntime.json.decodeFromString<WireBrowseArgs>(argsJson.ifBlank { "{}" })
        val page = source.getLatestUpdates(args.page)
        HostRuntime.json.encodeToString(WireAnimePage(page.animes.map(::wire), page.hasNextPage))
    }

    suspend fun episodes(source: AnimeSource, argsJson: String): String = limited(EPISODES_MS, "Folgenliste") {
        val args = HostRuntime.json.decodeFromString<WireEpisodesArgs>(argsJson)
        HostRuntime.json.encodeToString(source.getEpisodeList(anime(args.anime)).map(::wire))
    }

    /** seasons {anime} -> [WireAnime], one entry per season (fetchType "seasons", 3.4) */
    suspend fun seasons(source: AnimeSource, argsJson: String): String = limited(EPISODES_MS, "Staffelliste") {
        val args = HostRuntime.json.decodeFromString<WireSeasonsArgs>(argsJson)
        val update = source.getAnimeSeasonUpdate(anime(args.anime), emptyList(), fetchDetails = false, fetchSeasons = true)
        HostRuntime.json.encodeToString(update.seasons.map(::wire))
    }

    suspend fun videos(source: AnimeSource, argsJson: String, cookies: CookieJar): String = limited(VIDEOS_MS, "Videoliste") {
        val args = HostRuntime.json.decodeFromString<WireVideosArgs>(argsJson)
        HostRuntime.json.encodeToString(loadVideos(source, episode(args.episode), cookies))
    }

    /** The jar the source's client stores its cookies in (the NetworkHelper jar unless the source swapped it) */
    fun cookieJarOf(source: AnimeSource): CookieJar = (source as? AnimeHttpSource)?.client?.cookieJar ?: CookieJar.NO_COOKIES

    /** Hosters (new interface) or the plain video list (old interface), every hoster loaded, videos resolved */
    suspend fun loadVideos(source: AnimeSource, episode: SEpisode, cookies: CookieJar): List<WireVideo> {
        val http = source as? AnimeHttpSource
        val hosters = if (http != null && hasHosters(http)) {
            with(http) { http.getHosterList(episode).sortHosters() }
        } else {
            source.getVideoList(episode).toHosterList()
        }
        val sourceHeaders = http?.headers ?: Headers.headersOf()
        val results = coroutineScope {
            hosters.map { hoster -> async { attempt { hosterVideos(source, hoster) } } }.awaitAll()
        }
        val videos = hosters.zip(results).flatMap { (hoster, result) ->
            val name = if (hoster.hosterName == Hoster.NO_HOSTER_LIST) "" else hoster.hosterName
            result.getOrNull().orEmpty().map { wire(it, name, sourceHeaders, cookies) }
        }
        if (videos.isEmpty()) results.firstNotNullOfOrNull { it.exceptionOrNull() }?.let { throw it }
        return videos
    }

    /** EpisodeLoader.checkHasHosters: a class below the base classes declares one of the hoster methods */
    fun hasHosters(source: AnimeHttpSource): Boolean {
        var current: Class<*> = source.javaClass
        while (true) {
            if (current == ParsedAnimeHttpSource::class.java || current == AnimeHttpSource::class.java) return false
            if (current.declaredMethods.any { it.name in HOSTER_METHODS }) return true
            current = current.superclass ?: return false
        }
    }

    /** EpisodeLoader.getVideos plus HosterLoader.getResolvedVideo for each video; unresolvable videos are dropped */
    private suspend fun hosterVideos(source: AnimeSource, hoster: Hoster): List<Video> {
        val http = source as? AnimeHttpSource ?: return hoster.videoList ?: error("Quelle ${source.id} kann keine Hoster laden")
        val raw = hoster.videoList ?: http.getVideoList(hoster)
        val parsed = raw.map { if (it.videoUrl != "null") it else it.copy(videoUrl = http.getVideoUrl(it)) }
        val sorted = with(http) { parsed.sortVideos() }
        val resolved = coroutineScope {
            sorted.map { video ->
                async { if (video.initialized) video else attempt { http.resolveVideo(video) }.getOrNull() }
            }.awaitAll()
        }
        return resolved.filterNotNull().filter { it.videoUrl.isNotEmpty() && it.videoUrl != "null" }
    }

    fun wire(video: Video, hoster: String, sourceHeaders: Headers, cookies: CookieJar) = WireVideo(
        url = video.videoUrl,
        title = video.videoTitle,
        hoster = hoster,
        resolution = video.resolution,
        headers = headersFor(video, sourceHeaders, cookies),
        subtitles = video.subtitleTracks.map { WireTrack(it.url, it.lang) },
        audios = video.audioTracks.map { WireTrack(it.url, it.lang) },
        mpvArgs = video.mpvArgs.map { listOf(it.first, it.second) },
        needsHostServer = needsHostServer(video.videoUrl),
    )

    /** Video headers (else the source headers), the source User-Agent if missing, cookies of the jar for the video url */
    fun headersFor(video: Video, sourceHeaders: Headers, cookies: CookieJar): Map<String, String> {
        val map = LinkedHashMap<String, String>()
        fun key(name: String) = map.keys.firstOrNull { it.equals(name, ignoreCase = true) }
        for ((name, value) in video.headers ?: sourceHeaders) {
            val existing = key(name)
            if (existing == null) map[name] = value
            else map[existing] = map.getValue(existing) + (if (name.equals(COOKIE, true)) "; " else ", ") + value
        }
        if (key(USER_AGENT) == null) sourceHeaders[USER_AGENT]?.let { map[USER_AGENT] = it }
        val url = video.videoUrl.toHttpUrlOrNull() ?: return map
        val cookieKey = key(COOKIE)
        val present = cookieKey?.let { k -> map.getValue(k).split(';').map { it.substringBefore('=').trim() }.toSet() }.orEmpty()
        val added = cookies.loadForRequest(url).filter { it.name !in present }.joinToString("; ") { "${it.name}=${it.value}" }
        if (added.isNotEmpty()) map[cookieKey ?: COOKIE] = cookieKey?.let { map.getValue(it) + "; " + added } ?: added
        return map
    }

    /** The url points at a server on the device itself (an extension's local HttpServer) */
    fun needsHostServer(url: String): Boolean {
        val host = url.toHttpUrlOrNull()?.host?.lowercase() ?: return false
        return host == "localhost" || host == "::1" || host == "0.0.0.0" || host.startsWith("127.")
    }

    fun wire(episode: SEpisode): WireEpisode {
        val number = episode.episode_number
        return WireEpisode(
            url = episode.url,
            name = episode.name,
            number = if (number.isFinite() && number >= 0f) number.toString().toDouble() else -1.0,
            date = episode.date_upload.takeIf { it > 0 },
            scanlator = episode.scanlator?.takeIf { it.isNotBlank() },
            memo = episode.memo.takeIf { it.isNotEmpty() }?.toString(),
        )
    }

    fun anime(wire: WireAnime): SAnime = SAnime.create().apply {
        url = wire.url
        title = wire.title
        thumbnail_url = wire.thumbnail
        fetch_type = if (wire.fetchType == "seasons") FetchType.Seasons else FetchType.Episodes
        wire.season?.let { season_number = it }
        memo = memo(wire.memo)
    }

    fun episode(wire: WireEpisode): SEpisode = SEpisode.create().apply {
        url = wire.url
        name = wire.name
        episode_number = wire.number.toFloat()
        wire.date?.let { date_upload = it }
        scanlator = wire.scanlator
        memo = memo(wire.memo)
    }

    internal fun wire(anime: SAnime) = WireAnime(
        url = anime.url,
        title = anime.title,
        thumbnail = anime.thumbnail_url,
        memo = anime.memo.takeIf { it.isNotEmpty() }?.toString(),
        season = anime.season_number.takeIf { it >= 0 },
        fetchType = if (anime.fetch_type == FetchType.Seasons) "seasons" else "episodes",
    )

    private fun memo(text: String?): JsonObject =
        text?.let { runCatching { HostRuntime.json.parseToJsonElement(it) as? JsonObject }.getOrNull() } ?: JsonObject.EMPTY

    private suspend fun <T> limited(ms: Long, what: String, block: suspend () -> T): T =
        try {
            withTimeout(ms) { block() }
        } catch (e: TimeoutCancellationException) {
            throw HostFailure("timeout", "$what nach ${ms / 1000} s abgebrochen", e)
        }

    /** runCatching that lets cancellation through */
    private suspend fun <T> attempt(block: suspend () -> T): Result<T> =
        try {
            Result.success(block())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            Result.failure(e)
        }

    private val HOSTER_METHODS = setOf("getHosterList", "hosterListRequest", "hosterListParse")
    private const val COOKIE = "Cookie"
    private const val USER_AGENT = "User-Agent"
}

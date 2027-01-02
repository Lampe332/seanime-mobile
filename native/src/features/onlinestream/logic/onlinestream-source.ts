import type { TorrentResult , AnilistAnime, OnlineEpisodeSource, OnlineEpisode, StreamVideo } from "@/api/types"
import type { StremioTorrent } from "@/api/hooks/stremio.hooks"
import type { OfflineDownloadInput } from "@/api/types/variables"
import { chooseVariant } from "@/core/offline/hls"
import { chooseSource, heightOf, qualityName } from "@/core/offline/quality"
import type { Translate } from "@/lib/language/app-language"
import { noConnectionText } from "@/features/player/logic/player-connection"
import type { OnlinestreamSubtitlePreference } from "./onlinestream.atoms"
import { findPreferredSubtitleTrack, isDefaultSubtitleTrack } from "./onlinestream-subtitle-preference"

/*
 * The source choice of the online stream page (videos, servers, the chosen one, the
 * stream's address), as plain rules so the screen and the tests share them.
 */

function normalizeLabel(value: string | null | undefined) {
    return value?.trim().toLowerCase() ?? null
}

function qualityResolution(value: string | null | undefined) {
    const normalized = normalizeLabel(value)
    if (!normalized) return null
    return normalized.match(/\b(\d{3,4}p|auto|default)\b/i)?.[1]?.toLowerCase() ?? null
}

/** Only real URLs may reach the player; status-only entries stay in the server list so a hoster remains selectable. */
export function playableVideoSources(source: OnlineEpisodeSource | undefined, server: string | undefined) {
    const seen = new Set<string>()
    return (source?.videoSources ?? []).filter(item => {
        if (item.server !== server || !item.url?.trim()) return false
        const key = `${item.url}|${item.quality}|${item.server}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
}

/** The servers of an episode: the ones with a status first, then those that only have sources. */
export function episodeServers(source: OnlineEpisodeSource | undefined) {
    if (!source) return []
    const names = [
        ...(source.servers ?? []).map(status => status.server),
        ...(source.videoSources ?? []).map(item => item.server),
    ].filter((value): value is string => !!value?.trim())
    return [...new Set(names)]
}

/** What a source's label says of its height, also that it says nothing ("Auto") */
const HEIGHT_TEXT = /\d{3,4}\s?x\s?\d{3,4}|\d{3,4}p(?![a-z])|^\s*\d{3,4}\s*$|auto|default/i

function labelOfHeight(label: string, height: number): string {
    if (HEIGHT_TEXT.test(label)) return label.replace(HEIGHT_TEXT, qualityName(height))
    return label.trim() ? `${label} - ${qualityName(height)}` : qualityName(height)
}

/**
 * The sources with one entry for each height their streams really have (`heightsOf`, by address), the highest first. An
 * address whose heights are not known stays as the provider lists it, and so does one that has just the height it names.
 * A provider may list several heights of one address itself: they become the same entries. Nothing to change: `sources`.
 */
export function splitByHeight<T extends StreamVideo & VideoSourceExtras>(sources: T[], heightsOf: (url: string) => number[] | undefined): T[] {
    const keyOf = (source: T) => JSON.stringify([source.server, source.url, labelOfHeight(source.quality, 0), source.audioLanguages])
    const done = new Set<string>()
    let changed = false
    const split = sources.flatMap(source => {
        const heights = heightsOf(source.url)
        if (!heights?.length || source.listed !== undefined) return [source]
        const key = keyOf(source)
        if (done.has(key)) return []
        done.add(key)
        const group = sources.filter(other => keyOf(other) === key)
        if (group.length === 1 && heights.length === 1 && heightOf(source.quality) === heights[0]) return group
        changed = true
        return heights.map(height => {
            const own = group.find(other => heightOf(other.quality) === height) ?? source
            const { label } = own as { label?: unknown }
            return {
                ...own, listed: own.quality, quality: labelOfHeight(own.quality, height),
                ...(typeof label === "string" && HEIGHT_TEXT.test(label) ? { label: labelOfHeight(label, height) } : {}),
            }
        })
    })
    return changed ? split : sources
}

/** The entry of the same address (splitByHeight) that plays for the stored quality, else for the height the provider named, else the highest */
export function ofWantedHeight<T extends StreamVideo & VideoSourceExtras>(source: T, sources: T[], quality: string | undefined): T {
    if (source.listed === undefined) return source
    const same = sources.filter(other => other.listed !== undefined && other.url === source.url && other.server === source.server
        && String(other.audioLanguages) === String(source.audioLanguages))
    const wanted = heightOf(quality ?? "") || heightOf(source.listed) || 9999
    const height = chooseVariant(same.map(other => ({ url: other.url, height: heightOf(other.quality), bandwidth: 0, audio: "" })), `${wanted}p`)?.height
    return heightOf(source.quality) === height ? source : same.find(other => heightOf(other.quality) === height) ?? source
}

/** The height to play of a source: its own where its stream's heights are known, else the stored quality's, else the one its label names; 0: none */
export function wantedHeightOf(source: StreamVideo & VideoSourceExtras, quality: string | undefined): number {
    return (source.listed === undefined && heightOf(quality ?? "")) || heightOf(source.quality)
}

/** The entries of "Quality": each name once, from the highest to the lowest where all of them name a height */
export function qualityNames(sources: StreamVideo[]): string[] {
    const names = [...new Set(sources.map(source => source.quality))]
    return names.every(name => heightOf(name) > 0) ? names.sort((a, b) => heightOf(b) - heightOf(a)) : names
}

/**
 * The source to play for the stored quality: the exact label, else the same resolution, else "auto"/"default", else the
 * nearest height (the next lower one first); without a stored height the best of 1080p/720p/480p/360p (preferring
 * "default" among them).
 */
export function chooseVideoSource<T extends StreamVideo & VideoSourceExtras>(sources: T[], server: string | undefined, quality: string | undefined): T | undefined {
    let filtered = [...sources]
    if (server && filtered.some(n => n.server === server)) filtered = filtered.filter(n => n.server === server)
    const normalizedQuality = normalizeLabel(quality)
    const preferredResolution = qualityResolution(quality)
    const hasExactQuality = !!normalizedQuality && filtered.some(n => normalizeLabel(n.quality) === normalizedQuality)
    const hasPreferredResolution = !!preferredResolution && filtered.some(n => qualityResolution(n.quality) === preferredResolution)
    const hasAuto = filtered.some(n => n.quality === "auto")

    if (hasExactQuality) {
        filtered = filtered.filter(n => normalizeLabel(n.quality) === normalizedQuality)
    } else if (hasPreferredResolution) {
        filtered = filtered.filter(n => qualityResolution(n.quality) === preferredResolution)
    } else if (hasAuto) {
        filtered = filtered.filter(n => n.quality.toLowerCase() === "auto" || n.quality.toLowerCase().includes("default"))
    } else if (heightOf(quality ?? "") > 0) {
        filtered = [chooseSource(filtered, "", quality!)].filter(source => source !== undefined)
    } else {
        for (const resolution of ["1080p", "720p", "480p", "360p"]) {
            if (filtered.some(n => n.quality.includes(resolution))) {
                filtered = filtered.filter(n => n.quality.includes(resolution))
                break
            }
        }
        if (filtered.some(n => n.quality.includes("default"))) filtered = filtered.filter(n => n.quality.includes("default"))
    }
    return filtered[0] && ofWantedHeight(filtered[0], sources, quality)
}

/** A stream of an addon as the page and the player list it: its key (`quality`) and the addon's full texts */
export type StreamChoice = { quality: string, name: string, description: string }

/**
 * The streams of a stream addon to choose from (core/stremio/streams.ts streamName/streamDescription), in the addon's
 * order and with every line of its texts. Sources of other providers carry no such texts and give [].
 */
export function streamChoices(sources: (StreamVideo & { streamName?: unknown, streamDescription?: unknown })[]): StreamChoice[] {
    return sources.filter(source => typeof source.streamName === "string").map(source => ({
        quality: source.quality,
        name: (source.streamName as string) || source.quality,
        description: typeof source.streamDescription === "string" ? source.streamDescription : "",
    }))
}

/** A stream picked from an addon's list: for which episode, its key there, and its name (the addon's first lines) */
export type StreamPick = { episode: number, quality: string, name: string }

/**
 * The key of the picked stream for `episode`: the pick itself on its own episode; on another one (the next episode, auto
 * next) the stream with the same name, so "720p" stays 720p. Nothing when no stream there has that name.
 */
export function carriedStreamPick(choices: StreamChoice[], pick: StreamPick | null | undefined, episode: number): string | undefined {
    if (!pick) return undefined
    if (pick.episode === episode) return pick.quality
    return choices.find(choice => choice.name === pick.name)?.quality
}

/** The source to play: the stream picked from an addon's list (by its unique quality), else chooseVideoSource */
export function pickedVideoSource(sources: StreamVideo[], server: string | undefined, quality: string | undefined, picked: string | undefined) {
    const hit = picked ? sources.find(source => source.quality === picked && (!server || source.server === server)) : undefined
    return hit ?? chooseVideoSource(sources, server, quality)
}

/** The server's proxy URL for a source that needs headers; tokenQuery starts with "&". */
function proxyUrl(baseUrl: string, url: string, headers: Record<string, string>, tokenQuery: string) {
    return `${baseUrl}/api/v1/proxy?url=${encodeURIComponent(url)}&headers=${encodeURIComponent(JSON.stringify(headers))}${tokenQuery}`
}

export type OnlineStream = {
    url: string
    subtitles: { index: number, label: string, language: string, src: string, default: boolean }[]
    /** Only without the proxy (`direct`): the headers the player itself has to send, {} when the source needs none. */
    headers?: Record<string, string>
    /** The source's separate audio files, through the proxy like the video */
    audioTracks?: { url: string; language: string }[]
    /** The source's own mpv options (the player sets only those of its fixed list) */
    mpvOptions?: [string, string][]
}

/** Beyond the contract (core/streams/onlinestream.ts sourcesOf): what a source of the extension host may bring */
export type VideoSourceExtras = {
    audioTracks?: { url: string; language: string }[]
    mpvOptions?: [string, string][]
    audioLanguages?: string[]
    /** the provider's own `quality`, of an entry made for one height of the stream (splitByHeight) */
    listed?: string
}

/**
 * The URL the player gets, with its subtitle files: a source with headers goes through the server's proxy (which sends
 * the headers to the provider), the others are played directly.
 *
 * `direct` (core area "streams", off by default): no proxy; the provider's own addresses go to the
 * player together with the headers, and mpv sends them with every request of the stream.
 */
export function buildOnlineStream(source: StreamVideo & VideoSourceExtras, baseUrl: string, tokenQuery: string, direct: boolean = false): OnlineStream {
    const headers = source.headers
    const shouldProxy = !direct && !!headers && Object.keys(headers).length > 0
    const wrap = (url: string) => shouldProxy ? proxyUrl(baseUrl, url, headers!, tokenQuery) : url
    return {
        ...(direct ? { headers: headers ?? {} } : {}),
        url: wrap(source.url),
        subtitles: (source.subtitles ?? []).map((sub, index) => ({
            index,
            label: sub.language,
            language: sub.language,
            src: wrap(sub.url),
            default: !!isDefaultSubtitleTrack(source.subtitles ?? [], index),
        })),
        ...(source.audioTracks?.length ? { audioTracks: source.audioTracks.map(track => ({ url: wrap(track.url), language: track.language })) } : {}),
        ...(source.mpvOptions?.length ? { mpvOptions: source.mpvOptions } : {}),
    }
}

/**
 * The stream built anew while it plays: what is the same stays the same object, so subtitles that came later reach the
 * player without a new list of open options.
 */
export function rebuiltStream(playing: OnlineStream | null, next: OnlineStream): OnlineStream {
    if (!playing) return next
    const { subtitles: had, ...open } = playing
    const { subtitles, ...nextOpen } = next
    if (JSON.stringify(open) !== JSON.stringify(nextOpen)) return next
    return JSON.stringify(had) === JSON.stringify(subtitles) ? playing : { ...playing, subtitles }
}

/** Whether a source needs the proxy, i.e. whether its stream URL carries the app's token. */
export function needsProxy(source: StreamVideo) {
    return !!source.headers && Object.keys(source.headers).length > 0
}

/**
 * "Save this episode" in the player: the provider's own URL, headers and subtitle files, never the proxy URL the player
 * plays (that one carries the app's token; the server downloads from the provider itself and never sends its token
 * there). Offline downloads only take whole episode numbers.
 */
export function onlineDownloadRequest({ media, episode, source, dubbed, provider }: {
    media: AnilistAnime
    episode: OnlineEpisode
    source: StreamVideo
    dubbed: boolean
    provider?: string | null
}): OfflineDownloadInput | null {
    if (!Number.isInteger(episode.number) || !source.url?.trim()) return null
    return {
        key: "",
        url: source.url,
        type: source.type === "m3u8" ? "m3u8" : "mp4",
        headers: source.headers ?? {},
        subtitles: (source.subtitles ?? []).map((sub, index) => ({
            url: sub.url,
            language: sub.language,
            isDefault: !!isDefaultSubtitleTrack(source.subtitles ?? [], index),
        })),
        mediaId: media.id,
        episode: String(episode.number),
        dubbed,
        quality: source.quality,
        provider: provider ?? "",
        server: source.server,
        title: media.title?.userPreferred || media.title?.romaji || "",
        coverUrl: media.coverImage?.extraLarge || media.coverImage?.large || "",
        bannerUrl: media.bannerImage || "",
        episodeTitle: episode.title || episode.metadata?.episodeTitle || "",
        episodeImageUrl: episode.image || episode.metadata?.episodeMetadata?.image || "",
        episodeDescription: episode.description || "",
    }
}

/**
 * The subtitle of an online stream once mpv lists its tracks: the one saved for
 * this anime (-1 = off), else null so the player's usual choice (track memory, preferred languages) runs.
 */
export function preferredOnlineSubtitle(tracks: { id: number, type: string, lang: string, title: string }[], preference: OnlinestreamSubtitlePreference | undefined) {
    if (!preference) return null
    if (preference.off) return -1
    const subs = tracks.filter(track => track.type === "sub").map(track => ({ number: track.id, language: track.lang, label: track.title }))
    return findPreferredSubtitleTrack(subs, preference)?.number ?? null
}

/**
 * Why the chosen episode does not play, for the page and the player (null while nothing failed). A source request that
 * failed without the server's own reason (network error, timeout) falls back to the cycler's error, then to a plain text:
 * before, it stayed null and the player kept loading with no text under "Retry source".
 */
export function onlineSourceFailure(s: {
    noPlayableSource: boolean
    sourceError: boolean
    /** the server's reason of a failed source request (its `error` field), if it sent one */
    sourceErrorText: string | null | undefined
    playbackError: string | null
    /** an addon found torrents only: they are played from the list below */
    onlyTorrents?: boolean
    /** false: the device has no connection */
    online?: boolean
}, t: Translate): string | null {
    if (s.online === false && (s.noPlayableSource || s.sourceError || s.playbackError)) return noConnectionText(t)
    if (s.noPlayableSource && s.onlyTorrents) return t("The add-on found only torrents. Play one with debrid or as a torrent.", "Das Addon hat nur Torrents gefunden. Spiele einen mit Debrid oder als Torrent ab.")
    if (s.noPlayableSource) return t("No playable source. Choose another server or source.", "Keine abspielbare Quelle. Wähle einen anderen Server oder eine andere Quelle.")
    if (s.sourceError) {
        return s.sourceErrorText || s.playbackError
            || t("The source could not load this episode. Try another server or source.", "Die Quelle konnte diese Folge nicht laden. Probiere einen anderen Server oder eine andere Quelle.")
    }
    return s.playbackError
}

/**
 * The key a playback error belongs to (every new source starts without one). `attempt` counts "Retry source": the same
 * source URL after a retry is a new key, so the old error goes and the stream is built and loaded again.
 */
export function onlineSourceKey(s: { provider: string | null, server: string | undefined, dubbed: boolean, episode: number | null, url: string | undefined, attempt: number }) {
    return `${s.provider}|${s.server}|${s.dubbed}|${s.episode}|${s.url ?? ""}|${s.attempt}`
}

/** The stream to build, null for none: nothing plays, or a retry still waits for the source's new answer (`held`) */
export function onlineStreamKey(s: { wanted: boolean, held: boolean, provider: string | null, dubbed: boolean, attempt: number,
    source: { server?: string, quality?: string, url?: string } | null | undefined }): string | null {
    if (!s.wanted || s.held || !s.source?.url) return null
    return `${s.provider}|${s.dubbed}|${s.source.server}|${s.source.url}|${s.attempt}`
}

/** The error of this source, null when the error belongs to another one (an earlier source or attempt). */
export function errorOfSource(state: { key: string, message: string } | null, key: string): string | null {
    return state?.key === key ? state.message : null
}

/** The provider's search found no entry for the anime (core streams/onlinestream.ts, 404): an empty list, not a failure */
export function isNoEntryFound(error: unknown): boolean {
    const response = (error as { response?: { status?: number, data?: { error?: unknown } } } | null)?.response
    return response?.status === 404 && typeof response.data?.error === "string" && response.data.error.includes("no matching entry found")
}

/** The magnet link of an addon's torrent: its hash, its name and the trackers it named ("tracker:" entries, not "dht:") */
export function magnetOfStremio(torrent: StremioTorrent): string {
    const trackers = torrent.trackers.filter(tracker => !tracker.startsWith("dht:")).map(tracker => tracker.replace(/^tracker:/, ""))
    return [`magnet:?xt=urn:btih:${torrent.infoHash}`, ...(torrent.name ? [`dn=${encodeURIComponent(torrent.name)}`] : []),
        ...trackers.map(tracker => `tr=${encodeURIComponent(tracker)}`)].join("&")
}

/** An addon's torrent as the torrent and debrid streams take it (they need its hash and magnet link, not its numbers) */
export function animeTorrentOfStremio(torrent: StremioTorrent): TorrentResult {
    const magnet = magnetOfStremio(torrent)
    return {
        name: torrent.title || torrent.name || torrent.infoHash, date: "", size: 0, formattedSize: "", seeders: 0, leechers: 0, downloadCount: 0,
        link: magnet, downloadUrl: "", magnetLink: magnet, infoHash: torrent.infoHash, isBestRelease: false, confirmed: false,
    }
}

/**
 * The shown title of a manual match. Most providers keep a plain id; an APK source keeps a short JSON text with the
 * title in "t" (the host's searchResultOf), which is shown instead of the raw text.
 */
export function matchedTitle(animeId: string | null | undefined): string {
    if (!animeId) return ""
    if (animeId.startsWith("{")) {
        try {
            const key = JSON.parse(animeId) as { t?: unknown }
            if (typeof key.t === "string" && key.t.trim()) return key.t.trim()
        } catch {
            // not JSON after all: shown as it is
        }
    }
    return animeId
}

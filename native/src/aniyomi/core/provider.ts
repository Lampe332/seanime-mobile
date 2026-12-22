// geschrieben nach: Aniyomi-Plan 3.3 (Datenfluss), Phase 1 (Schnittstellen, Regeln der Abbildung), 10.4 Phase 1;
// Folgennummern nach der Logik von EpisodeRecognition.kt (Aniyomi), Vertrag onlinestream-provider.d.ts
// The host's sources as online stream providers of the app: the prefix of their ids and the mapping onto the contract
// (SearchResult, EpisodeDetails, EpisodeServer). Everything but aniyomiProvider is a pure function.
import { inOrder } from "@/core/database/database"
import { CoreError } from "@/core/errors"
import type { StreamEnvironment } from "@/core/streams/onlinestream"

import { type AniyomiAnime, type AniyomiEpisode, type AniyomiSource, type AniyomiVideo, type HostBridge, HostCallError, cloudflareFailure } from "./bridge"
import { countCrash, resetCrashes } from "./store"

export type { AniyomiAnime, AniyomiEpisode, AniyomiVideo } from "./bridge"

export const ANIYOMI_PREFIX = "aniyomi-"

/** an anime sorted by seasons: the search offers its seasons, the anime itself has no episodes */
export const SEASON_PICK_TEXT = "this anime has several seasons; pick one of them in the search."

// ---- the contract (onlinestream-provider.d.ts), as onlinestream.ts uses it ----

export type SearchResult = { id: string; title: string; url: string; subOrDub: "sub" | "dub" | "both" }
export type EpisodeDetails = { id: string; number: number; url: string; title?: string }
export type VideoSourceType = "mp4" | "m3u8" | "unknown"
export type VideoSubtitle = { id: string; url: string; language: string; isDefault: boolean }
/** A separate audio file of a video (the player adds it to the stream); beyond the contract, like `mpvOptions` */
export type VideoAudioTrack = { url: string; language: string }
export type VideoSource = {
    url: string
    type: VideoSourceType
    quality: string
    label?: string
    subtitles: VideoSubtitle[]
    /** only when the video has separate audio */
    audioTracks?: VideoAudioTrack[]
    /** the extension's mpv options as it gave them; the player sets only those of its fixed list (player-logic) */
    mpvOptions?: [string, string][]
}
export type EpisodeServer = { server: string; headers: Record<string, string>; status?: "available" | "unavailable"; error?: string; videoSources: VideoSource[] }
/** The shape of `Provider` in onlinestream.ts */
export type Provider = { id: string; call: <T>(method: string, ...args: unknown[]) => Promise<T> }
/** An entry of the provider list, as manage.ts lists the installed ones */
export type ProviderListing = { id: string; name: string; lang: string; episodeServers: string[]; supportsDub: boolean }

// ---- ids ----

export function isAniyomiId(id: string): boolean {
    return id.startsWith(ANIYOMI_PREFIX) && id.length > ANIYOMI_PREFIX.length
}

/** The source's id is text: the number can be larger than 2^53 */
export function providerIdOf(sourceId: string): string {
    return ANIYOMI_PREFIX + sourceId
}

export function sourceIdOf(id: string): string {
    if (!isAniyomiId(id)) throw new CoreError(`online stream provider not found: ${id}`, 404)
    return id.slice(ANIYOMI_PREFIX.length)
}

export function listingOf(source: Pick<AniyomiSource, "id" | "name" | "lang">): ProviderListing {
    return { id: providerIdOf(source.id), name: source.name, lang: source.lang, episodeServers: [], supportsDub: false }
}

/** The result's id is a short JSON text the anime can be built again from: {"u": url, "t": title, "m": memo, "f": "s"} */
export function searchResultOf(anime: AniyomiAnime): SearchResult {
    const key: Record<string, string> = { u: anime.url, t: anime.title }
    if (anime.memo) key.m = anime.memo
    if (anime.fetchType === "seasons") key.f = "s"
    return { id: JSON.stringify(key), title: anime.title, url: anime.url, subOrDub: "both" }
}

export function animeOf(id: string): AniyomiAnime {
    let key: unknown
    try {
        key = JSON.parse(id)
    } catch {
        key = null
    }
    if (typeof key !== "object" || key === null || Array.isArray(key) || typeof (key as { u?: unknown }).u !== "string") {
        throw new CoreError(`not an anime of the source: ${id.slice(0, 80)}`, 400)
    }
    const { u, t, m, f } = key as { u: string; t?: unknown; m?: unknown; f?: unknown }
    const anime: AniyomiAnime = { url: u, title: typeof t === "string" ? t : "" }
    if (typeof m === "string" && m !== "") anime.memo = m
    if (f === "s") anime.fetchType = "seasons"
    return anime
}

// ---- episode numbers (EpisodeRecognition.kt) ----

const NUMBER = /([0-9]+)(\.[0-9]+)?(\.?[a-z]+)?/
const BASIC = new RegExp(`(?<=ep\\.|ep\\.\\s|ep\\s|episode\\s|e)${NUMBER.source}`)
const UNWANTED = /\b(?:v|ver|vol|version|volume|season|s)[^a-z]?[0-9]+/g
const UNWANTED_SPACE = /\s(?=extra|special|omake)/g

function decimalOf(decimal: string | undefined, alpha: string | undefined): number {
    if (decimal) return Number(decimal)
    if (alpha) {
        if (alpha.includes("extra")) return 0.99
        if (alpha.includes("omake")) return 0.98
        if (alpha.includes("special")) return 0.97
        const letter = alpha.replace(/^\.+/, "")
        if (letter.length === 1) {
            const position = letter.charCodeAt(0) - ("a".charCodeAt(0) - 1)
            return position >= 10 ? 0 : position / 10
        }
    }
    return 0
}

function numberOfMatch(match: RegExpExecArray): number {
    return Number(match[1]) + decimalOf(match[2], match[3])
}

/** The number in an episode's name, or -1 */
export function recognizedNumber(animeTitle: string, name: string): number {
    let clean = name.toLowerCase()
    if (animeTitle) clean = clean.split(animeTitle.toLowerCase()).join("")
    clean = clean.trim().replaceAll(",", ".").replaceAll("-", ".").replace(UNWANTED_SPACE, "")
    const all = [...clean.matchAll(new RegExp(NUMBER.source, "g"))]
    if (all.length === 0) return -1
    if (all.length > 1) {
        const rest = clean.replace(UNWANTED, "")
        const found = BASIC.exec(rest) ?? NUMBER.exec(rest)
        if (found) return numberOfMatch(found)
    }
    return numberOfMatch(all[0] as RegExpExecArray)
}

/**
 * One episode for the contract. The number is the source's when it gave one (0 or more), else the one in its name, else
 * `position` (1 for the oldest). The whole episode rides along as `raw` for the videos call.
 */
export function episodeOf(episode: AniyomiEpisode, position: number, animeTitle = ""): EpisodeDetails & { raw: AniyomiEpisode } {
    let number = episode.number >= 0 ? episode.number : recognizedNumber(animeTitle, episode.name)
    if (number < 0) number = position
    return { id: episode.url, number, url: episode.url, title: episode.name || undefined, raw: episode }
}

/**
 * The source's list (newest first, as Aniyomi sources give it) as the contract's episodes. Episodes with a decimal
 * number (specials like 12.5) are left out: the episode list matches the anime's episodes by whole numbers only.
 */
export function episodesOf(list: AniyomiEpisode[], animeTitle = ""): (EpisodeDetails & { raw: AniyomiEpisode })[] {
    return list.map((episode, index) => episodeOf(episode, list.length - index, animeTitle)).filter(episode => Number.isInteger(episode.number))
}

// ---- videos ----

export function sourceTypeOf(url: string): VideoSourceType {
    const path = url.split(/[?#]/)[0]!.toLowerCase()
    if (path.endsWith(".m3u8")) return "m3u8"
    if (path.endsWith(".mp4")) return "mp4"
    return "unknown"
}

function headersKey(headers: Record<string, string>): string {
    return JSON.stringify(Object.entries(headers).sort(([a], [b]) => a.localeCompare(b)))
}

/**
 * One server per hoster and set of headers, in the order the source sorted its videos. Every video plays: one behind the
 * extension's own server too (the player holds the host while it plays), separate audio goes along as `audioTracks`.
 */
export function serversOf(videos: AniyomiVideo[]): EpisodeServer[] {
    const servers = new Map<string, EpisodeServer>()
    for (const video of videos) {
        const name = video.hoster || "Video"
        const key = `${name}\n${headersKey(video.headers)}`
        let server = servers.get(key)
        if (!server) {
            server = { server: name, headers: { ...video.headers }, videoSources: [] }
            servers.set(key, server)
        }
        server.videoSources.push({
            url: video.url,
            type: sourceTypeOf(video.url),
            quality: video.title || (video.resolution ? `${video.resolution}p` : "default"),
            subtitles: video.subtitles.map((track, index) => ({ id: String(index), url: track.url, language: track.lang, isDefault: index === 0 })),
            ...(video.audios.length ? { audioTracks: video.audios.map(track => ({ url: track.url, language: track.lang })) } : {}),
            ...(video.mpvArgs.length ? { mpvOptions: video.mpvArgs.map(([name, value]): [string, string] => [name, value]) } : {}),
        })
    }
    return [...servers.values()]
}

// ---- the provider ----

/** A host failure as the core's error: a Cloudflare check that was not passed and a timeout say so */
function failureOfHost(id: string, method: string, error: unknown): unknown {
    if (!(error instanceof HostCallError)) return error
    if (error.kind === "timeout") return new CoreError(`${id}: ${method} took too long`)
    if (error.kind === "cloudflare") return cloudflareFailure(id)
    return new CoreError(`${id}: ${method} failed (${error.kind}): ${error.message}`)
}

function prefixed(id: string, error: unknown): unknown {
    return error instanceof CoreError && error.status === 422 ? new CoreError(`${id}: ${error.message}`, 422) : error
}

/** Counts a crash of the package's process in the store (the list marks it broken at CRASH_LIMIT); an answer clears the count */
async function noteOutcome(environment: StreamEnvironment, pkg: string, crashed: boolean): Promise<void> {
    try {
        const database = await environment.core.database()
        await inOrder<unknown>(database, () => (crashed ? countCrash(database, pkg) : resetCrashes(database, pkg)))
    } catch (error) {
        console.warn(`crash count of ${pkg}:`, error instanceof Error ? error.message : String(error))
    }
}

/** `pkg`: the extension of the source, whose crashes are counted */
export async function aniyomiProvider(environment: StreamEnvironment, id: string, bridge: HostBridge, pkg?: string): Promise<Provider> {
    const sourceId = sourceIdOf(id)
    const methods: Record<string, (...args: unknown[]) => Promise<unknown>> = {
        search: async options => {
            const query = typeof options === "object" && options !== null ? (options as { query?: unknown }).query : undefined
            const page = await bridge.search(sourceId, typeof query === "string" ? query : "", 1)
            // an anime sorted by seasons: its seasons are the results (one after another, the host runs one call at a time)
            const results: ReturnType<typeof searchResultOf>[] = []
            for (const anime of page.animes) {
                if (anime.fetchType !== "seasons") {
                    results.push(searchResultOf(anime))
                    continue
                }
                const seasons = await bridge.seasons(sourceId, anime).catch((error: unknown) => {
                    console.warn(`${id} seasons:`, error instanceof Error ? error.message : String(error))
                    return []
                })
                results.push(...(seasons.length ? seasons : [anime]).map(searchResultOf))
            }
            return results
        },
        findEpisodes: async entry => {
            const anime = animeOf(String(entry))
            if (anime.fetchType === "seasons") throw new CoreError(SEASON_PICK_TEXT, 422)
            return episodesOf(await bridge.episodes(sourceId, anime), anime.title)
        },
        // every hoster at once: a list of servers (onlinestream.ts takes a list or one answer)
        findEpisodeServer: async episode => {
            const raw = typeof episode === "object" && episode !== null ? (episode as { raw?: unknown }).raw : undefined
            if (typeof raw !== "object" || raw === null) throw new CoreError(`${id}: the episode is not one of the source's`, 400)
            return serversOf(await bridge.videos(sourceId, raw as AniyomiEpisode))
        },
        getSettings: async () => ({ episodeServers: [], supportsDub: false }),
    }
    return {
        id,
        call: async <T>(method: string, ...args: unknown[]): Promise<T> => {
            const run = methods[method]
            if (!run) throw new CoreError(`${id}: ${method} is not a method of the source`, 400)
            await environment.core.pause(`streams: ${id} ${method}`)
            environment.core.mark?.(`${id} ${method}: host`)
            let answer: T
            try {
                answer = (await run(...args)) as T
            } catch (error) {
                // "restarted" is not counted: another call ended the process
                if (pkg && error instanceof HostCallError && error.kind === "crashed") await noteOutcome(environment, pkg, true)
                throw prefixed(id, failureOfHost(id, method, error))
            }
            if (pkg && method !== "getSettings") await noteOutcome(environment, pkg, false) // getSettings asks no host
            return answer
        },
    }
}

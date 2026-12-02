// geschrieben nach: Aniyomi-Plan Phase 1 (Schnittstellen, Zeitlimits) und 10.4; Antwortformen wie SourceCalls.kt/Wire.kt
// The device side for the stream provider: the host's calls as typed promises. hostBridge talks to the host process
// through client.ts; recordedClient answers from a recording, so tests run the same path without a device.
import { CoreError } from "@/core/errors"
import type { HostClient } from "../client"
import type { HostErrorKind, HostResult } from "../types"

/** Search 30 s, episodes 45 s, videos 60 s (plan Phase 1) */
export const SEARCH_MS = 30_000
export const EPISODES_MS = 45_000
export const VIDEOS_MS = 60_000

/** kind: what the source serves (sources answer of the host), anime when the host does not say */
export type AniyomiSource = { id: string; name: string; lang: string; pkg: string; configurable: boolean; kind?: "anime" | "manga" }

/** A source for the provider lists: what the lists and `connect` need, from the store or from the host */
export type ListedSource = Omit<AniyomiSource, "configurable">
/** fetchType "seasons": the source lists seasons instead of episodes (SAnime.fetch_type) */
export type AniyomiAnime = { url: string; title: string; thumbnail?: string; memo?: string; fetchType?: "episodes" | "seasons" }
export type AniyomiPage = { animes: AniyomiAnime[]; hasNextPage: boolean }
export type AniyomiEpisode = { url: string; name: string; number: number; date?: number; scanlator?: string; memo?: string }
export type AniyomiVideo = {
    url: string
    title: string
    hoster: string
    resolution?: number
    headers: Record<string, string>
    subtitles: { url: string; lang: string }[]
    audios: { url: string; lang: string }[]
    mpvArgs: [string, string][]
    needsHostServer: boolean
}

export type HostBridge = {
    sources(): Promise<AniyomiSource[]>
    search(sourceId: string, query: string, page: number): Promise<AniyomiPage>
    /** the source's popular list, hits like search */
    popular(sourceId: string, page: number): Promise<AniyomiPage>
    /** the source's latest updates; a source without them fails with HostCallError kind "unsupported" */
    latest(sourceId: string, page: number): Promise<AniyomiPage>
    episodes(sourceId: string, anime: AniyomiAnime): Promise<AniyomiEpisode[]>
    /** the seasons of an anime with fetchType "seasons", each an anime of its own */
    seasons(sourceId: string, anime: AniyomiAnime): Promise<AniyomiAnime[]>
    videos(sourceId: string, episode: AniyomiEpisode): Promise<AniyomiVideo[]>
}

/** A failed host call, with the kind from plan section 5 */
export class HostCallError extends Error {
    readonly kind: HostErrorKind

    constructor(kind: HostErrorKind, message: string) {
        super(message)
        this.kind = kind
        // failureOf (onlinestream.ts) maps this name to the text for "needs the user"; the providers turn it into
        // cloudflareFailure first, so it only matters for a caller that passes it on raw
        this.name = kind === "cloudflare" ? "CloudflareCheckError" : "HostCallError"
    }
}

/**
 * A source of the host stopped by a Cloudflare check the host's own browser could not pass. Its cookies live in the
 * host's process, so the app's browser cannot help: no offer to solve it, one plain sentence (core-error-text.ts).
 */
export const CLOUDFLARE_FAILED_TEXT = "this source is behind a Cloudflare check that could not be passed. Try again later."

export function cloudflareFailure(id: string): CoreError {
    return new CoreError(`${id}: ${CLOUDFLARE_FAILED_TEXT}`, 503)
}

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
    return typeof value === "string" ? value : ""
}

function optionalText(value: unknown): string | undefined {
    return typeof value === "string" && value !== "" ? value : undefined
}

function records(value: unknown): Json[] {
    return Array.isArray(value) ? value.filter(isRecord) : []
}

function tracks(value: unknown): { url: string; lang: string }[] {
    return records(value).filter(track => text(track.url) !== "").map(track => ({ url: text(track.url), lang: text(track.lang) }))
}

function stringMap(value: unknown): Record<string, string> {
    return isRecord(value) ? Object.fromEntries(Object.entries(value).map(([key, field]) => [key, String(field)])) : {}
}

export function sourceOfWire(value: Json): AniyomiSource {
    const source: AniyomiSource = { id: String(value.id ?? ""), name: text(value.name), lang: text(value.lang), pkg: text(value.pkg), configurable: value.configurable === true }
    if (value.kind === "manga" || value.kind === "anime") source.kind = value.kind
    return source
}

export function animeOfWire(value: Json): AniyomiAnime {
    const anime: AniyomiAnime = { url: text(value.url), title: text(value.title) }
    const thumbnail = optionalText(value.thumbnail)
    const memo = optionalText(value.memo)
    if (thumbnail) anime.thumbnail = thumbnail
    if (memo) anime.memo = memo
    if (value.fetchType === "seasons" || value.fetchType === "episodes") anime.fetchType = value.fetchType
    return anime
}

export function episodeOfWire(value: Json): AniyomiEpisode {
    const episode: AniyomiEpisode = { url: text(value.url), name: text(value.name), number: typeof value.number === "number" && Number.isFinite(value.number) ? value.number : -1 }
    if (typeof value.date === "number" && value.date > 0) episode.date = value.date
    const scanlator = optionalText(value.scanlator)
    const memo = optionalText(value.memo)
    if (scanlator) episode.scanlator = scanlator
    if (memo) episode.memo = memo
    return episode
}

export function videoOfWire(value: Json): AniyomiVideo {
    const video: AniyomiVideo = {
        url: text(value.url),
        title: text(value.title),
        hoster: text(value.hoster),
        headers: stringMap(value.headers),
        subtitles: tracks(value.subtitles),
        audios: tracks(value.audios),
        mpvArgs: (Array.isArray(value.mpvArgs) ? value.mpvArgs : [])
            .filter((pair): pair is unknown[] => Array.isArray(pair) && pair.length === 2)
            .map(([key, field]) => [String(key), String(field)] as [string, string]),
        needsHostServer: value.needsHostServer === true,
    }
    if (typeof value.resolution === "number" && value.resolution > 0) video.resolution = value.resolution
    return video
}

/** The page a search, popular or latest call answers; `method` names the call in the error */
export function animePageOf(answer: unknown, method: string): AniyomiPage {
    if (!isRecord(answer)) throw new HostCallError("host", `${method}: the host's answer is no page`)
    return { animes: records(answer.animes).map(animeOfWire).filter(anime => anime.url !== ""), hasNextPage: answer.hasNextPage === true }
}

export function parsedOf(result: HostResult): unknown {
    if (!result.ok) throw new HostCallError(result.kind, result.message)
    try {
        return JSON.parse(result.json)
    } catch {
        throw new HostCallError("host", `no JSON from the host: ${result.json.slice(0, 120)}`)
    }
}

let calls = 0

function callIdOf(method: string): string {
    calls += 1
    return `stream-${method}-${calls}`
}

export function hostBridge(client: HostClient): HostBridge {
    const ask = async (sourceId: string, method: string, args: unknown, timeoutMs: number) =>
        parsedOf(await client.call(callIdOf(method), sourceId, method, JSON.stringify(args), timeoutMs))
    return {
        sources: async () => records(await ask("", "sources", {}, SEARCH_MS)).map(sourceOfWire).filter(source => source.id !== ""),
        search: async (sourceId, query, page) => animePageOf(await ask(sourceId, "search", { query, page }, SEARCH_MS), "search"),
        popular: async (sourceId, page) => animePageOf(await ask(sourceId, "popular", { page }, SEARCH_MS), "popular"),
        latest: async (sourceId, page) => animePageOf(await ask(sourceId, "latest", { page }, SEARCH_MS), "latest"),
        episodes: async (sourceId, anime) => records(await ask(sourceId, "episodes", { anime }, EPISODES_MS)).map(episodeOfWire).filter(episode => episode.url !== ""),
        seasons: async (sourceId, anime) => records(await ask(sourceId, "seasons", { anime }, EPISODES_MS)).map(animeOfWire).filter(season => season.url !== ""),
        videos: async (sourceId, episode) => records(await ask(sourceId, "videos", { episode }, VIDEOS_MS)).map(videoOfWire).filter(video => video.url !== ""),
    }
}

/** One recorded host call: its method, source and arguments, and the JSON it answered or the failure */
export type RecordedCall = { method: string; sourceId: string; args: unknown; answer?: unknown; failure?: { kind: HostErrorKind; message: string } }

function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b)
}

/** A HostClient that answers `call` from a recording; a call that was not recorded fails as "unsupported" */
export function recordedClient(recording: RecordedCall[]): HostClient {
    const missing = (what: string): Promise<HostResult> => Promise.resolve({ ok: false, kind: "unsupported", message: `${what} is not in the recording` })
    return {
        call: async (_callId, sourceId, method, argsJson) => {
            const args: unknown = JSON.parse(argsJson)
            const found = recording.find(entry => entry.method === method && entry.sourceId === sourceId && sameJson(entry.args, args))
            if (!found) return missing(`${method} ${sourceId} ${argsJson}`)
            if (found.failure) return { ok: false, kind: found.failure.kind, message: found.failure.message }
            return { ok: true, json: JSON.stringify(found.answer ?? null), filePath: null }
        },
        load: () => missing("load"),
        inspect: () => missing("inspect"),
        install: () => missing("install"),
        cancel: () => Promise.resolve(),
        unload: () => Promise.resolve(),
        removeCopy: () => Promise.resolve(0),
    }
}

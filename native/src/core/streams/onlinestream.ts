// geschrieben nach: Aufzeichnungen ONLINESTREAM.* vom 13.11.2026 (GetOnlineStreamEpisodeList, GetOnlineStreamEpisodeSource, GetOnlinestreamMapping, OnlinestreamManualSearch, OnlinestreamManualMapping, RemoveOnlinestreamMapping, OnlineStreamEmptyCache: Felder und Form), dem Vertrag onlinestream-provider.d.ts, den generierten Typen Onlinestream_* und docs/EIGENER-KERN.md §4m; kein Server-Quelltext

import { heightOf } from "../offline/quality"
import { hostOnlinestreamProviders } from "@/aniyomi"

import { CoreError, errorText } from "../errors"
import { readInstalled } from "../extensions/manage/installed"
import type { Errand } from "../extensions/helpers/shared-run"
import { type ManageEnvironment, loaderOf, onlinestreamProviders, preferencesOf, savedUserConfig } from "../extensions/manage/manage"
import { SandboxError } from "../extensions/sandbox/sandbox"
import type { CoreEnvironment } from "../registry"
import { animeWithEpisodes, homeTitle } from "../library/library"
import { animeMetadata } from "../library/metadata"
import { isTvmazeId } from "../tvmaze/tvmaze"
import { type Found, type StreamMedia, chooseEntry } from "./choose"
import { type StoredEpisodes, forgetStoredEpisodes, lastStoredProvider, readStoredEpisodes, storeMark, writeStoredEpisodes } from "./episode-store"
import { mappingOf, removeMapping, setMapping } from "./mappings"
import { isStremioProvider, stremioEpisodeList, stremioEpisodeSource, stremioMapping, stremioNoMapping } from "../stremio/provider"
import { isRecord, type Json, recordOf, text, withoutUndefined } from "../values"

/*
 * Online streams in the core (area `streams`). The work is the extension's, in its own sandbox (3a–3e):
 * search → choose the entry (choose.ts, or the user's mapping) → findEpisodes → findEpisodeServer. The core keeps the
 * provider's episodes and sources for a while (below) and answers in the form the hooks know from the server.
 *
 * The episodes' titles, pictures and summaries are not the provider's: they are the anime's metadata, which still
 * belongs to the server (stage 5). The core takes them from the server's answer for the anime's page, or its last
 * kept one (start/start.ts); without either, the episodes come with the provider's titles only, and the anime from
 * AniList.
 */

/** How long the provider's episode list of an anime is kept: new episodes show up within this time */
export const EPISODES_KEEP_MS = 60 * 60_000
/** How long the list is kept while the provider has fewer episodes than AniList says are out (it uploads them late) */
const EPISODES_BEHIND_KEEP_MS = 10 * 60_000
/** How long an episode's sources are kept: the addresses of providers stop working after a while */
export const SOURCES_KEEP_MS = 10 * 60_000
/** The same when an extension's partial answer never got its rest: the next request asks for it again */
const SHORTENED_KEEP_MS = 60_000
/** How long a request that takes a partial answer waits on for the quality the user chose before */
export const PREFERRED_WAIT_MS = 1_500
/** The same for the language or server, counted from the moment the extension was asked for the episode */
export const PREFERRED_LANGUAGE_WAIT_MS = 8_000
/** How long the entry found for an anime is taken again without a search */
const ENTRY_KEEP_MS = 24 * 60 * 60_000
/** Online streaming counts as used lately for this long (warmLastProvider) */
const USED_LATELY_MS = 14 * 24 * 60 * 60_000

export type StreamEnvironment = {
    manage: ManageEnvironment
    core: Pick<CoreEnvironment, "fetch" | "secret" | "now" | "pause" | "mark" | "database">
}

/** An episode as the provider gave it; handed back to it unchanged for findEpisodeServer */
type ProviderEpisode = Json & { id: string, number: number, url: string, title?: string }

// ---- the request's fields ----

function textOf(body: Json, name: string): string {
    const value = body[name]
    if (typeof value !== "string" || value === "") throw new CoreError(`${name} is required`, 400)
    return value
}

/** An AniList number (positive) or a title of TVmaze (negative, tvmaze/tvmaze.ts) */
function mediaIdOf(body: Json): number {
    const value = body.mediaId
    if (typeof value !== "number" || !Number.isInteger(value) || (value <= 0 && !isTvmazeId(value))) throw new CoreError("mediaId is required", 400)
    return value
}

// ---- what the core keeps ----

/** `until`: endless while the work runs (`started`), then the answer's time plus its lifetime */
type Kept = { value: Promise<unknown>, until: number, mediaId: number, started: number, settled: boolean, ahead?: boolean }

const kept = new Map<string, Kept>()

/** The answers that are missing the rest of a partial one (SHORTENED_KEEP_MS), by their key */
const shortened = new Map<string, { answer: object, run: SourceRun }>()

function drop(key: string): void {
    kept.delete(key)
    shortened.delete(key)
}

/** Forgets what the core kept of one anime, or of all (the tests, "empty cache" without an anime); done once the promise is */
export function forgetStreamCache(mediaId?: number): Promise<void> {
    forgetKeptAnswers(mediaId)
    return forgetStoredEpisodes(mediaId)
}

/** Only what lies in memory: like an app restart, the stored episode lists stay */
export function forgetKeptAnswers(mediaId?: number): void {
    for (const [key, entry] of kept) if (mediaId === undefined || entry.mediaId === mediaId) drop(key)
}

/** How many answers the core keeps now (tests) */
export function keptStreamAnswers(): number {
    return kept.size
}

/** How many answers without their rest are known now (tests) */
export function shortenedStreamAnswers(): number {
    return shortened.size
}

/** Forgets one kept answer (`refresh` of the stream addons, stremio/provider.ts) */
export function dropKeptAnswer(key: string): void {
    drop(key)
}

/**
 * How long a request joins the same work still running: the screens give up after 15 s (provider trial) or 30 s
 * (episode list), and their retry must start anew instead of waiting on work that may hang
 */
export const PENDING_JOIN_MS = 15_000
/** The longest the extension's work for one answer may take; after it the answer fails and is not kept */
export const WORK_LIMIT_MS = 60_000

/** The work, or a CoreError (504) once `ms` passed without its answer */
function withinLimit<T>(work: Promise<T>, ms: number, what: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const limit = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new CoreError(`${what}: no answer within ${Math.round(ms / 1000)} s`, 504)), ms)
    })
    return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}

/**
 * The kept answer under `key`, else `work`'s. `lifetime` counts from the answer, and may depend on it. A failure and an
 * empty list are not kept; work still running is joined only while it is younger than PENDING_JOIN_MS, or `joinable`.
 */
export function keptFor<T>(environment: StreamEnvironment, key: string, mediaId: number, lifetime: number | ((result: T) => number), work: () => Promise<T>, joinable = false): Promise<T> {
    const now = environment.core.now()
    const known = kept.get(key)
    // another request asking the same: waiting for it is a wait for the watch of the app's thread (§4l)
    const join = environment.manage.place.join
    if (known && known.until > now && (known.settled || joinable || now - known.started < PENDING_JOIN_MS)) {
        return (join ? join(known.value) : known.value) as Promise<T>
    }
    const value = withinLimit(work(), WORK_LIMIT_MS, key)
    const entry: Kept = { value, until: Number.POSITIVE_INFINITY, mediaId, started: now, settled: false }
    // what ran out goes with the next one (running work has no end yet and stays)
    for (const [old, other] of kept) if (other.until <= now) drop(old)
    kept.set(key, entry)
    // a failure and an empty list are not kept: a provider that answered nothing once is asked again next time
    const forget = () => {
        if (kept.get(key) === entry) drop(key)
    }
    value.then(result => {
        if (Array.isArray(result) && result.length === 0) return forget()
        entry.settled = true
        entry.until = environment.core.now() + (typeof lifetime === "function" ? lifetime(result) : lifetime)
    }, forget)
    return value
}

// ---- the provider ----

/**
 * A fetch of the extension met a Cloudflare check that wants a person (`CloudflareCheckError`, `needsUser`, §4k). The
 * app never solves it, so the screen gets one plain sentence instead of the extension's own text. Matched by the
 * sandbox fetch's message, because the extension may pass the error on wrapped in its own.
 */
export const NEEDS_USER_TEXT = "the site asks for a human check (Cloudflare) that the app cannot pass by itself. Try again later or choose another provider."
const NEEDS_USER_SIGN = /CloudflareCheckError|Cloudflare's check needs the user/

/** What went wrong in the extension, said as the core's error (the kinds of 3a) */
export function failureOf(id: string, method: string, error: unknown): CoreError {
    if (error instanceof CoreError) return error
    const message = errorText(error)
    if (NEEDS_USER_SIGN.test(message) || (error instanceof Error && error.name === "CloudflareCheckError")) {
        return new CoreError(`${id}: ${NEEDS_USER_TEXT}`, 503)
    }
    if (error instanceof SandboxError) {
        switch (error.kind) {
            case "time": return new CoreError(`${id}: ${method} took too long`)
            case "memory": return new CoreError(`${id}: ${method} ran out of memory`)
            case "stack": return new CoreError(`${id}: ${method} went too deep`)
            case "closed": return new CoreError(`${id}: the extension was closed during ${method}`)
            default: return new CoreError(`${id}: ${method} failed: ${error.message.replace(/^Error: /, "")}`)
        }
    }
    return new CoreError(`${id}: ${method} failed: ${errorText(error)}`)
}

type Provider = {
    id: string
    /** The extension's version and settings: an episode list made with others does not count. None = its lists are not stored */
    stamp?: string
    /** Opens its sandbox, so that the first call finds it running */
    warm?: () => Promise<void>
    call: <T>(method: string, ...args: unknown[]) => Promise<T>
    /**
     * Several calls of one method at once; an extension's sandbox runs those of `call` one after the other. While the
     * `errand` is `behind`, other calls do not wait for these.
     */
    callEach?: (method: string, lists: unknown[][], errand?: Errand) => Promise<unknown>[]
}

/** A short sign of a text (FNV-1a, twice): the settings may hold a password and are not written down */
function textHash(value: string): string {
    let one = 0x811c9dc5
    let two = 0x9747b28c
    for (let index = 0; index < value.length; index++) {
        const code = value.charCodeAt(index)
        one = Math.imul(one ^ code, 0x01000193)
        two = Math.imul(two ^ code, 0x5bd1e995) ^ (two >>> 13)
    }
    return `${(one >>> 0).toString(36)}-${(two >>> 0).toString(36)}`
}

async function providerOf(environment: StreamEnvironment, id: string): Promise<Provider> {
    // a source of the extension host first (none in a build without it); its own mapping onto the contract is the host's
    const hosted = (await hostOnlinestreamProviders()).find(item => item.id === id)
    if (hosted) return hosted.connect(environment)
    const { extensions } = await readInstalled(environment.manage.place)
    const manifest = extensions.find(extension => extension.id === id && extension.type === "onlinestream-provider")
    if (!manifest) throw new CoreError(`online stream provider not found: ${id}`, 404)
    const saved = await savedUserConfig(environment.manage, id)
    // measuring point (3g): the time from the database's answer until here is the way back through the query builder
    environment.core.mark?.("provider config")
    const preferences = preferencesOf(manifest, saved, environment.manage.place)
    return {
        id,
        stamp: textHash(JSON.stringify([manifest.version, manifest.payload.length, preferences])),
        warm: () => loaderOf(environment.manage).use(manifest, preferences, async () => undefined),
        call: async <T>(method: string, ...args: unknown[]) => {
            await environment.core.pause(`streams: ${id} ${method}`)
            environment.core.mark?.(`${id} ${method}: sandbox`)
            try {
                return await loaderOf(environment.manage).call<T>(manifest, preferences, method, ...args)
            }
            catch (error) {
                throw failureOf(id, method, error)
            }
        },
        callEach: (method, lists, errand) => {
            const { join } = environment.manage.place
            const waiting: { resolve: (value: unknown) => void, reject: (error: unknown) => void }[] = []
            const answers = lists.map(() => new Promise<unknown>((resolve, reject) => waiting.push({ resolve, reject })))
            const work = async () => {
                await environment.core.pause(`streams: ${id} ${method}`)
                environment.core.mark?.(`${id} ${method}: sandbox`)
                await loaderOf(environment.manage).callEach(manifest, preferences, method, lists, (index, result) => {
                    if (result.status === "fulfilled") waiting[index]?.resolve(result.value)
                    else waiting[index]?.reject(failureOf(id, method, result.reason))
                }, errand)
            }
            // the time limit or a broken engine ends all that are still open
            work().catch(error => waiting.forEach(({ reject }) => reject(failureOf(id, method, error))))
            return join ? answers.map(answer => join(answer)) : answers
        },
    }
}

/** The provider with its calls made in the background as long as `behind` says so */
function behindWhile(provider: Provider, behind: () => boolean): Provider {
    const { callEach } = provider
    if (!callEach) return provider
    return {
        ...provider,
        call: <T>(method: string, ...args: unknown[]) => (behind()
            ? callEach(method, [args], { behind: true, waited: () => !behind() })[0] as Promise<T>
            : provider.call<T>(method, ...args)),
    }
}

// ---- the anime ----

/** `out`: how many main episodes are out by AniList (library/library.ts episodesOut) */
type Anime = { media: Json, episodes: Json[], out: number }

/** After this long without AniList's answer the kept anime is taken, also an older one */
const KEPT_ANIME_AFTER_MS = 500

/**
 * AniList's anime, or the kept one when AniList takes long (after a 429 up to a minute). An older copy still counts an
 * episode aired since as out. Only with nothing kept AniList is waited for.
 */
async function keptWhenSlow(environment: StreamEnvironment, mediaId: number, patient: Promise<Anime>, metadata: Promise<unknown>): Promise<Anime> {
    let timer: ReturnType<typeof setTimeout> | undefined
    let answered = false
    // the metadata first: with it still on its way, AniList is not what is slow
    const late = metadata.catch(() => null).then(() => new Promise<void>(resolve => {
        if (answered) resolve()
        else timer = setTimeout(resolve, KEPT_ANIME_AFTER_MS)
    })).then(async (): Promise<Anime> => {
        if (answered) return patient
        const { media, out, episode } = await homeTitle(environment.core, mediaId)
        const episodes: Json[] = []
        for (let number = 1; number <= out; number++) {
            if (number % 250 === 0) await environment.core.pause("library episodes")
            episodes.push(episode(number))
        }
        return { media, episodes, out }
    }).catch(() => patient)
    try {
        return await Promise.race([patient, late])
    }
    finally {
        answered = true
        clearTimeout(timer)
    }
}

/** The anime and its episodes' metadata, the core's own (library/library.ts) */
function animeOf(environment: StreamEnvironment, mediaId: number): Promise<Anime> {
    const metadata = animeMetadata(environment.core, mediaId)
    return keptWhenSlow(environment, mediaId, animeWithEpisodes(environment.core, mediaId, () => metadata), metadata)
}

/**
 * The anime for the provider's search: without its episodes' metadata, unless only that tells how many are out. The
 * count is the same as animeOf's, so both share one episode list.
 */
async function animeForSource(environment: StreamEnvironment, mediaId: number): Promise<Anime> {
    const none = Promise.resolve(null)
    const anime = await keptWhenSlow(environment, mediaId, animeWithEpisodes(environment.core, mediaId, () => none), none)
    const next = isRecord(anime.media.nextAiringEpisode) ? Number(anime.media.nextAiringEpisode.episode) : 0
    const { status } = anime.media
    const certain = status === "NOT_YET_RELEASED" || (next > 0 && anime.out === next - 1) || (status !== "RELEASING" && anime.out > 0)
    return certain ? anime : animeOf(environment, mediaId)
}

/** The anime as the contract's `Media` declares it */
export function streamMediaOf(media: Json): StreamMedia {
    const title = isRecord(media.title) ? media.title : {}
    const start = isRecord(media.startDate) ? media.startDate : {}
    const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined)
    const year = number(start.year)
    return withoutUndefined({
        id: number(media.id) ?? 0,
        idMal: number(media.idMal),
        status: text(media.status) || undefined,
        format: text(media.format) || undefined,
        englishTitle: text(title.english) || undefined,
        romajiTitle: text(title.romaji) || undefined,
        episodeCount: number(media.episodes),
        synonyms: Array.isArray(media.synonyms) ? media.synonyms.filter((value): value is string => typeof value === "string") : [],
        isAdult: media.isAdult === true,
        startDate: year === undefined ? undefined : withoutUndefined({ year, month: number(start.month), day: number(start.day) }),
    }) as StreamMedia
}

// ---- the steps ----

function foundOf(value: unknown): Found | null {
    if (!isRecord(value)) return null
    const subOrDub = value.subOrDub === "dub" || value.subOrDub === "both" ? value.subOrDub : "sub"
    return { id: String(value.id ?? ""), title: text(value.title), url: text(value.url), subOrDub }
}

async function search(provider: Provider, media: StreamMedia, query: string, dub: boolean): Promise<Found[]> {
    const options = withoutUndefined({ media, query, dub, year: media.startDate?.year })
    const results = await provider.call<unknown>("search", options)
    return (Array.isArray(results) ? results : []).map(foundOf).filter((found): found is Found => found !== null && found.id !== "")
}

/** The provider's entry for the anime by its best search result (choose.ts) */
async function searchedEntry(provider: Provider, media: StreamMedia, dub: boolean): Promise<string> {
    const queries = [...new Set([media.romajiTitle, media.englishTitle].filter((title): title is string => !!title))]
    for (const query of queries) {
        const chosen = chooseEntry(media, await search(provider, media, query, dub), dub)
        if (chosen) return chosen.id
    }
    throw new CoreError(`${provider.id}: no matching entry found, choose one by hand`, 404)
}

function episodesOf(value: unknown): ProviderEpisode[] {
    const seen = new Set<number>()
    const episodes: ProviderEpisode[] = []
    for (const item of Array.isArray(value) ? value : []) {
        if (!isRecord(item) || typeof item.number !== "number" || !Number.isFinite(item.number) || seen.has(item.number)) continue
        seen.add(item.number)
        episodes.push({ ...item, id: String(item.id ?? ""), number: item.number, url: text(item.url) })
    }
    return episodes.sort((a, b) => a.number - b.number)
}

/** Where a list came from, for the store: by the list itself, which every request gets from memory */
type Origin = Omit<StoredEpisodes, "stamp" | "episodes"> & { mark: number, written?: "episodes" | "list" }
const origins = new WeakMap<ProviderEpisode[], Origin>()

/** The list stored for this provider, anime and sub/dub, unless the extension, its settings or the mapping changed since */
async function storedOf(environment: StreamEnvironment, provider: Provider, mediaId: number, dub: boolean): Promise<(StoredEpisodes & { writtenAt: number }) | null> {
    if (!provider.stamp) return null
    const [stored, mapping] = await Promise.all([
        readStoredEpisodes(environment.manage.database, { provider: provider.id, mediaId, dub }).catch(() => null),
        mappingOf(environment.manage, provider.id, mediaId),
    ])
    return stored?.stamp === provider.stamp && stored.mapping === mapping ? stored : null
}

/** Stores the list once, and once more with the page's answer. Nobody waits for it */
function storeEpisodes(environment: StreamEnvironment, provider: Provider, mediaId: number, dub: boolean, episodes: ProviderEpisode[], list?: StoredEpisodes["list"]): void {
    const origin = origins.get(episodes)
    if (!origin || !provider.stamp || !episodes.length || origin.written === "list" || (!list && origin.written)) return
    origin.written = list ? "list" : "episodes"
    const { mapping, entry, entryAt, mark } = origin
    void writeStoredEpisodes(environment.manage.database, { provider: provider.id, mediaId, dub },
        { stamp: provider.stamp, mapping, entry, entryAt, episodes, list: list ?? origin.list }, environment.core.now(), mark)
}

/** How old a stored list may be for an episode to be taken from it unasked; the page shows an older one too, and refreshes it */
const STORED_EPISODE_MS = 7 * 24 * 60 * 60_000

const listKey = (provider: Provider, mediaId: number, dub: boolean) => `${provider.id}|${mediaId}|${dub}|episodes|`

/** The episode as a list in memory has it, whatever count of episodes out it was made for: for that no anime is needed */
async function episodeInMemory(environment: StreamEnvironment, provider: Provider, mediaId: number, dub: boolean, number: number): Promise<ProviderEpisode | undefined> {
    const start = listKey(provider, mediaId, dub)
    const lists = [...kept].filter(([key, entry]) => key.startsWith(start) && key.endsWith(`|${provider.stamp ?? ""}`)
        && entry.settled && entry.until > environment.core.now())
    for (const [, entry] of lists.reverse()) {
        const episode = (await entry.value as ProviderEpisode[]).find(item => item.number === number)
        if (episode) return episode
    }
    return undefined
}

/**
 * The provider's episodes of the anime, kept for EPISODES_KEEP_MS; for EPISODES_BEHIND_KEEP_MS while the provider has
 * fewer than AniList says are out. Kept under AniList's count of the episodes out: an episode out since asks anew. The
 * entry is the user's mapping, else the one found within ENTRY_KEEP_MS, else searched.
 */
function providerEpisodes(environment: StreamEnvironment, provider: Provider, mediaId: number, dub: boolean, anime: Anime): Promise<ProviderEpisode[]> {
    const lifetime = (episodes: ProviderEpisode[]) => ((episodes.at(-1)?.number ?? 0) < anime.out ? EPISODES_BEHIND_KEEP_MS : EPISODES_KEEP_MS)
    return keptFor(environment, `${listKey(provider, mediaId, dub)}${anime.out}|${provider.stamp ?? ""}`, mediaId, lifetime, async () => {
        const mark = storeMark()
        const now = environment.core.now()
        const listOf = async (entry: string) => episodesOf(await provider.call<unknown>("findEpisodes", entry))
        const [stored, mapping] = await Promise.all([storedOf(environment, provider, mediaId, dub), mappingOf(environment.manage, provider.id, mediaId)])
        const before = !mapping && stored && now - stored.entryAt < ENTRY_KEEP_MS ? stored : null
        let entry = mapping ?? before?.entry
        let episodes = before ? await listOf(before.entry).catch(() => []) : []
        if (!episodes.length) {
            entry = mapping ?? await searchedEntry(provider, streamMediaOf(anime.media), dub)
            episodes = await listOf(entry)
        }
        const found = !!before && entry === before.entry
        const sameNumbers = stored?.episodes.length === episodes.length && episodes.every((episode, index) => stored.episodes[index]?.number === episode.number)
        origins.set(episodes, { mapping, entry: entry!, entryAt: found ? before.entryAt : now, mark, list: sameNumbers ? stored.list : undefined })
        return episodes
    })
}

/** An episode of the list: the provider's number, the anime's metadata for it when there is any */
export function listedEpisode(episode: ProviderEpisode, metadata: Json | undefined, media: Json): Json {
    const details = isRecord(metadata?.episodeMetadata) ? metadata.episodeMetadata : {}
    const cover = isRecord(media.coverImage) ? text(media.coverImage.large) : ""
    return withoutUndefined({
        number: episode.number,
        title: text(metadata?.episodeTitle) || text(episode.title) || `Episode ${episode.number}`,
        image: text(details.image) || cover || undefined,
        description: text(details.summary) || text(details.overview) || undefined,
        isFiller: details.isFiller === true ? true : undefined,
        metadata,
    })
}

// ---- the answers ----

/**
 * POST /api/v1/onlinestream/episode-list. With `acceptsStale` the list stored before the app's restart comes at once
 * (`stale` in the answer), if it has `episodeNumber`; the same request without it then brings the provider's list of
 * now, as an errand with `background`. `warm` alone asks for no list, it opens the last provider's sandbox.
 */
export async function episodeList(environment: StreamEnvironment, body: unknown) {
    if (recordOf(body).warm === true) {
        await warmLastProvider(environment)
        return { episodes: [] }
    }
    if (isStremioProvider(recordOf(body).provider)) return stremioEpisodeList(environment, body)
    const request = recordOf(body)
    const mediaId = mediaIdOf(request)
    const provider = await providerOf(environment, textOf(request, "provider"))
    const dub = request.dubbed === true
    openAhead(provider)
    if (request.acceptsStale === true) {
        const stored = await storedOf(environment, provider, mediaId, dub)
        if (stored?.list && servesStale(stored, request.episodeNumber)) return { ...stored.list, stale: true }
    }
    const anime = await animeOf(environment, mediaId)
    const lister = behindWhile(provider, () => request.background === true)
    const episodes = await providerEpisodes(environment, lister, mediaId, dub, anime)
    const { media, episodes: metadata } = anime
    const byNumber = new Map<number, Json>()
    for (const episode of metadata) {
        if (episode.type === "main" && typeof episode.progressNumber === "number" && !byNumber.has(episode.progressNumber)) byNumber.set(episode.progressNumber, episode)
    }
    const listed = episodes.map(episode => listedEpisode(episode, byNumber.get(episode.number), media))
    // without the metadata, which says the same at length: the refresh brings it
    storeEpisodes(environment, provider, mediaId, dub, episodes, { episodes: listed.map(({ metadata: _, ...episode }) => episode), media })
    return { episodes: listed, media }
}

/** A stored list without the episode the page is after would make it choose another; a film's one episode has any number */
function servesStale({ episodes, list }: StoredEpisodes, wanted: unknown): boolean {
    if (typeof wanted !== "number") return true
    return episodes.some(episode => episode.number === wanted) || (episodes.length === 1 && list?.media.episodes === 1)
}

function sourcesOf(answer: Json, server: string) {
    const name = text(answer.server) || server
    const headers = isRecord(answer.headers) ? Object.fromEntries(Object.entries(answer.headers).map(([key, value]) => [key, String(value)])) : {}
    return (Array.isArray(answer.videoSources) ? answer.videoSources : []).filter(isRecord).filter(source => text(source.url) !== "").map(source => withoutUndefined({
        server: name,
        headers,
        url: text(source.url),
        label: text(source.label) || undefined,
        quality: text(source.quality),
        type: text(source.type) || "unknown",
        subtitles: (Array.isArray(source.subtitles) ? source.subtitles : []).filter(isRecord).map(subtitle => ({
            url: text(subtitle.url),
            language: text(subtitle.language),
            isDefault: subtitle.isDefault === true,
        })),
        audioTracks: audioTracksOf(source.audioTracks),
        mpvOptions: mpvOptionsOf(source.mpvOptions),
        audioLanguages: audioLanguagesOf(source.audioLanguages),
    }))
}

/** Beyond the contract (a source of the extension host): separate audio files of the video; undefined when none */
function audioTracksOf(value: unknown): { url: string; language: string }[] | undefined {
    const tracks = (Array.isArray(value) ? value : []).filter(isRecord).filter(track => text(track.url) !== "")
        .map(track => ({ url: text(track.url), language: text(track.language) }))
    return tracks.length ? tracks : undefined
}

/** Beyond the contract: the languages to hear in this source ("de", "ja"), each once; undefined when it names none */
function audioLanguagesOf(value: unknown): string[] | undefined {
    const codes = (Array.isArray(value) ? value : []).filter((code): code is string => typeof code === "string")
        .map(code => code.trim()).filter(code => code !== "" && code.length <= 35)
    const languages = [...new Set(codes)].slice(0, 40)
    return languages.length ? languages : undefined
}

/** Beyond the contract: the source's mpv options as name/value pairs (the player sets only those of its own list) */
function mpvOptionsOf(value: unknown): [string, string][] | undefined {
    const pairs = (Array.isArray(value) ? value : [])
        .filter((pair): pair is [string, string] => Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "string")
        .map(([name, value]): [string, string] => [name, value])
    return pairs.length ? pairs : undefined
}

type VideoSource = ReturnType<typeof sourcesOf>[number]

/** What the servers gave so far for one episode, by the settings' order, while the rest is still being asked */
type SourceRun = {
    /** the servers of the provider's settings, once known */
    servers: string[]
    parts: VideoSource[][][]
    /** the servers that have answered in full or failed */
    done: boolean[]
    /** when the extension was asked for the episode */
    askedAt: number
    /** the language and server the extension was asked to look for first */
    prefer: ExtensionWish | undefined
    /** false once every server has answered in full: the whole answer is there in a moment */
    open: boolean
    /** an extension gave a part and then failed on the rest */
    shortened: boolean
    watchers: Set<() => void>
    /** asked for ahead, and the user has not wanted this episode since */
    ahead: boolean
}

/** The episode the user asked for last: one asked for ahead before that changed is no longer the next */
let wished = ""

const runs = new Map<string, SourceRun>()
/** One server's answer, or a list of them for one name (a provider with no server names of its own), each with sources */
function partsOf(value: unknown, server: string): VideoSource[][] {
    return (Array.isArray(value) ? value : [value])
        .filter((answer): answer is Json => isRecord(answer) && answer.status !== "unavailable")
        .map(answer => sourcesOf(answer, server))
        .filter(sources => sources.length > 0)
}

/** The extension has more to come: `partial` on its answer, or on the first of a list */
function isPartial(value: unknown): boolean {
    const answer: unknown = Array.isArray(value) ? value[0] : value
    return isRecord(answer) && answer.partial === true
}

/** The full answer with every source of the partial one still in it: one of them may be playing */
function withPlayed(full: VideoSource[][], partial: VideoSource[][]): VideoSource[][] {
    const slot = (source: VideoSource) => JSON.stringify([source.server, source.quality, source.label, source.type, source.audioLanguages])
    const merged = full.map(sources => [...sources])
    for (const source of partial.flat()) {
        if (merged.some(sources => sources.some(other => other.url === source.url))) continue
        // the same stream under a new address: the one handed out first stays
        const place = merged.find(sources => sources.some(other => slot(other) === slot(source)))
        if (place) {
            place[place.findIndex(other => slot(other) === slot(source))] = source
            continue
        }
        const own = merged.find(sources => sources[0]!.server === source.server)
        if (own) own.push(source)
        else merged.push([source])
    }
    return merged
}

function answerOf(number: number, run: SourceRun) {
    const parts = run.parts.flat()
    return { number, videoSources: parts.flat(), servers: parts.map(sources => ({ server: sources[0]!.server, status: "available" })) }
}

type SourceAnswer = ReturnType<typeof answerOf> & { partial?: true }

/** What the user chose before; `audio` = the spellings of one language */
type Preferred = { server?: string, quality?: string, audio: string[] }

function preferredOf(value: unknown): Preferred {
    const wish = recordOf(value)
    return {
        server: text(wish.server) || undefined,
        quality: text(wish.quality) || undefined,
        audio: (Array.isArray(wish.audio) ? wish.audio : []).filter((code): code is string => typeof code === "string").map(languageOf),
    }
}

/** `prefer` of an episode for findEpisodeServer: what the extension should look for first */
type ExtensionWish = { server?: string, audio?: string[], quality?: string }

function extensionWish({ server, audio }: Preferred): ExtensionWish | undefined {
    // the first spelling may be the name of the language as the player shows it
    const codes = [...new Set(audio)].filter(code => /^[a-z]{2,3}$/.test(code))
    return server || codes.length ? withoutUndefined({ server, audio: codes.length ? codes : undefined }) as ExtensionWish : undefined
}

const languageOf = (code: string) => code.toLowerCase().split(/[-_]/)[0]!
const qualityOf = (quality: string) => /\d{3,4}(?=p)/i.exec(quality)?.[0] ?? quality.trim().toLowerCase()

/** Where no source names its language, there is none to wait for */
const isHeard = (source: VideoSource, audio: string[]) => !!source.audioLanguages?.some(code => audio.includes(languageOf(code)))
const namesLanguages = (sources: VideoSource[]) => sources.some(source => source.audioLanguages)

/**
 * What of the user's wishes this run can still bring: a server chosen at another provider is none to wait for, nor one
 * that has answered without sources; one that gives names of its own may still bring it, but not once the language is
 * there (such names may be languages: "German" kept for all anime, English heard in this one)
 */
function possible(sources: VideoSource[], run: SourceRun, preferred: Preferred): Preferred {
    const { server, audio } = preferred
    if (!server || sources.some(source => source.server === server)) return preferred
    const index = run.servers.indexOf(server)
    const open = index >= 0 ? !run.done[index] : sources.some(source => !run.servers.includes(source.server)) && !sources.some(source => isHeard(source, audio))
    return open ? preferred : { ...preferred, server: undefined }
}

/** One of the sources so far is what the user chose before */
function hasPreferred(sources: VideoSource[], { server, quality, audio }: Preferred): boolean {
    const named = namesLanguages(sources)
    return sources.some(source => (!server || source.server === server)
        && (!quality || qualityOf(source.quality) === qualityOf(quality) || source.quality.toLowerCase() === "auto")
        && (!audio.length || !named || isHeard(source, audio)))
}

/** The server has a source of the wanted height, or one that does not say how high it is */
function hasHeight(sources: VideoSource[], { server, quality }: Preferred): boolean {
    const wanted = heightOf(quality ?? "")
    const heights = sources.filter(source => !server || source.server === server).map(source => heightOf(source.quality))
    return heights.length > 0 && (wanted === 0 || heights.some(height => height === 0 || Math.abs(height - wanted) <= wanted * 0.05))
}

/** The language is there; the server decides where there is none to go by, as when the app picks the stream */
function hasLanguage(sources: VideoSource[], { server, audio }: Preferred): boolean {
    if (audio.length && namesLanguages(sources)) return sources.some(source => isHeard(source, audio))
    return !server || sources.some(source => source.server === server)
}

/** The whole answer, or a `partial` one as soon as there is something to play while other servers are still asked */
function firstAnswer(number: number, run: SourceRun, full: Promise<SourceAnswer>, preferred: Preferred, now: () => number): Promise<SourceAnswer> {
    let short: ReturnType<typeof setTimeout> | undefined
    let long: ReturnType<typeof setTimeout> | undefined
    let late = false
    let watch = () => {}
    return new Promise<SourceAnswer>((resolve, reject) => {
        full.then(resolve, reject)
        const give = () => {
            if (run.open && run.parts.flat(2).length) resolve({ ...answerOf(number, run), partial: true })
        }
        watch = () => {
            if (run.servers.length) {
                long ??= setTimeout(() => {
                    late = true
                    give()
                }, Math.max(0, run.askedAt + PREFERRED_LANGUAGE_WAIT_MS - now()))
            }
            const sources = run.parts.flat(2)
            if (!sources.length) return
            const wish = possible(sources, run, preferred)
            if (late || hasPreferred(sources, wish)) give()
            else if (hasLanguage(sources, wish)) short ??= setTimeout(give, PREFERRED_WAIT_MS)
        }
        run.watchers.add(watch)
        watch()
    }).finally(() => {
        run.watchers.delete(watch)
        clearTimeout(short)
        clearTimeout(long)
    })
}

function tell(run: SourceRun): void {
    for (const watch of [...run.watchers]) watch()
}

/**
 * One server's sources into the run. An extension that knows `acceptsPartial` may answer with its first source and
 * `partial`; it is then asked once more (`complete`) for all of them, and its first ones stay should that fail.
 */
async function askServer(run: SourceRun, index: number, server: string, asked: Promise<unknown>, askRest: () => Promise<unknown>): Promise<void> {
    const take = (parts: VideoSource[][]) => {
        run.parts[index] = parts
        tell(run)
    }
    const first = await asked
    const partial = partsOf(first, server)
    take(partial)
    if (!isPartial(first)) return
    try {
        const full = partsOf(await askRest(), server)
        if (full.length) return take(withPlayed(full, partial))
    }
    catch (error) {
        if (!partial.length) throw error
    }
    run.shortened = true
}

/**
 * POST /api/v1/onlinestream/episode-source. All of the provider's servers are asked at once; the sources of every server
 * that has some come back in the order its settings name them, and only those servers are listed (a server without
 * sources or with an error is left out, as the server does). Kept for SOURCES_KEEP_MS; `refresh` asks anew.
 *
 * With `acceptsPartial` the first server with sources is enough (`partial` in the answer; `prefer`: what is worth a wait,
 * PREFERRED_LANGUAGE_WAIT_MS and PREFERRED_WAIT_MS, and what the extension is told to look for first); a partial answer
 * made for another wish is not handed out for this one. The same request without it then waits for the rest of the same work. `ahead`: the app asks
 * before the user does; the first real request joins that work however old it is, one for another episode drops it when
 * no server was asked yet.
 *
 * The episode comes from the stored list when there is one, without waiting for the anime; if nothing plays with it, once
 * more from the provider's list of now.
 *
 * `saves`: for a download. The extension hears it with the wanted server and quality (`prefer`), so that it need not look for anything
 * else; its answer may name several sources of that server, the later ones for when the first refuses.
 *
 * What the user does not wait for (`ahead`, the rest of a partial answer, the servers left once one has sources) is an
 * errand: another episode's request does not stand behind it in the extension's sandbox.
 */
export async function episodeSource(environment: StreamEnvironment, body: unknown) {
    if (isStremioProvider(recordOf(body).provider)) return stremioEpisodeSource(environment, body)
    const request = recordOf(body)
    const mediaId = mediaIdOf(request)
    const number = request.episodeNumber
    if (typeof number !== "number" || !Number.isFinite(number)) throw new CoreError("episodeNumber is required", 400)
    const provider = await providerOf(environment, textOf(request, "provider"))
    const dub = request.dubbed === true
    const saves = request.saves === true
    const played = `${provider.id}|${mediaId}|${dub}|source|${number}`
    const there = kept.get(played)
    const preferred = preferredOf(request.prefer)
    // a download takes what was found for it in another height (its size was shown from there), then what the player has found,
    // if the wanted height is there; else it asks for its own server alone and leaves the player's work alone
    if (saves && request.refresh !== true) {
        const shown = [...kept].filter(([name]) => name.startsWith(`${played}|saves|${preferred.server ?? ""}|`)).map(([, entry]) => entry)
        for (const entry of [...shown, there]) {
            if (!entry?.settled || entry.until <= environment.core.now()) continue
            const found = await entry.value as SourceAnswer
            if (hasHeight(found.videoSources, preferred)) return found
        }
    }
    const key = saves ? `${played}|saves|${preferred.server ?? ""}|${heightOf(preferred.quality ?? "")}` : played
    if (request.refresh === true) kept.delete(key)
    const ahead = request.ahead === true
    const before = kept.get(key)
    if (!ahead && !saves) {
        wished = `${mediaId}|${number}`
        const running = runs.get(key)
        if (running) running.ahead = false
    }
    if (before?.ahead && !ahead) {
        before.ahead = false
        before.started = environment.core.now()
    }
    const prefer = saves ? withoutUndefined({ server: preferred.server, quality: preferred.quality }) as ExtensionWish : extensionWish(preferred)
    if (request.acceptsPartial === true && prefer) {
        const other = runs.get(key) ?? shortened.get(key)?.run
        if (other && JSON.stringify(other.prefer) !== JSON.stringify(prefer)) {
            const sources = other.parts.flat(2)
            // not asked yet: the extension hears the new wish
            if (other.open && !other.servers.length) other.prefer = prefer
            else if (!sources.length || !hasPreferred(sources, { ...possible(sources, other, preferred), quality: undefined })) kept.delete(key)
        }
    }
    // work that already has something to play does not hang
    const joinable = ahead || !!runs.get(key)?.parts.flat(2).length
    const lifetime = (answer: SourceAnswer) => (shortened.get(key)?.answer === answer ? SHORTENED_KEEP_MS : SOURCES_KEEP_MS)
    const full = keptFor<SourceAnswer>(environment, key, mediaId, lifetime, async () => {
        const run: SourceRun = { servers: [], parts: [], done: [], askedAt: 0, prefer, open: true, shortened: false, watchers: new Set(), ahead }
        runs.set(key, run)
        shortened.delete(key)
        if (!ahead) openAhead(provider)
        const wish = wished
        const wanted = () => {
            if (!run.ahead || wished === wish) return true
            // gone at once: a request for this episode from now on starts anew
            if (runs.get(key) === run) kept.delete(key)
            return false
        }
        // the list may serve the user's other episode too: from then on its steps are the user's
        const lister = behindWhile(provider, () => run.ahead && wished === wish)
        const listed = async (): Promise<Json> => {
            const episodes = await providerEpisodes(environment, lister, mediaId, dub, await animeForSource(environment, mediaId))
            storeEpisodes(environment, provider, mediaId, dub, episodes)
            const episode = episodes.find(item => item.number === number)
            if (!episode) throw new CoreError(`${provider.id}: episode ${number} not found`, 404)
            return episode
        }
        const ask = async (listedAs: Json, servers: string[]): Promise<SourceAnswer> => {
            if (!wanted()) throw new CoreError(`${provider.id}: episode ${number} is no longer wanted`, 409)
            const episode = withoutUndefined({ ...listedAs, ...(saves ? { saves } : { acceptsPartial: true }), prefer: run.prefer })
            run.askedAt = environment.core.now()
            run.parts = servers.map(() => [])
            run.done = servers.map(() => false)
            run.servers = servers
            tell(run)
            const lists = servers.map(server => [episode, server])
            const errand: Errand = { behind: run.ahead, wanted, waited: () => !run.ahead && !run.parts.flat(2).length }
            // with something to play, the servers still asked are nothing the user waits for
            const step = () => {
                if (errand.behind || !run.parts.flat(2).length) return
                errand.behind = true
                errand.onBehind?.()
            }
            run.watchers.add(step)
            const answers = provider.callEach && (lists.length > 1 || run.ahead) ? provider.callEach("findEpisodeServer", lists, errand)
                : lists.map(args => provider.call<unknown>("findEpisodeServer", ...args))
            const rest = behindWhile(provider, () => true)
            const asked = await Promise.allSettled(servers.map((server, index) => askServer(run, index, server, answers[index]!,
                () => rest.call("findEpisodeServer", { ...episode, complete: true }, server)).finally(() => {
                run.done[index] = true
                tell(run)
            })))
            run.watchers.delete(step)
            const answer = answerOf(number, run)
            if (run.shortened) shortened.set(key, { answer, run })
            if (answer.videoSources.length > 0) return answer
            const failed = asked.find(settled => settled.status === "rejected")
            if (failed) throw failed.reason
            throw new CoreError(`${provider.id}: no video sources found for episode ${number}`, 404)
        }
        try {
            let stored: Json | undefined
            // a list at hand comes first: the anime may have to wait for AniList
            const atHand = async (): Promise<Json> => {
                const known = await episodeInMemory(environment, provider, mediaId, dub, number)
                if (known) return known
                const last = await storedOf(environment, provider, mediaId, dub)
                // the site may have counted its episodes anew since: an old list could name another one
                if (last && environment.core.now() - last.writtenAt < STORED_EPISODE_MS) stored = last.episodes.find(item => item.number === number)
                return stored ?? listed()
            }
            const [episode, providers] = await Promise.all([atHand(), onlinestreamProviders(environment.manage, provider.id)])
            const settings = providers.find(item => item.id === provider.id)
            const servers = settings && settings.episodeServers.length > 0 ? settings.episodeServers : [""]
            try {
                // a download needs the server it was asked for, the others only when that one fails
                const own = text(preferred.server)
                if (saves && request.refresh !== true && servers.length > 1 && servers.includes(own)) {
                    const alone = await ask(episode, [own]).catch(() => null)
                    if (alone) return alone
                }
                return await ask(episode, servers)
            }
            catch (error) {
                if (!stored || !wanted()) throw error
                const now = await listed().catch(() => null)
                if (!now || JSON.stringify(now) === JSON.stringify(stored)) throw error
                return await ask(now, servers)
            }
        }
        finally {
            run.open = false
            if (runs.get(key) === run) runs.delete(key)
        }
    }, joinable)
    const entry = kept.get(key)
    if (ahead && entry && entry !== before) entry.ahead = true
    const run = runs.get(key)
    if (request.acceptsPartial !== true || !run) return full
    const first = firstAnswer(number, run, full, preferred, environment.core.now)
    const join = environment.manage.place.join
    return join ? join(first) : first
}

/** POST /api/v1/onlinestream/search: the provider's results for the user's words, unchosen */
export async function manualSearch(environment: StreamEnvironment, body: unknown): Promise<Found[]> {
    if (isStremioProvider(recordOf(body).provider)) return stremioNoMapping()
    const request = recordOf(body)
    const provider = await providerOf(environment, textOf(request, "provider"))
    const query = typeof request.query === "string" ? request.query : ""
    // the request names no anime: the provider gets the words only
    return search(provider, { id: 0, synonyms: [], isAdult: false }, query, request.dubbed === true)
}

/** POST /api/v1/onlinestream/get-mapping */
export async function getMapping(environment: StreamEnvironment, body: unknown) {
    if (isStremioProvider(recordOf(body).provider)) return stremioMapping()
    const request = recordOf(body)
    return { animeId: await mappingOf(environment.manage, textOf(request, "provider"), mediaIdOf(request)) }
}

/** POST /api/v1/onlinestream/manual-mapping */
export async function manualMapping(environment: StreamEnvironment, body: unknown): Promise<true> {
    if (isStremioProvider(recordOf(body).provider)) return stremioNoMapping()
    const request = recordOf(body)
    const mediaId = mediaIdOf(request)
    await setMapping(environment.manage, textOf(request, "provider"), mediaId, textOf(request, "animeId"))
    await forgetStreamCache(mediaId)
    return true
}

/** POST /api/v1/onlinestream/remove-mapping */
export async function deleteMapping(environment: StreamEnvironment, body: unknown): Promise<true> {
    if (isStremioProvider(recordOf(body).provider)) return stremioNoMapping()
    const request = recordOf(body)
    const mediaId = mediaIdOf(request)
    await removeMapping(environment.manage, textOf(request, "provider"), mediaId)
    await forgetStreamCache(mediaId)
    return true
}

/** DELETE /api/v1/onlinestream/cache */
export async function emptyCache(_environment: StreamEnvironment, body: unknown): Promise<true> {
    await forgetStreamCache(mediaIdOf(recordOf(body)))
    return true
}

// ---- ahead of the first request ----

/** Opens the sandbox while the anime and the stored list are still read; a failure is the first call's to report */
function openAhead(provider: Provider): void {
    provider.warm?.().catch(() => undefined)
}

/** After the app's start: the sandbox of the provider watched with last, when online streaming was used lately */
async function warmLastProvider(environment: StreamEnvironment): Promise<void> {
    const id = await lastStoredProvider(environment.manage.database, environment.core.now(), USED_LATELY_MS).catch(() => null)
    if (id) await providerOf(environment, id).then(provider => provider.warm?.()).catch(() => undefined)
}

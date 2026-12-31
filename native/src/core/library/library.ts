// geschrieben nach: Aufzeichnung api vom 13.11.2026 (ANIME_ENTRIES.GetAnimeEntry, ANIME.GetAnimeEpisodeCollection: Felder und Arten der Antworten), den App-Typen AnimeEntry/AnimeEpisode/AnimeEpisodeList (src/api/types), dem App-Code der Anime-Seite (episode-section.tsx, anime-entry-page.tsx: welche Felder sie liest) und docs/EIGENER-KERN.md §4p; kein Server-Quelltext

import { and, eq } from "drizzle-orm"
import { readThrough } from "../anilist/anilist"
import { listDataOf } from "../anilist/change-fields"
import { askAnilistPatiently, clientFor } from "../anilist/client"
import { ENTRY_MEDIA } from "../anilist/queries"
import { keepAnswer, storedAnswer, storedEntry, withoutEmpty } from "../anilist/store"
import { type CoreDatabase, inOrder } from "../database/database"
import { anilistMedia, offlineItems } from "../database/schema"
import { CoreError } from "../errors"
import { emitCoreEvent } from "../events"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { isTvmazeId, tvmazeMedia } from "../tvmaze/tvmaze"
import { animeMetadata, fanartPart, quickMetadata } from "./metadata"
import { asLocalFile, episodeOfFile, filesOf, libraryDataOf } from "./local-files"
import { ownShowOf } from "../tvmaze/own-shows"
import { isRecord, type Json, whole } from "../values"

/*
 * The library of the core (area `library`, docs/EIGENER-KERN.md §4p): an anime's page (`AnimeEntry`) and its list of
 * episodes (`AnimeEpisodeList`), built from the core's own data – the title as AniList gave it (`anilist_media`),
 * the user's list entry (`anilist_list_entries`, with changes still waiting), the episode metadata of a public service
 * (metadata.ts) and the episodes saved on the device (`offline_items`). Own rules:
 *
 * - Episodes: the main episodes 1 … n, n = the episodes that are out: all of them for a finished anime, the one before
 *   the next to air for a running one; without that, the episodes whose air date has passed; without dates, AniList's
 *   count, else the service's.
 * - An episode's title and picture come from the metadata under its number; without metadata it is "Episode n" alone.
 * - The user's own files (local-files.ts): with files the page has `libraryData`, the files, one episode per
 *   file and the next episode (the first main episode after the progress that has a file, as on the home; the
 *   first of all once everything was watched); without files it shows the anime as "not in your library". `isDownloaded`: the episode is saved on
 *   the device (offline area) and ready. Episodes with a file of their own are not "to watch" any more.
 * - To watch (`downloadInfo.episodesToDownload`): all episodes after the progress, all of them when the anime is
 *   completed or rewatched (`rewatch`). Batches (`canBatch`) for a finished anime; `batchAll` when none was watched.
 *   `hasInaccurateSchedule` when a running anime has no next episode to air.
 */

type Environment = Pick<CoreEnvironment, "fetch" | "secret" | "database" | "now" | "pause">

function mediaIdOf(request: CoreRequest): number {
    const id = Number(request.path.id)
    // negative: a title of TVmaze (tvmaze/tvmaze.ts)
    if (!Number.isInteger(id) || id === 0) throw new CoreError("invalid id", 400)
    return id
}

/** The title as the lists keep it, or null */
async function listCopy(database: CoreDatabase, id: number): Promise<Json | null> {
    const rows = await inOrder(database, () => database.select({ content: anilistMedia.content }).from(anilistMedia)
        .where(and(eq(anilistMedia.anilistId, id), eq(anilistMedia.kind, "ANIME"))))
    return isRecord(rows[0]?.content) ? rows[0].content : null
}

const titleQuestion = (id: number) => `library-media:${id}`

/** The title as the lists keep it; a title not in the lists is asked of AniList (kept under its own question) */
async function mediaOf(environment: Environment, database: CoreDatabase, id: number): Promise<Json> {
    const stored = await listCopy(database, id)
    if (stored) {
        // the lists' copy is older than its next episode: asked anew, so that the episodes out are right (offline: the copy)
        if (!nextEpisodeAired(stored, environment.now())) return stored
        return await freshListMedia(environment, database, id, stored).catch(() => stored)
    }
    if (isTvmazeId(id)) return tvmazeMedia(environment as CoreEnvironment, id)
    const question = titleQuestion(id)
    return readThrough<Json>(
        environment as CoreEnvironment,
        () => askMedia(environment, id),
        answer => keepAnswer(database, question, answer, environment.now()),
        async () => (await storedAnswer(database, question)) as Json | null,
    )
}

/** How long the home page waits for AniList's answer about one title: with a copy to show, and without one */
const QUICK_KEPT_MS = 500
const QUICK_NONE_MS = 3000
/** For this long the home page takes the copy of a title that was just asked: its own reload must not ask again */
const JUST_ASKED_MS = 5 * 60_000
/** Late answers that arrive within this time are told together */
const TELL_TOGETHER_MS = 1000

/** Tells the app that titles of the home page or an anime's page got news after they were given (account-service.ts reads both again) */
export const TITLES_REFRESHED = "library-titles-refreshed"

type Asking = { running: Map<number, Promise<Json>>, answeredAt: Map<number, number>, late: Set<number>, timer: ReturnType<typeof setTimeout> | null }
const askings = new WeakMap<CoreDatabase, Asking>()

function askingOf(database: CoreDatabase): Asking {
    let asking = askings.get(database)
    if (!asking) askings.set(database, asking = { running: new Map(), answeredAt: new Map(), late: new Set(), timer: null })
    return asking
}

/**
 * `mediaOf` for the home page, which never waits for AniList: an answer that takes long gives the copy instead (without
 * one it fails, and the title is left out). The asking goes on, keeps its answer and tells the app once it is there.
 * `patient`: without a copy it waits like `mediaOf`.
 */
async function quickMediaOf(environment: Environment, database: CoreDatabase, id: number, patient = false): Promise<Json> {
    const listed = await listCopy(database, id)
    if (listed && !nextEpisodeAired(listed, environment.now())) return listed
    const answer = listed ?? await storedAnswer(database, titleQuestion(id))
    const copy = isRecord(answer) ? answer : null
    const asking = askingOf(database)
    const answered = asking.answeredAt.get(id)
    if (copy && answered !== undefined && Math.abs(environment.now() - answered) < JUST_ASKED_MS) return copy

    let running = asking.running.get(id)
    if (!running) {
        const before = JSON.stringify(copy)
        running = mediaOf(environment, database, id)
        asking.running.set(id, running)
        running.then(media => {
            // AniList away: mediaOf gave the copy again, which is no news
            if (JSON.stringify(media) === before) return false
            asking.answeredAt.set(id, environment.now())
            return true
        }, () => false).then(news => {
            asking.running.delete(id)
            if (asking.late.delete(id) && news) asking.timer ??= setTimeout(() => {
                asking.timer = null
                emitCoreEvent(TITLES_REFRESHED, null)
            }, TELL_TOGETHER_MS)
        }).catch(() => undefined)
    }
    if (patient && !copy) return running
    let timer: ReturnType<typeof setTimeout> | undefined
    const patience = new Promise<Json>((resolve, reject) => {
        timer = setTimeout(() => {
            if (asking.running.has(id)) asking.late.add(id)
            if (copy) resolve(copy)
            else reject(new CoreError("AniList has not answered yet", 504))
        }, copy ? QUICK_KEPT_MS : QUICK_NONE_MS)
    })
    try {
        return await Promise.race([running, patience])
    }
    finally {
        clearTimeout(timer)
    }
}

async function askMedia(environment: Environment, id: number): Promise<Json> {
    const media = (await askAnilistPatiently(clientFor(environment as CoreEnvironment), ENTRY_MEDIA, { id })).Media
    if (!isRecord(media)) throw new CoreError("anime not found", 404)
    return withoutEmpty(media) as Json
}

/** The next episode of the copy has its air time behind it: the copy is older than that episode */
function nextEpisodeAired(media: Json, now: number): boolean {
    const next = isRecord(media.nextAiringEpisode) ? media.nextAiringEpisode : null
    return !!next && typeof next.airingAt === "number" && next.airingAt * 1000 <= now
}

/** The title fresh from AniList over the lists' copy, kept in its place (also for the lists' "x/y") */
async function freshListMedia(environment: Environment, database: CoreDatabase, id: number, stored: Json): Promise<Json> {
    const fresh = await askMedia(environment, id)
    const content: Json = { ...stored, ...fresh }
    // a finished anime has no next episode any more: withoutEmpty left the field out, the copy's must go too
    if (!isRecord(fresh.nextAiringEpisode)) delete content.nextAiringEpisode
    await inOrder(database, () => database.update(anilistMedia).set({ content })
        .where(and(eq(anilistMedia.anilistId, id), eq(anilistMedia.kind, "ANIME"))))
    return content
}

/** How many main episodes are out (rule above) */
export function episodesOut(media: Json, metadata: Json | null, now: number): number {
    const total = whole(media.episodes)
    if (media.status === "NOT_YET_RELEASED") return 0
    const next = isRecord(media.nextAiringEpisode) ? whole(media.nextAiringEpisode.episode) : 0
    // an old copy whose next episode aired already (AniList not reachable): that one is out too
    const atLeast = next > 0 && nextEpisodeAired(media, now) ? next : 0
    if (next > 0 && atLeast === 0) return next - 1
    const capped = (count: number) => (total > 0 ? Math.min(total, count) : count)
    if (media.status === "RELEASING" && isRecord(metadata?.episodes)) {
        const today = new Date(now).toISOString().slice(0, 10)
        const aired = Object.entries(metadata.episodes).filter(([key, episode]) => /^\d+$/.test(key) && isRecord(episode)
            && typeof episode.airDate === "string" && episode.airDate !== "" && episode.airDate <= today).length
        if (aired > 0 || atLeast > 0) return capped(Math.max(aired, atLeast))
    }
    if (atLeast > 0) return capped(atLeast)
    return total || whole(metadata?.episodeCount)
}

/** The numbers of the episodes saved on the device and ready to watch */
async function savedEpisodes(database: CoreDatabase, id: number): Promise<Set<number>> {
    const rows = await inOrder(database, () => database.select({ item: offlineItems.item }).from(offlineItems)
        .where(and(eq(offlineItems.mediaId, id), eq(offlineItems.status, "ready"))))
    return new Set(rows.map(row => Number(row.item.episode)).filter(Number.isInteger))
}

/** Whether the next episode is the first again: a rewatch keeps its own progress, so only with nothing left after it, like a completed one */
export function watchedAnew(listData: unknown, media: Json): boolean {
    if (!isRecord(listData)) return false
    const all = whole(media.episodes)
    return listData.status === "COMPLETED" || (listData.status === "REPEATING" && all > 0 && whole(listData.progress) >= all)
}

type Title = { media: Json, metadata: Json | null, out: number, episode: (number: number) => Json }
type Built = { media: Json, metadata: Json | null, episodes: Json[], out: number }

/** The anime and how to build one of its main episodes (1 … out) */
async function titleOf(environment: Environment, id: number, readMedia: typeof mediaOf, readMetadata: typeof animeMetadata): Promise<Title> {
    const database = await environment.database()
    const [media, metadata] = await Promise.all([readMedia(environment, database, id), readMetadata(environment, id)])
    const out = episodesOut(media, metadata, environment.now())
    const saved = await savedEpisodes(database, id)
    const metaEpisodes = isRecord(metadata?.episodes) ? metadata.episodes : {}
    const first = metaEpisodes["1"]
    const offset = isRecord(first) ? Math.max(0, whole(first.absoluteEpisodeNumber) - 1) : 0
    const episode = (number: number): Json => {
        const meta = metaEpisodes[String(number)]
        const episodeMetadata = isRecord(meta) ? {
            anidbId: meta.anidbId, image: meta.image, airDate: meta.airDate, length: meta.length,
            summary: meta.summary, overview: meta.overview, hasImage: meta.hasImage, title: meta.title,
        } : { hasImage: false }
        return {
            type: "main",
            displayTitle: `Episode ${number}`,
            episodeTitle: isRecord(meta) && typeof meta.title === "string" ? meta.title : "",
            episodeNumber: number,
            aniDBEpisode: String(number),
            absoluteEpisodeNumber: number + offset,
            progressNumber: number,
            localFile: null,
            isDownloaded: saved.has(number),
            episodeMetadata,
            fileMetadata: { episode: number, aniDBEpisode: String(number), type: "main" },
            isInvalid: false,
            baseAnime: media,
            _isNakamaEpisode: false,
        }
    }
    return { media, metadata, out, episode }
}

/** For the home page: the title without waiting for the network, its episodes built only as they are needed */
export function homeTitle(environment: Environment, id: number): Promise<Title> {
    return titleOf(environment, id, quickMediaOf, quickMetadata)
}

/** The anime and its main episodes as the core builds them (also for the online streams, streams/onlinestream.ts) */
export async function animeWithEpisodes(environment: Environment, id: number, readMetadata = animeMetadata, readMedia: typeof mediaOf = mediaOf): Promise<Built> {
    const { media, metadata, out, episode } = await titleOf(environment, id, readMedia, readMetadata)
    const episodes: Json[] = []
    for (let number = 1; number <= out; number++) {
        // a long-running anime has a thousand episodes and more: the thread of the screens gets its turn between them
        if (number % 250 === 0) await environment.pause("library episodes")
        episodes.push(episode(number))
    }
    return { media, metadata, episodes, out }
}

/** GET /api/v1/anime/episode-collection/{id} */
export async function episodeCollection(request: CoreRequest, environment: Environment): Promise<Json> {
    const { metadata, episodes } = await animeWithEpisodes(environment, mediaIdOf(request))
    return metadata ? { hasMappingError: false, episodes, metadata } : { hasMappingError: true, episodes }
}

/** GET /api/v1/library/anime-entry/{id} */
export async function libraryEntry(request: CoreRequest, environment: Environment): Promise<Json> {
    const id = mediaIdOf(request)
    // a page opened before does not wait for AniList, which lets nobody through for up to a minute once its limit is reached
    const { media, metadata, episodes, out } = await animeWithEpisodes(environment, id, animeMetadata, (core, database, title) => quickMediaOf(core, database, title, true))
    const entry = await storedEntry(await environment.database(), "ANIME", id)
    // a title of TVmaze: its progress as the device keeps it (tvmaze/own-shows.ts), never an AniList entry
    const own = !entry && isTvmazeId(id) ? await ownShowOf(environment, id) : null
    const total = whole(media.episodes) || out
    const listData = entry ? listDataOf(entry)
        : own && own.progress > 0 ? { progress: own.progress, status: total > 0 && own.progress >= total ? "COMPLETED" : "CURRENT", score: 0 } : undefined
    const progress = whole(listData?.progress)
    const rewatch = listData?.status === "COMPLETED" || listData?.status === "REPEATING"
    const files = await filesOf(await environment.database(), id)
    const owned = new Set(files.filter(file => file.type === "main").map(file => file.episode))
    const toWatch = episodes.filter(episode => (rewatch || (episode.episodeNumber as number) > progress) && !owned.has(episode.episodeNumber as number))
    const ownEpisodes = files.map(file => episodeOfFile(file, media, episodes))
    const startsOver = watchedAnew(listData, media)
    const next = ownEpisodes.find(episode => episode.type === "main" && (startsOver || (episode.episodeNumber as number) > progress)) ?? null
    const canBatch = media.status === "FINISHED"
    const mappings = isRecord(metadata?.mappings) ? metadata.mappings : {}
    return {
        mediaId: id,
        media,
        ...(listData ? { listData } : {}),
        downloadInfo: {
            ...(toWatch.length > 0 ? { episodesToDownload: toWatch.map(episode => ({ episodeNumber: episode.episodeNumber, aniDBEpisode: episode.aniDBEpisode, episode })) } : {}),
            canBatch,
            batchAll: canBatch && progress === 0,
            hasInaccurateSchedule: media.status === "RELEASING" && !isRecord(media.nextAiringEpisode),
            rewatch,
            absoluteOffset: isRecord(metadata?.episodes) && isRecord(metadata.episodes["1"]) ? Math.max(0, whole(metadata.episodes["1"].absoluteEpisodeNumber) - 1) : 0,
        },
        ...(files.length ? { libraryData: libraryDataOf(files, progress) } : {}),
        episodes: ownEpisodes,
        nextEpisode: next,
        localFiles: files.map(asLocalFile),
        anidbId: whole(mappings.anidbId),
        currentEpisodeCount: out,
        _isNakamaEntry: false,
        // ani.zip's landscape picture from the answer above, for the episode carousel, the online stream page and the discover hero
        ...fanartPart(metadata),
    }
}

// geschrieben nach: aufgezeichnete Antworten vom 13.11.2026 (ANILIST.*, MANGA.GetRawAnilistMangaCollection*, MANGA.AnilistListManga: Form, weggelassene leere Felder, Fehlertext „no cached data available“), App-Code src/api/generated (Adressen, Variablen der Anfragen) und der öffentlichen AniList-Doku; kein Server-Quelltext

import { eq } from "drizzle-orm"
import type { CoreDatabase } from "../database/database"
import { account } from "../database/schema"
import { CoreError } from "../errors"
import { listServiceOf, malCollection, malCollectionTags } from "../mal/lists"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { ownSettingsAndLook } from "../settings/settings"
import { isTvmazeId, tvmazeMedia } from "../tvmaze/tvmaze"
import { listsWithWaitingChanges, localCollection, withoutAnilistAccount } from "./change-queue"
import { sendWaitingChanges } from "./send-changes"
import { AnilistFailure, askAnilist, clientFor, viewerIdOf, waitForRateLimit } from "./client"
import {
    ANIME_DETAILS,
    LIST_ANIME,
    LIST_ANIME_VARIABLES,
    LIST_MANGA,
    LIST_MANGA_VARIABLES,
    LIST_RECENT_AIRING,
    LIST_RECENT_AIRING_VARIABLES,
    STAFF_DETAILS,
    STUDIO_DETAILS,
    VIEWER_NAME,
    VIEWER_STATS,
    collectionQuery,
    collectionTagsQuery,
} from "./queries"
import {
    type ListCollection,
    type ListKind,
    keepAnswer,
    keepCollection,
    keepDetails,
    listChanges,
    storedAnswer,
    storedCollection,
    storedDetails,
    withoutEmpty,
} from "./store"
import { withStudios } from "./studios"
import type { Json } from "../values"

/*
 * The area `anilist`: what the app reads from AniList, answered by the core (docs/EIGENER-KERN.md §4d). What the app
 * changes on AniList is in changes.ts (§4f).
 *
 * Every answer read from AniList is kept in the core's own store. When AniList cannot be asked (no network, down, rate
 * limit, an answer it refuses), the core answers with what it kept last. Only when it has nothing kept it fails, with the
 * text the server gives in that case.
 */

/** The recorded error of the server when AniList failed and nothing was kept (GetAnilistStudioDetails.unknown-id) */
export const NOTHING_KEPT = "no cached data available"

/** The statistics keep their empty lists (recorded: "genres": []); only null goes */
function withoutNull(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(withoutNull)
    if (value === null || typeof value !== "object") return value
    return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== null && field !== undefined).map(([key, field]) => [key, withoutNull(field)]))
}

/**
 * "Turn off AniList caching" (settings anilist.disableCacheLayer): a read AniList fails is not answered from the store.
 * Answers are still kept: the store is also the core's own lists and the queue of changes works on them (changes.ts).
 */
export async function cacheLayerOff(environment: CoreEnvironment): Promise<boolean> {
    const settings = (await ownSettingsAndLook(await environment.database())).settings
    const anilist = settings?.anilist
    return typeof anilist === "object" && anilist !== null && (anilist as Json).disableCacheLayer === true
}

/** How often a read with nothing kept waits for AniList's rate limit before it fails */
const RATE_LIMIT_WAITS = 3

/**
 * Asks AniList and keeps the answer; when AniList fails, gives what was kept (not with the caching turned off). Failing to keep an answer does not cost
 * the user the answer.
 */
export async function readThrough<T>(
    environment: CoreEnvironment,
    ask: () => Promise<T>,
    keep: (answer: T) => Promise<void>,
    kept: () => Promise<T | null>,
): Promise<T> {
    let answer: T
    try {
        answer = await ask()
    }
    catch (error) {
        if (!(error instanceof AnilistFailure)) throw error
        const stored = (await cacheLayerOff(environment)) ? null : await kept()
        if (stored !== null) return stored
        // nothing kept: AniList's rate limit is worth waiting for (it failed at once, without asking); with Home's sections
        // asking at the same time one wait may not be enough, so up to RATE_LIMIT_WAITS
        let failure = error
        for (let waits = 0; ; waits++) {
            if (failure.status !== 429 || waits >= RATE_LIMIT_WAITS || !(await waitForRateLimit(clientFor(environment)))) throw new CoreError(NOTHING_KEPT, 500)
            try {
                answer = await ask()
                break
            }
            catch (again) {
                if (!(again instanceof AnilistFailure)) throw again
                failure = again
            }
        }
    }
    await keep(answer).catch(() => undefined)
    return answer
}

/** Whose lists: by the id of the account the core keeps (a name can change on AniList), else by its name, else asked of AniList with the token */
async function listOwner(environment: CoreEnvironment): Promise<{ userId: number } | { userName: string }> {
    const database = await environment.database()
    const rows = await database.select({ username: account.username, viewer: account.viewer }).from(account).where(eq(account.id, 1))
    const userId = viewerIdOf(rows[0]?.viewer)
    if (userId !== null) return { userId }
    if (rows[0]?.username) return { userName: rows[0].username }
    const viewer = (await askAnilist(clientFor(environment), VIEWER_NAME, {})).Viewer as Json | null | undefined
    if (typeof viewer?.name !== "string" || !viewer.name) throw new AnilistFailure("not logged in to AniList", 401)
    return { userName: viewer.name }
}

/** How long lists just read count as read: Home, the lists and a page ask for them one after the other */
const LISTS_FRESH_MS = 5_000

/** The last read of a kind's lists: running, or since when they are kept. `state` is the one it started in. */
const listReads = new WeakMap<CoreDatabase, Map<ListKind, { state: string, running?: Promise<ListCollection>, keptAt?: number }>>()
let readsAsked = 0

/** The user asked for the lists anew (pull to refresh): what is read or being read does not count for the next question */
export function readListsAnew(): void {
    readsAsked++
}

/**
 * The lists read from AniList, once for all who ask at the same time or shortly after. A change of the user's own, or
 * another account, ends that: a read begun before it is shared no more and never kept over the change.
 */
async function anilistCollection(kind: ListKind, environment: CoreEnvironment, database: CoreDatabase): Promise<ListCollection> {
    const stateNow = () => `${listChanges(database, kind)}/${readsAsked}`
    const reads = listReads.get(database) ?? new Map<ListKind, { state: string, running?: Promise<ListCollection>, keptAt?: number }>()
    listReads.set(database, reads)
    const state = stateNow()
    const last = reads.get(kind)
    if (last?.state === state) {
        if (last.running) return last.running
        const age = environment.now() - (last.keptAt ?? -Infinity)
        if (age >= 0 && age < LISTS_FRESH_MS && !(await cacheLayerOff(environment))) {
            const kept = await storedCollection(database, kind)
            if (kept && stateNow() === state) return kept
        }
        // asked for by another one while the settings were read
        const now = reads.get(kind)
        if (now?.running && now.state === stateNow()) return now.running
    }
    const read: { state: string, running?: Promise<ListCollection>, keptAt?: number } = { state: stateNow() }
    read.running = readThrough(
        environment,
        async () => {
            const data = await askAnilist(clientFor(environment), collectionQuery(kind), await listOwner(environment))
            // a megabyte for a long list: entry by entry, with a pause between, instead of the whole tree in one piece
            await environment.pause("shaping the lists")
            const lists: Json[] = []
            for (const list of ((data.MediaListCollection as Json | null)?.lists ?? []) as Json[]) {
                const entries: unknown[] = []
                for (const entry of (list.entries ?? []) as unknown[]) {
                    entries.push(withoutEmpty(entry))
                    await environment.pause()
                }
                // the list's own fields in their order; like every empty list, no entries means no field
                const shaped = withoutEmpty({ ...list, entries: null }) as Json
                lists.push(entries.length > 0 ? Object.fromEntries(Object.keys(list).filter(key => key === "entries" || key in shaped).map(key => [key, key === "entries" ? entries : shaped[key]])) : shaped)
            }
            return { MediaListCollection: { lists } } as ListCollection
        },
        async answer => {
            await environment.pause("keeping the lists")
            await keepCollection(database, kind, answer, environment.now(), () => stateNow() === read.state)
            read.keptAt = environment.now()
        },
        async () => storedCollection(database, kind),
    ).finally(() => {
        read.running = undefined
    })
    reads.set(kind, read)
    return read.running
}

async function rawCollection(kind: ListKind, environment: CoreEnvironment, again = false): Promise<ListCollection> {
    // MyAnimeList as the list service (mal/lists.ts): its lists in AniList form; nothing waiting is sent to AniList
    if ((await listServiceOf(environment)) === "mal") {
        const read = await malCollection(environment, kind)
        if (read) return read
        const kept = (await cacheLayerOff(environment)) ? null : await storedCollection(await environment.database(), kind)
        if (kept) return kept
        throw new CoreError(NOTHING_KEPT, 500)
    }
    // the local account (no AniList account): its lists are the core's own, AniList has none to read
    // (their finished anime get the studios the yearly review counts, asked of AniList without a token: studios.ts)
    if (await withoutAnilistAccount(environment)) {
        const local = await localCollection(await environment.database(), kind, environment.now())
        return kind === "ANIME" ? withStudios(environment, local) : local
    }
    // what waits to be sent goes first, so that the lists read are the lists with it (changes.ts)
    // a big import's backlog does not hold up the lists: it is shown on top of them and goes on by itself
    await sendWaitingChanges(environment, null, true).catch(() => undefined)
    const database = await environment.database()
    const changes = listChanges(database, kind)
    const read = await anilistCollection(kind, environment, database)
    const lists = await listsWithWaitingChanges(environment, kind, read)
    if (listChanges(database, kind) === changes) return lists
    // changed while AniList was asked: the lists kept have the change, the answer may not
    const kept = await storedCollection(database, kind)
    if (kept) return kept
    // none kept: signed out or another account meanwhile (auth.ts), the answer is the one before's; asked once more
    return again ? lists : rawCollection(kind, environment, true)
}

/** GET /api/v1/anilist/collection: the anime collection without the user's own (custom) lists */
export async function animeCollection(_request: CoreRequest, environment: CoreEnvironment): Promise<ListCollection> {
    const raw = await rawCollection("ANIME", environment)
    return { MediaListCollection: { lists: raw.MediaListCollection.lists.filter(list => list.isCustomList !== true) } }
}

/** GET /api/v1/anilist/collection/raw and /api/v1/manga/anilist/collection/raw: every list, custom ones included */
export function rawCollectionOf(kind: ListKind) {
    return (_request: CoreRequest, environment: CoreEnvironment) => rawCollection(kind, environment)
}

/** GET …/collection/raw/tags: the tag names of every title in the user's lists, by AniList number */
export function collectionTagsOf(kind: ListKind) {
    return async (_request: CoreRequest, environment: CoreEnvironment) => {
        if ((await listServiceOf(environment)) === "mal") return malCollectionTags(environment, kind)
        const question = `tags/${kind}`
        return readThrough<Json>(
            environment,
            async () => {
                const data = await askAnilist(clientFor(environment), collectionTagsQuery(kind), await listOwner(environment))
                await environment.pause("collecting the tags")
                const tags: Json = {}
                for (const list of ((data.MediaListCollection as Json | null)?.lists ?? []) as Json[]) {
                    for (const entry of (list.entries ?? []) as Json[]) {
                        const media = entry.media as { id?: number, tags?: { name?: string }[] | null } | null
                        const names = (media?.tags ?? []).map(tag => tag.name).filter((name): name is string => typeof name === "string")
                        if (typeof media?.id === "number" && names.length > 0) tags[String(media.id)] = names
                    }
                    await environment.pause()
                }
                return tags
            },
            async answer => keepAnswer(await environment.database(), question, answer, environment.now()),
            async () => (await storedAnswer(await environment.database(), question)) as Json | null,
        )
    }
}

function wholeNumber(text: string | undefined): number {
    const number = Number(text)
    if (!Number.isInteger(number)) throw new CoreError("invalid id", 400)
    return number
}

/** GET /api/v1/anilist/media-details/{id} */
export async function animeDetails(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    const id = wholeNumber(request.path.id)
    // a negative number is a title of TVmaze (tvmaze/tvmaze.ts), not of AniList
    if (isTvmazeId(id)) return tvmazeMedia(environment, id)
    return readThrough<Json>(
        environment,
        async () => {
            const media = (await askAnilist(clientFor(environment), ANIME_DETAILS, { id })).Media
            if (!media) throw new AnilistFailure("Not Found.", 404)
            // the details are long (characters, relations, recommendations): reading, trimming and keeping are pieces of their own
            await environment.pause("anilist details read")
            const trimmed = withoutEmpty(media) as Json
            await environment.pause("anilist details trimmed")
            return trimmed
        },
        async answer => keepDetails(await environment.database(), "ANIME", id, answer, environment.now()),
        async () => storedDetails(await environment.database(), "ANIME", id),
    )
}

/** An answer kept under its question only (no table of its own) */
function keptUnder(environment: CoreEnvironment, question: string, ask: () => Promise<Json>): Promise<Json> {
    return readThrough<Json>(
        environment,
        ask,
        async answer => keepAnswer(await environment.database(), question, answer, environment.now()),
        async () => (await storedAnswer(await environment.database(), question)) as Json | null,
    )
}

/**
 * One page of a studio's or person's titles: AniList gives at most 25 a page (and stops after 10 pages of a connection
 * read in one go), so the app asks page by page ("?page=2") and joins them (api/hooks/detail-pages.ts). The answer keeps
 * AniList's pageInfo, so the app knows whether another page follows.
 */
async function detailPage(environment: CoreEnvironment, query: string, field: string, id: number, page: number): Promise<Json> {
    const answer = (await askAnilist(clientFor(environment), query, { id, page }))[field] as Json | undefined
    if (!answer) throw new AnilistFailure("Not Found.", 404)
    return withoutEmpty({ [field]: answer }) as Json
}

/** The page the app asked for ("?page=2"); 1 when none or not a whole number above 0 */
function pageAsked(request: CoreRequest): number {
    const given = typeof request.query === "object" && request.query !== null ? (request.query as Json).page : undefined
    const page = Number.parseInt(String(given ?? "1"), 10)
    return Number.isFinite(page) && page >= 1 ? page : 1
}

/** The first page is kept under the old question, so a studio read before stays readable offline */
const pageQuestion = (base: string, page: number) => (page === 1 ? base : `${base}/${page}`)

/** GET /api/v1/anilist/studio-details/{id}?page=n */
export async function studioDetails(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    const id = wholeNumber(request.path.id)
    const page = pageAsked(request)
    return keptUnder(environment, pageQuestion(`studio/${id}`, page), () => detailPage(environment, STUDIO_DETAILS, "Studio", id, page))
}

/** GET /api/v1/anilist/staff-details/{id}?page=n: a person (director, author, …) and the titles they worked on, with the role */
export async function staffDetails(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    const id = wholeNumber(request.path.id)
    const page = pageAsked(request)
    return keptUnder(environment, pageQuestion(`staff/${id}`, page), () => detailPage(environment, STAFF_DETAILS, "Staff", id, page))
}

/** The variables a page query declares, in its order, so that the same request is the same question */
function pick(body: unknown, names: string[]): Json {
    const given = typeof body === "object" && body !== null ? body as Json : {}
    return Object.fromEntries(names.filter(name => given[name] !== undefined && given[name] !== null).map(name => [name, given[name]]))
}

function page(environment: CoreEnvironment, name: string, document: string, variables: Json): Promise<Json> {
    return keptUnder(environment, `${name}/${JSON.stringify(variables)}`, async () => {
        const data = await askAnilist(clientFor(environment), document, variables)
        return withoutEmpty({ Page: data.Page ?? {} }) as Json
    })
}

/** POST /api/v1/anilist/list-anime (search, discover) */
export function listAnime(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    return page(environment, "list-anime", LIST_ANIME, pick(request.body, LIST_ANIME_VARIABLES))
}

/** POST /api/v1/manga/anilist/list. The request's `year` is the year the manga started. */
export function listManga(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    const variables = pick(request.body, LIST_MANGA_VARIABLES)
    const year = (request.body as Json | null | undefined)?.year
    if (typeof year === "number" && Number.isInteger(year)) {
        variables.startDate_greater = year * 10000
        variables.startDate_lesser = (year + 1) * 10000
    }
    return page(environment, "list-manga", LIST_MANGA, variables)
}

/** POST /api/v1/anilist/list-recent-anime (schedule) */
export function listRecentAiring(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    return page(environment, "list-recent-anime", LIST_RECENT_AIRING, pick(request.body, LIST_RECENT_AIRING_VARIABLES))
}

/** GET /api/v1/anilist/stats: the user's statistics; needs the token */
export function viewerStats(_request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    return keptUnder(environment, "stats", async () => {
        const statistics = ((await askAnilist(clientFor(environment), VIEWER_STATS, {})).Viewer as Json | null)?.statistics as Json | undefined
        if (!statistics) throw new AnilistFailure("not logged in to AniList", 401)
        return withoutNull({ animeStats: statistics.anime ?? {}, mangaStats: statistics.manga ?? {} }) as Json
    })
}

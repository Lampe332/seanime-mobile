// geschrieben nach: Bauplan MAL Teil A (Stück S3: MAL-Listen lesen und in AniList-Form in den Speicher, §4 Zuordnung, §5 Fehler), öffentliche MAL-API-v2-Doku (GET /users/@me/animelist und /mangalist: fields, limit bis 1000, nsfw, paging.next); MAL-Angaben bis S6 unbelegt

import { listsWithWaitingChanges } from "../anilist/changes"
import { type ListCollection, type ListKind, keepAnswer, keepCollection, storedAnswer, storedCollection } from "../anilist/store"
import { emitCoreEvent } from "../events"
import type { CoreEnvironment } from "../registry"
import { askMal, MalFailure, malStateOf } from "./client"
import { MAL_API_URL } from "./config"
import { type KnownTitle, type MalTitle, knownTitles, lookUpTitles, malTagsQuestion, needsLookup } from "./ids"
import { type MalListItem, entryFromMal, groupIntoLists, secondsFromMal } from "./mapping"
import type { ListService } from "./auth"

/*
 * While MyAnimeList is the list service, the user's lists come from MAL and are kept as AniList's would be: the same
 * entries, titles and list heads (store.ts), so Home, the lists, missed sequels and continue watching read them as before.
 * The entry's number is MAL's number of the title. A title AniList does not know is left out and named in
 * `GET /api/v1/mal/unmatched`; two MAL titles on one AniList title: the one changed last stays, the other is named there too.
 */

type Json = Record<string, unknown>
type Query = Record<string, string | number | boolean | undefined>
export type UnmatchedTitle = { malId: number, kind: ListKind, title: string | null }

/** prüfen (S6): field names as in MAL's documentation */
const LIST_FIELDS: Record<ListKind, string> = {
    ANIME: "list_status{status,score,num_episodes_watched,is_rewatching,num_times_rewatched,start_date,finish_date,updated_at,created_at},num_episodes",
    MANGA: "list_status{status,score,num_volumes_read,num_chapters_read,is_rereading,num_times_reread,start_date,finish_date,updated_at,created_at},num_chapters,num_volumes",
}
const PAGE_LIMIT = 1000
const MAX_PAGES = 200
/** Blocks of 50 asked of AniList while the lists are asked for; the rest follows outside the request */
export const IN_REQUEST_BLOCKS = 10
export const malDuplicatesQuestion = (kind: ListKind) => `mal/duplicates/${kind}`
/** The titles of the user's current list AniList does not know (`mal_ids` also keeps those of list imports and old lists) */
export const malNotOnAnilistQuestion = (kind: ListKind) => `mal/not-on-anilist/${kind}`

export async function listServiceOf(environment: CoreEnvironment): Promise<ListService> {
    return (await malStateOf(environment))?.listService === "mal" ? "mal" : "anilist"
}

/** All pages of the user's list, following `paging.next` (only to MAL's API) */
export async function readMalList(environment: CoreEnvironment, kind: ListKind): Promise<MalListItem[]> {
    const items: MalListItem[] = []
    let path = `/users/@me/${kind === "ANIME" ? "animelist" : "mangalist"}`
    let query: Query = { fields: LIST_FIELDS[kind], limit: PAGE_LIMIT, nsfw: true }
    const base = new URL(MAL_API_URL)
    for (let page = 0; page < MAX_PAGES; page++) {
        const answer = await askMal(environment, path, query) as { data?: unknown, paging?: { next?: unknown } } | null
        for (const item of (Array.isArray(answer?.data) ? answer.data : []) as MalListItem[]) {
            if (typeof item?.node?.id === "number") items.push(item)
        }
        await environment.pause()
        const next = answer?.paging?.next
        if (typeof next !== "string" || !next.startsWith(`${MAL_API_URL}/`)) break
        const url = new URL(next)
        path = url.pathname.slice(base.pathname.length)
        query = { ...query, ...Object.fromEntries(url.searchParams) }
    }
    return items
}

const titleOf = (item: MalListItem, kind: ListKind): MalTitle => ({
    malId: item.node.id,
    title: typeof item.node.title === "string" ? item.node.title : null,
    total: (kind === "ANIME" ? item.node.num_episodes : item.node.num_chapters) || null,
    totalVolumes: kind === "MANGA" ? item.node.num_volumes || null : null,
})

/** The lists in AniList's form from what is known; kept as a whole, the titles left out by a double named; null, and nothing kept, when MAL is no longer the list service */
async function keepMalLists(environment: CoreEnvironment, kind: ListKind, items: MalListItem[]): Promise<ListCollection | null> {
    const database = await environment.database()
    const known = await knownTitles(environment, kind, items.map(item => item.node.id))
    const chosen = new Map<number, { malId: number, title: string | null, updated: number, entry: Json }>()
    const duplicates: UnmatchedTitle[] = []
    const notOnAnilist: UnmatchedTitle[] = []
    for (const item of items) {
        const entry = entryFromMal(item, kind)
        const title: KnownTitle | undefined = known.get(item.node.id)
        if (title && title.anilistId === null) notOnAnilist.push({ malId: item.node.id, kind, title: titleOf(item, kind).title ?? null })
        if (!entry || title?.anilistId == null || !title.media) continue
        const candidate = { malId: item.node.id, title: titleOf(item, kind).title ?? null, updated: secondsFromMal(item.list_status?.updated_at) ?? 0, entry: { ...entry, media: title.media } }
        const before = chosen.get(title.anilistId)
        if (before && before.updated >= candidate.updated) {
            duplicates.push({ malId: candidate.malId, kind, title: candidate.title })
            continue
        }
        if (before) duplicates.push({ malId: before.malId, kind, title: before.title })
        chosen.set(title.anilistId, candidate)
    }
    const collection = groupIntoLists([...chosen.values()].map(choice => choice.entry), kind)
    const now = environment.now()
    if ((await listServiceOf(environment)) !== "mal") return null
    await keepCollection(database, kind, collection, now)
    await keepAnswer(database, malDuplicatesQuestion(kind), duplicates, now)
    await keepAnswer(database, malNotOnAnilistQuestion(kind), notOnAnilist, now)
    return collection
}

/**
 * The user's MAL list of one kind in AniList's form, kept; null when MAL cannot be reached or refuses (the caller
 * answers the kept lists). Titles never asked are asked of AniList now, up to IN_REQUEST_BLOCKS blocks; the rest follows
 * outside the request and the lists are told again when it is done.
 */
export async function malCollection(environment: CoreEnvironment, kind: ListKind): Promise<ListCollection | null> {
    let items: MalListItem[]
    try {
        items = await readMalList(environment, kind)
    }
    catch (error) {
        if (!(error instanceof MalFailure)) throw error
        console.log(`[Core] info mal: the ${kind.toLowerCase()} list was not read (${error.kind})`)
        return null
    }
    const now = environment.now()
    const known = await knownTitles(environment, kind, items.map(item => item.node.id))
    const missing = items.filter(item => needsLookup(known.get(item.node.id), now)).map(item => titleOf(item, kind))
    const { done, failed } = await lookUpTitles(environment, kind, missing, IN_REQUEST_BLOCKS)
    const collection = await keepMalLists(environment, kind, items)
    if (!collection) return null
    if (!failed && done < missing.length) {
        const rest = async () => {
            await lookUpTitles(environment, kind, missing.slice(done), undefined, true)
            // read again: the lists from the start would take back what was changed meanwhile
            const all = await keepMalLists(environment, kind, await readMalList(environment, kind))
            if (!all) return
            await listsWithWaitingChanges(environment, kind, all)
            emitCoreEvent(kind === "ANIME" ? "refreshed-anilist-anime-collection" : "refreshed-anilist-manga-collection", null)
        }
        const later = () => rest().catch((error: unknown) => console.log(`[Core] info mal: looking up the rest failed: ${error instanceof Error ? error.message : String(error)}`))
        void (environment.unasked ? environment.unasked("looking up MyAnimeList titles on AniList", later) : later())
    }
    return listsWithWaitingChanges(environment, kind, collection)
}

/** …/collection/raw/tags while MAL is the list service: the tag names of the titles in the kept lists */
export async function malCollectionTags(environment: CoreEnvironment, kind: ListKind): Promise<Json> {
    const database = await environment.database()
    const tags = ((await storedAnswer(database, malTagsQuestion(kind))) ?? {}) as Json
    const lists = await storedCollection(database, kind)
    const result: Json = {}
    for (const list of lists?.MediaListCollection.lists ?? []) {
        for (const entry of list.entries ?? []) {
            const id = (entry.media as Json | undefined)?.id
            if (typeof id === "number" && Array.isArray(tags[String(id)])) result[String(id)] = tags[String(id)]
        }
    }
    return result
}

async function keptTitles(environment: CoreEnvironment, question: (kind: ListKind) => string): Promise<UnmatchedTitle[]> {
    const database = await environment.database()
    const titles: UnmatchedTitle[] = []
    for (const kind of ["ANIME", "MANGA"] as const) {
        const kept = await storedAnswer(database, question(kind))
        if (Array.isArray(kept)) titles.push(...kept as UnmatchedTitle[])
    }
    return titles
}

/** The titles of the last read MAL lists AniList does not know */
export const notOnAnilistTitles = (environment: CoreEnvironment) => keptTitles(environment, malNotOnAnilistQuestion)

/** GET /api/v1/mal/unmatched: the titles of the last read MAL lists left out (not on AniList, or a second one on the same title) */
export async function unmatchedTitles(environment: CoreEnvironment): Promise<UnmatchedTitle[]> {
    return [...await notOnAnilistTitles(environment), ...await keptTitles(environment, malDuplicatesQuestion)]
}

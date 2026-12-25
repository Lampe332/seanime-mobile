// geschrieben nach: Plan „Eigener Kern“ Stufe 2b (Warteschlange, Konflikt-Regeln); kein Server-Quelltext

import { and, asc, eq, sql } from "drizzle-orm"
import { type CoreDatabase, inOrder } from "../database/database"
import { account, anilistChanges } from "../database/schema"
import { CoreError } from "../errors"
import { ACCOUNT_TOKEN_SECRET } from "../move/move"
import type { CoreEnvironment } from "../registry"
import { better, stateOf } from "../list-import/better"
import { AnilistFailure, askAnilist, clientFor } from "./client"
import { ENTRY_MANGA, ENTRY_MEDIA } from "./queries"
import { keepAnswer, keepCollection, type ListCollection, type ListKind, listsChanged, putEntry, removeEntry, storedAnswer, storedCollection, storedEntry, withoutEmpty } from "./store"
import { malStateOf } from "../mal/client"
import { malAccountOf } from "../mal/config"
import type { Json } from "../values"
import { type Change, entryAfter, type Fields, fieldsOn, hasOwnFields, listDataOf, type Row } from "./change-fields"

/** Where a change goes: the core's own lists (no account), AniList, or MyAnimeList while it is the list service */
export type ListTarget = { service: "local" } | { service: "anilist", account: string } | { service: "mal", account: string }
export type Service = "anilist" | "mal"

export const NOT_LOGGED_IN = "not logged in to AniList"

const NOT_LOGGED_IN_MAL = "not logged in to MyAnimeList"

async function accountName(database: CoreDatabase): Promise<string> {
    const rows = await inOrder(database, () => database.select({ username: account.username }).from(account).where(eq(account.id, 1)))
    if (!rows[0]?.username) throw new CoreError(NOT_LOGGED_IN, 500)
    return rows[0].username
}

/** The list service a change goes to now, with the account its row belongs to */
export async function listTarget(environment: CoreEnvironment): Promise<ListTarget> {
    const mal = await malStateOf(environment)
    if (mal?.listService === "mal") {
        if (!mal.username) throw new CoreError(NOT_LOGGED_IN_MAL, 500)
        return { service: "mal", account: malAccountOf(mal.username) }
    }
    if (await withoutAnilistAccount(environment)) return { service: "local" }
    return { service: "anilist", account: await accountName(await environment.database()) }
}

/** The service of the account the lists belong to; null without one (lists on this device only, or MAL signed out) */
export async function listAccountService(environment: CoreEnvironment): Promise<Service | null> {
    try {
        const target = await listTarget(environment)
        return target.service === "local" ? null : target.service
    }
    catch (error) {
        if (error instanceof CoreError) return null
        throw error
    }
}

export const serviceOfRow = (row: Row): Service => (row.account.startsWith("mal:") ? "mal" : "anilist")
export const serviceName = (service: Service) => (service === "mal" ? "MyAnimeList" : "AniList")

export function waitingRows(database: CoreDatabase): Promise<Row[]> {
    return inOrder(database, () => database.select().from(anilistChanges).orderBy(asc(anilistChanges.id)))
}

/** How many changes wait to be sent */
export async function waitingChanges(environment: Pick<CoreEnvironment, "database">): Promise<number> {
    return (await waitingRows(await environment.database())).length
}

/**
 * How many changes wait for the signed-in AniList account. Only these are lost when another AniList account signs in
 * (they are dropped as another account's, `sendWaitingChanges`); MAL changes keep their MAL account and still go out.
 */
export async function waitingChangesOfAnilistAccount(environment: Pick<CoreEnvironment, "database">): Promise<number> {
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select({ username: account.username }).from(account).where(eq(account.id, 1)))
    const user = rows[0]?.username
    if (!user) return 0
    return (await waitingRows(database)).filter(row => serviceOfRow(row) === "anilist" && row.account === user).length
}

/** The last work on each title's row and entry */
const titleLines = new WeakMap<CoreDatabase, Map<string, Promise<unknown>>>()

/** Reads and writes of one title's row and entry that belong together, one after the other. Never inside each other. */
export function forTitle<T>(database: CoreDatabase, kind: ListKind, mediaId: number, work: () => Promise<T>): Promise<T> {
    const lines = titleLines.get(database) ?? new Map<string, Promise<unknown>>()
    titleLines.set(database, lines)
    const title = `${kind}:${mediaId}`
    const result = (lines.get(title) ?? Promise.resolve()).then(work)
    const last: Promise<unknown> = result.catch(() => undefined).then(() => {
        if (lines.get(title) === last) lines.delete(title)
    })
    lines.set(title, last)
    return result
}

export function dropRow(database: CoreDatabase, id: number): Promise<unknown> {
    return inOrder(database, () => database.delete(anilistChanges).where(eq(anilistChanges.id, id)))
}

/** Takes a row out after it was sent or refused, unless a newer change was merged into it meanwhile. True: taken out. */
export function dropIfUnchanged(environment: CoreEnvironment, database: CoreDatabase, row: Row, base?: Change["base"]): Promise<boolean> {
    return forTitle(database, row.kind as ListKind, row.mediaId, async () => {
        const now = (await inOrder(database, () => database.select().from(anilistChanges).where(eq(anilistChanges.id, row.id))))[0]
        if (now && (now.action !== row.action || JSON.stringify(now.change) !== JSON.stringify(row.change))) {
            // what is left starts from what was just sent: a smaller progress set meanwhile is no older one
            if (base !== undefined) {
                await inOrder(database, () => database.update(anilistChanges)
                    .set({ change: sql`json_set(${anilistChanges.change}, '$.base', json(${JSON.stringify(base)}))` }).where(eq(anilistChanges.id, row.id)))
            }
            // the service's answer to what was sent stands in the lists now
            await showRow(environment, database, now)
            return false
        }
        await dropRow(database, row.id)
        return true
    })
}

/** Shows a waiting change on top of the entry the lists have */
async function showRow(environment: CoreEnvironment, database: CoreDatabase, row: Row): Promise<void> {
    const kind = row.kind as ListKind
    if (row.action === "delete") return removeEntry(database, kind, row.mediaId)
    const current = await storedEntry(database, kind, row.mediaId)
    const change = row.change as Change
    const fields = fieldsOn(change.afterDelete ? null : current, change)
    if (current && Object.keys(fields).length === 0) return
    await showEntry(environment, database, kind, row.mediaId, entryAfter(current, row.mediaId, { ...change, fields }, row.changedAt), current !== null)
}

/** The same for the change that waits for this title now, if one still does */
export function showWaiting(environment: CoreEnvironment, database: CoreDatabase, kind: ListKind, mediaId: number): Promise<void> {
    return forTitle(database, kind, mediaId, async () => {
        const [row] = await inOrder(database, () => database.select().from(anilistChanges)
            .where(and(eq(anilistChanges.kind, kind), eq(anilistChanges.mediaId, mediaId))))
        if (row) await showRow(environment, database, row)
    })
}

/**
 * The short form of a title the lists do not know yet, so that a new entry shows at once: the one kept for its anime
 * page (library.ts, `library-media:<id>`) or a manga asked here before (`manga-media:<id>`, no page keeps one), else, for
 * the local account only, asked of AniList (public, no token; a queued change gets its title from AniList's answer when it
 * is sent). Null: not to be had now.
 */
async function titleFor(environment: CoreEnvironment, database: CoreDatabase, kind: ListKind, mediaId: number, ask: boolean): Promise<Json | null> {
    const manga = kind === "MANGA"
    const kept = await storedAnswer(database, manga ? `manga-media:${mediaId}` : `library-media:${mediaId}`)
    if (typeof kept === "object" && kept !== null) return kept as Json
    if (!ask) return null
    try {
        const media = (await askAnilist(clientFor(environment), manga ? ENTRY_MANGA : ENTRY_MEDIA, { id: mediaId })).Media
        if (typeof media !== "object" || media === null) return null
        const title = withoutEmpty(media) as Json
        if (manga) await keepAnswer(database, `manga-media:${mediaId}`, title, environment.now())
        return title
    }
    catch (error) {
        if (error instanceof AnilistFailure) return null
        throw error
    }
}

/** Puts an entry into the core's lists; a title they never held gets its short form along (titleFor) */
export async function showEntry(environment: CoreEnvironment, database: CoreDatabase, kind: ListKind, mediaId: number, entry: Json, known: boolean, ask = false): Promise<boolean> {
    const now = environment.now()
    if (await putEntry(database, kind, mediaId, entry, now)) return true
    if (known) return false
    const title = await titleFor(environment, database, kind, mediaId, ask)
    return title ? putEntry(database, kind, mediaId, entry, now, title) : false
}

/** Signed in with no AniList account at all: no name and no token (the app's "local account") */
export async function withoutAnilistAccount(environment: Pick<CoreEnvironment, "database" | "secret">): Promise<boolean> {
    if (await environment.secret(ACCOUNT_TOKEN_SECRET)) return false
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select({ username: account.username }).from(account).where(eq(account.id, 1)))
    return !rows[0]?.username
}

/** The local account's lists: the core's own, begun empty the first time */
export async function localCollection(database: CoreDatabase, kind: ListKind, now: number): Promise<ListCollection> {
    const kept = await storedCollection(database, kind)
    if (kept) return kept
    // looked at again in line (title 0 is the lists themselves): a first change made at the same time stays in them
    return forTitle(database, kind, 0, async () => {
        const meanwhile = await storedCollection(database, kind)
        if (meanwhile) return meanwhile
        const empty: ListCollection = { MediaListCollection: { lists: [] } }
        await keepCollection(database, kind, empty, now)
        return empty
    })
}

/**
 * Where the local account's lists are kept once the user signs in to AniList (auth.ts): the first read of AniList's
 * lists replaces the core's lists, so "Upload local lists" (POST /api/v1/local/sync-simulated-to-anilist) sends these.
 */
export const LOCAL_LISTS_QUESTION = (kind: ListKind) => `local-account-lists:${kind}`

/** The local account's lists while MAL is the list service (mal/service.ts) */
export const MAL_ASIDE_QUESTION = (kind: ListKind) => `mal-switch-local-lists:${kind}`

/** At sign-in from the local account: its lists, put aside for the upload (nothing when they are empty) */
export async function keepLocalListsAside(environment: CoreEnvironment): Promise<void> {
    const database = await environment.database()
    const now = environment.now()
    // while MAL is the list service the core's lists are MAL's; the local account's were put aside at the switch
    const mal = (await malStateOf(environment))?.listService === "mal"
    for (const kind of ["ANIME", "MANGA"] as ListKind[]) {
        const collection = mal ? await storedAnswer(database, MAL_ASIDE_QUESTION(kind)) as ListCollection | null : await storedCollection(database, kind)
        if (collection?.MediaListCollection?.lists.some(list => (list.entries?.length ?? 0) > 0)) await keepAnswer(database, LOCAL_LISTS_QUESTION(kind), collection, now)
    }
}

/**
 * Writes a change into the queue, merged into the row of its title when one waits, and shows it in the core's lists.
 * Returns the row's number and whether the row is this change alone; null when there is nothing to change (the app's own
 * progress, and the entry got as far meanwhile).
 */
export async function enqueue(environment: CoreEnvironment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, user: string, way: { auto?: boolean, offer?: boolean } = {}): Promise<{ id: number, alone: boolean } | null> {
    const database = await environment.database()
    return forTitle(database, kind, mediaId, () => enqueueInLine(environment, database, kind, mediaId, action, fields, statusByProgress, user, way))
}

async function enqueueInLine(environment: CoreEnvironment, database: CoreDatabase, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, user: string, { auto = false, offer = false }: { auto?: boolean, offer?: boolean }): Promise<{ id: number, alone: boolean } | null> {
    const now = environment.now()
    const current = await storedEntry(database, kind, mediaId)
    if (auto && current && fields.progress !== undefined && fields.progress <= (Number(current.progress) || 0)) return null
    listsChanged(database, kind)
    const [found] = await inOrder(database, () => database.select().from(anilistChanges)
        .where(and(eq(anilistChanges.kind, kind), eq(anilistChanges.mediaId, mediaId))))
    // a row another account left behind is not continued
    const waiting = found?.account === user ? found : undefined
    const was = waiting?.change as Change | undefined

    const base = was ? was.base : current ? { progress: Number(current.progress) || 0 } : null
    let change: Change
    if (offer) {
        const afterDelete = waiting?.action === "delete" || was?.afterDelete || undefined
        change = { ...was, fields: was?.fields ?? {}, offer: { ...was?.offer, ...better(fields, was?.offer ? stateOf(was.offer) : null) }, afterDelete, base }
    }
    else if (!was) change = { fields, statusByProgress: statusByProgress || undefined, auto: auto || undefined, base }
    else if (action === "delete") change = { fields: {}, base: was.base }
    else if (waiting?.action === "delete") change = { fields, statusByProgress: statusByProgress || undefined, afterDelete: true, base: was.base }
    else {
        // what is set now is no longer up to the offer
        const left = Object.fromEntries(Object.entries(was.offer ?? {}).filter(([field]) => !(field in fields))) as Fields
        change = {
            ...was, fields: { ...was.fields, ...fields }, statusByProgress: fields.status !== undefined ? statusByProgress || undefined : was.statusByProgress,
            auto: (auto && (was.auto || !hasOwnFields(was))) || undefined, offer: Object.keys(left).length > 0 ? left : undefined,
        }
    }

    await inOrder(database, () => database.insert(anilistChanges)
        .values({ account: user, mediaId, kind, action, change, createdAt: now, changedAt: now })
        .onConflictDoUpdate({
            target: [anilistChanges.kind, anilistChanges.mediaId],
            set: { account: user, action, change, changedAt: now, ...(waiting ? {} : { attempts: 0, lastError: null, createdAt: now }) },
        }))
    if (action === "delete") await removeEntry(database, kind, mediaId)
    else {
        const set = offer ? better(fields, current ? stateOf(current) : null) : fields
        if (!current || Object.keys(set).length > 0) await showEntry(environment, database, kind, mediaId, entryAfter(current, mediaId, { fields: set, statusByProgress }, now), current !== null)
    }

    const rows = await inOrder(database, () => database.select({ id: anilistChanges.id }).from(anilistChanges)
        .where(and(eq(anilistChanges.kind, kind), eq(anilistChanges.mediaId, mediaId))))
    return { id: rows[0].id, alone: !waiting }
}

/**
 * The lists just read, with the changes that still wait on top: reading the lists replaces what was kept, and a change
 * AniList has not seen must not disappear from the app by that.
 */
export async function listsWithWaitingChanges(environment: CoreEnvironment, kind: ListKind, read: ListCollection): Promise<ListCollection> {
    const database = await environment.database()
    const rows = (await waitingRows(database)).filter(row => row.kind === kind)
    if (rows.length === 0) return read
    for (const row of rows) await showWaiting(environment, database, kind, row.mediaId)
    return (await storedCollection(database, kind)) ?? read
}

/**
 * The server's answer for one anime's page while a change of its entry waits: `listData` as the core's lists have it
 * (recorded form: no field for 0 or for no date), since the server cannot know the change yet.
 */
export async function entryWithWaitingChange(database: CoreDatabase, mediaId: number, answer: unknown): Promise<unknown> {
    if (typeof answer !== "object" || answer === null || Array.isArray(answer)) return answer
    const rows = await inOrder(database, () => database.select({ id: anilistChanges.id }).from(anilistChanges)
        .where(and(eq(anilistChanges.kind, "ANIME"), eq(anilistChanges.mediaId, mediaId))))
    if (rows.length === 0) return answer
    const entry = await storedEntry(database, "ANIME", mediaId)
    const { listData: _served, ...rest } = answer as Json
    if (!entry) return rest
    return { ...rest, listData: listDataOf(entry) }
}

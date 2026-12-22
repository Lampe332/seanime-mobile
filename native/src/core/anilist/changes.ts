// geschrieben nach: Aufzeichnung api-anilist-schreibend vom 13.11.2026 (scratch-App mit Test-Konto: Anfragen, Antwort „true“, Fehlertexte „missing parameters“ und „list entry not found“, AniLists Prüf-Texte, welcher Status nach einem Fortschritt steht, welche Ereignisse der Server danach sendet), App-Code src/api/hooks (anilist, anime_entries, manga: Adressen und Anfrage-Formen) und src/main/_listeners (was die Oberfläche auf die Ereignisse hin neu liest), der öffentlichen AniList-Doku (SaveMediaListEntry, DeleteMediaListEntry, Media.mediaListEntry, FuzzyDateInput) und Plan „Eigener Kern" Stufe 2b (Warteschlange, Konflikt-Regeln); kein Server-Quelltext

import { and, asc, eq, sql } from "drizzle-orm"
import { type CoreDatabase, inOrder } from "../database/database"
import { account, anilistAnswers, anilistChanges } from "../database/schema"
import { CoreError } from "../errors"
import { emitCoreEvent } from "../events"
import { ACCOUNT_TOKEN_SECRET } from "../move/move"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { INCOGNITO_ERROR, incognitoOn } from "../settings/incognito"
import { scrobbleMarked } from "../trackers/scrobble"
import { anilistStateChanged, sharedCacheOnly } from "./cache-only"
import { better, stateOf } from "../list-import/better"
import { ANILIST_URL, AnilistFailure, askAnilist, changeAnilist, clientFor, sharedSignIn, signInAccepted, waitForRateLimit } from "./client"
import { DELETE_ENTRY, ENTRY_MANGA, ENTRY_MEDIA, VIEWER_ENTRY, VIEWER_ID, saveEntryMutation } from "./queries"
import { type ListCollection, type ListKind, keepAnswer, keepCollection, listsChanged, putEntry, removeEntry, storedAnswer, storedCollection, storedEntry, withoutEmpty } from "./store"
import { setOwnProgress } from "../tvmaze/own-shows"
import { isTvmazeId } from "../tvmaze/tvmaze"
import { MalFailure, malStateOf } from "../mal/client"
import { malAccountOf } from "../mal/config"
import { NOT_ON_MAL } from "../mal/mapping"
import { GONE_FROM_MAL, firstNotOnMal, forgetMalNumber, forgetMalSending, malNumberOf, readMalEntry, sendToMal } from "../mal/send"

/*
 * Changing the user's AniList lists from the core (docs/EIGENER-KERN.md §4f): an entry's status, score, progress, dates
 * and rewatches, and removing an entry.
 *
 * Every change takes the same way. It is written into a queue in the core's database and shown in the core's own lists
 * at once; then the queue is sent. With AniList reachable that happens within the same request, and the lists take
 * what AniList answers. Without AniList the change waits, the app goes on with the lists as changed, and the queue is
 * sent later: before the lists are read again, with the next change, or by a timer.
 *
 * The rules when changes meet:
 * - One row per title. A later change of the same title is merged into its row, field by field, the later value wins;
 *   the row keeps its place in the order.
 * - Rows are sent in the order they were made, the user's own changes before what an import or the upload of the local
 *   lists brought (`offer`). The first one AniList cannot be asked for stops the run.
 * - An offer never makes an entry worse: it is held against the service's entry when it is sent, and only what is
 *   better there is set (list-import/better.ts). Offers use at most BACKLOG_A_MINUTE of AniList's 30 requests a minute,
 *   so that an episode just watched still gets through.
 * - A run that stopped at the rate limit goes on when the limit lets it; only failures make the pause longer.
 * - Removing after changing leaves the removal only. Changing after removing sends the removal first, then the change,
 *   so nothing of the old entry stays.
 * - Progress never shrinks by accident. A change that waited is held against AniList's entry first: when AniList is
 *   further than the change and not where the change started from (watched on another device meanwhile), the progress
 *   is not sent, nor a status that only followed from it. A change sent at once is the user's wish as it is, as with
 *   the server (recorded: marking episode 2 of an entry at 7 sets 2).
 * - What the app writes by itself (`auto`) is always held against AniList's entry, also when it is sent at once: this
 *   device's list may be hours old. With AniList as far or further nothing is written and the list takes AniList's entry.
 * - AniList refuses a change (a status of 400 to 499, but not 429, 401 or 403): the change is dropped, the entry is read
 *   again from AniList and the user is told. A 403 mostly means AniList or its protection turns everything away for a
 *   while: the change stays like with a 5xx; only one that is still refused after a day, while AniList answers for the
 *   same title otherwise, is dropped. AniList cannot be asked (network, 5xx, rate limit): the change stays and is tried
 *   again. AniList turns the sign-in away (401, an expired or revoked token, client.ts): the change stays, nothing is
 *   retried by the timer, and the app offers to sign in again (anilist-sync.tsx); the new sign-in sends the queue.
 * - A change belongs to the account it was made with. Signed in as someone else, it is dropped, never sent.
 * - A change made while its row is being sent is not lost: the row is taken out only when it still holds what was sent,
 *   otherwise it stays, stays shown and goes out in the next run.
 * - Changes of one title are written one after the other (`forTitle`): each one sees the row and the entry the one
 *   before left, so two made at the same moment (the edit sheet's entry and its rewatches) both stay.
 * - Without an AniList account (the local account: no name, no token) a change is the app's own: it is written into the
 *   core's lists and nothing is queued, since there is nobody to send it to.
 * - While MyAnimeList is the list service (mal/service.ts) the same queue sends to MAL (mal/send.ts) under the same
 *   rules; its rows carry the account `mal:<name>`. A row waits for the service it was made for and is sent only while
 *   that service is the list service; AniList is never changed then (client.ts, ANILIST_LOCKED).
 */

type Json = Record<string, unknown>
type FuzzyDate = { year?: number | null, month?: number | null, day?: number | null }

/** What a change sets on the entry. A date that is null is taken away. */
type Fields = { status?: string, score?: number, progress?: number, repeat?: number, startedAt?: FuzzyDate | null, completedAt?: FuzzyDate | null }

type Change = {
    fields: Fields
    /** The status follows from the progress (an episode was marked as watched); nobody chose it */
    statusByProgress?: boolean
    /** The entry was removed before and that is not sent yet: AniList's entry goes first */
    afterDelete?: boolean
    /** Only the app itself wrote it (the player's progress): never the user's wish to go back */
    auto?: boolean
    /** What an import or the local lists bring: set only where it is better than the entry the service has */
    offer?: Fields
    /** The entry's progress before the first unsent change, null: there was no entry */
    base: { progress: number } | null
}

type Row = typeof anilistChanges.$inferSelect
type Environment = CoreEnvironment
/** Where a change goes: the core's own lists (no account), AniList, or MyAnimeList while it is the list service */
type ListTarget = { service: "local" } | { service: "anilist", account: string } | { service: "mal", account: string }
type Service = "anilist" | "mal"

/** What became of a row in one run of the queue; "signin": kept until the user signs in to AniList again */
export type Outcome = "sent" | "kept" | "signin" | { refused: string }

/** Recorded: DELETE without `mediaId` or `type` */
export const MISSING_PARAMETERS = "missing parameters"
/** Recorded: DELETE for a title that is not in the lists */
export const ENTRY_NOT_FOUND = "list entry not found"
export const NOT_LOGGED_IN = "not logged in to AniList"
/** Told to the user when a change could not be sent now */
export const KEPT_FOR_LATER = "AniList cannot be reached. The change is kept on this device and sent later."
export const MAL_KEPT_FOR_LATER = "MyAnimeList cannot be reached. The change is kept on this device and sent later."
export const NOT_LOGGED_IN_MAL = "not logged in to MyAnimeList"
export const OTHER_ACCOUNT = "the change was made with another AniList account"
export const CHANGES_LOCKED = "this app may only change its test account on AniList, and another one is signed in"
export const CHANGES_UNCHECKED = "this app may only change its test account on AniList, and the account could not be checked"

const STATUSES = ["CURRENT", "PLANNING", "COMPLETED", "DROPPED", "PAUSED", "REPEATING"]
/** The address that makes the server read both list collections again (endpoints.ts, GetAnimeCollection with POST) */
const FIRST_RETRY_MS = 30_000
const LONGEST_RETRY_MS = 300_000
/** The pause before the offers go on when nothing but a change of the user's own came in between */
const SOON_MS = 1_000
const MINUTE_MS = 60_000
/** Requests to AniList for offers within a minute; the rest of its 30 stays free for everything else */
const BACKLOG_A_MINUTE = 24
/** Entries read with one request before their offers are sent: with the read itself one minute's share */
const READ_TOGETHER = BACKLOG_A_MINUTE - 1
/** So long the entries read together count as what AniList has */
const READ_VALID_MS = 30_000

const dateFields = "{ year month day }"
const VIEWER_ENTRIES = `query ViewerEntries($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids) { id mediaListEntry { id score(format: POINT_100) progress status repeat private startedAt ${dateFields} completedAt ${dateFields} updatedAt createdAt } } } }`

function record(value: unknown): Json {
    return typeof value === "object" && value !== null ? value as Json : {}
}

function wholeNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value)
}

function dateOf(value: unknown): FuzzyDate | null {
    const { year, month, day } = record(value) as FuzzyDate
    if (!wholeNumber(year)) return null
    return { year, month: wholeNumber(month) ? month : null, day: wholeNumber(day) ? day : null }
}

/** What a change sets on the entry `there` is: its own fields, and of an offer what is better */
function fieldsOn(there: Json | null, change: Pick<Change, "fields" | "offer">): Fields {
    const { fields, offer } = change
    if (!offer) return { ...fields }
    const before = there || Object.keys(fields).length > 0 ? stateOf({ ...there, ...fields }) : null
    return { ...fields, ...better(offer, before) }
}

const hasOwnFields = (change: Change) => Object.keys(change.fields).length > 0
const isOffer = (row: Row) => row.action === "save" && !!(row.change as Change).offer && !hasOwnFields(row.change as Change)

function today(now: number): FuzzyDate {
    const date = new Date(now)
    return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }
}

const kindOf = (type: unknown): ListKind => (type === "manga" ? "MANGA" : "ANIME")

/**
 * The entry as it will stand once AniList took the change, as far as that can be known without asking: the fields set,
 * and the two dates AniList fills in by itself (recorded: a first progress starts the entry today, reaching the end
 * completes it today; an edit sets or clears both dates itself). `fillDates` false (a list import to the local account):
 * only the dates the change brings.
 */
export function entryAfter(current: Json | null, mediaId: number, change: Pick<Change, "fields" | "statusByProgress" | "afterDelete">, now: number, fillDates = true): Json {
    const { fields } = change
    const seconds = Math.floor(now / 1000)
    const before = change.afterDelete ? null : current
    // AniList's number of a new entry is not known before it answers; until then one of the core's own, below zero
    const entry: Json = before ? { ...before } : { id: -mediaId, score: 0, progress: 0, status: "CURRENT", repeat: 0, private: false, startedAt: {}, completedAt: {}, updatedAt: seconds, createdAt: seconds }
    if (fields.status !== undefined) entry.status = fields.status
    if (fields.score !== undefined) entry.score = fields.score
    if (fields.progress !== undefined) entry.progress = fields.progress
    if (fields.repeat !== undefined) entry.repeat = fields.repeat
    if ("startedAt" in fields) entry.startedAt = fields.startedAt ?? {}
    else if (fillDates && !before && change.statusByProgress && entry.status === "CURRENT") entry.startedAt = today(now)
    if ("completedAt" in fields) entry.completedAt = fields.completedAt ?? {}
    else if (fillDates && entry.status === "COMPLETED" && before?.status !== "COMPLETED" && !wholeNumber(record(entry.completedAt).year)) entry.completedAt = today(now)
    entry.updatedAt = seconds
    return withoutEmpty(entry) as Json
}

/* ---- The queue ---- */

async function accountName(database: CoreDatabase): Promise<string> {
    const rows = await inOrder(database, () => database.select({ username: account.username }).from(account).where(eq(account.id, 1)))
    if (!rows[0]?.username) throw new CoreError(NOT_LOGGED_IN, 500)
    return rows[0].username
}

/** The list service a change goes to now, with the account its row belongs to */
async function listTarget(environment: Environment): Promise<ListTarget> {
    const mal = await malStateOf(environment)
    if (mal?.listService === "mal") {
        if (!mal.username) throw new CoreError(NOT_LOGGED_IN_MAL, 500)
        return { service: "mal", account: malAccountOf(mal.username) }
    }
    if (await withoutAnilistAccount(environment)) return { service: "local" }
    return { service: "anilist", account: await accountName(await environment.database()) }
}

/** The service of the account the lists belong to; null without one (lists on this device only, or MAL signed out) */
export async function listAccountService(environment: Environment): Promise<Service | null> {
    try {
        const target = await listTarget(environment)
        return target.service === "local" ? null : target.service
    }
    catch (error) {
        if (error instanceof CoreError) return null
        throw error
    }
}

const serviceOfRow = (row: Row): Service => (row.account.startsWith("mal:") ? "mal" : "anilist")
const serviceName = (service: Service) => (service === "mal" ? "MyAnimeList" : "AniList")

function waitingRows(database: CoreDatabase): Promise<Row[]> {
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
function forTitle<T>(database: CoreDatabase, kind: ListKind, mediaId: number, work: () => Promise<T>): Promise<T> {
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

function dropRow(database: CoreDatabase, id: number): Promise<unknown> {
    return inOrder(database, () => database.delete(anilistChanges).where(eq(anilistChanges.id, id)))
}

/** Takes a row out after it was sent or refused, unless a newer change was merged into it meanwhile. True: taken out. */
function dropIfUnchanged(environment: Environment, database: CoreDatabase, row: Row, base?: Change["base"]): Promise<boolean> {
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
async function showRow(environment: Environment, database: CoreDatabase, row: Row): Promise<void> {
    const kind = row.kind as ListKind
    if (row.action === "delete") return removeEntry(database, kind, row.mediaId)
    const current = await storedEntry(database, kind, row.mediaId)
    const change = row.change as Change
    const fields = fieldsOn(change.afterDelete ? null : current, change)
    if (current && Object.keys(fields).length === 0) return
    await showEntry(environment, database, kind, row.mediaId, entryAfter(current, row.mediaId, { ...change, fields }, row.changedAt), current !== null)
}

/** The same for the change that waits for this title now, if one still does */
function showWaiting(environment: Environment, database: CoreDatabase, kind: ListKind, mediaId: number): Promise<void> {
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
async function titleFor(environment: Environment, database: CoreDatabase, kind: ListKind, mediaId: number, ask: boolean): Promise<Json | null> {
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
async function showEntry(environment: Environment, database: CoreDatabase, kind: ListKind, mediaId: number, entry: Json, known: boolean, ask = false): Promise<boolean> {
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
export async function keepLocalListsAside(environment: Environment): Promise<void> {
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
 * POST /api/v1/local/sync-simulated-to-anilist: every entry of the local lists put aside at sign-in goes into the queue
 * as an offer to the signed-in account (status, score, progress, rewatches, dates) and the queue is sent. What AniList
 * cannot take now waits in the queue like any change; the lists put aside are then forgotten.
 */
export async function uploadLocalLists(_request: CoreRequest, environment: Environment): Promise<boolean> {
    const target = await listTarget(environment)
    if (target.service !== "anilist") throw new CoreError(NOT_LOGGED_IN, 500)
    await mayChange(environment)
    const database = await environment.database()
    const kinds = new Set<ListKind>()
    for (const kind of ["ANIME", "MANGA"] as ListKind[]) {
        const kept = await storedAnswer(database, LOCAL_LISTS_QUESTION(kind)) as ListCollection | null
        for (const list of kept?.MediaListCollection?.lists ?? []) {
            for (const entry of list.entries ?? []) {
                const mediaId = record(entry.media).id
                if (!wholeNumber(mediaId)) continue
                const fields: Fields = {}
                if (typeof entry.status === "string" && STATUSES.includes(entry.status)) fields.status = entry.status
                if (typeof entry.score === "number") fields.score = entry.score
                if (wholeNumber(entry.progress)) fields.progress = entry.progress
                if (wholeNumber(entry.repeat)) fields.repeat = entry.repeat
                const startedAt = dateOf(entry.startedAt)
                if (startedAt) fields.startedAt = startedAt
                const completedAt = dateOf(entry.completedAt)
                if (completedAt) fields.completedAt = completedAt
                await enqueue(environment, kind, mediaId, "save", fields, false, target.account, { offer: true })
                kinds.add(kind)
            }
        }
    }
    if (kinds.size === 0) throw new CoreError("there are no local lists to upload", 400)
    await sendWaitingChanges(environment)
    for (const kind of kinds) await inOrder(database, () => database.delete(anilistAnswers).where(eq(anilistAnswers.question, LOCAL_LISTS_QUESTION(kind))))
    await tellEveryone(environment, kinds)
    return true
}

export type AnilistSyncState = { waiting: number, reachable: boolean, localAccount: boolean, signInExpired: boolean }

/** What the app's sync hint shows: changes waiting, whether AniList answers (cache-only.ts) and takes the sign-in (client.ts) */
export async function anilistSyncState(environment: Pick<CoreEnvironment, "database" | "secret">): Promise<AnilistSyncState> {
    const localAccount = await withoutAnilistAccount(environment)
    return { waiting: await waitingChanges(environment), reachable: !sharedCacheOnly.failed, localAccount, signInExpired: !localAccount && sharedSignIn.rejected }
}

/**
 * Writes a change into the queue, merged into the row of its title when one waits, and shows it in the core's lists.
 * Returns the row's number and whether the row is this change alone; null when there is nothing to change (the app's own
 * progress, and the entry got as far meanwhile).
 */
async function enqueue(environment: Environment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, user: string, way: { auto?: boolean, offer?: boolean } = {}): Promise<{ id: number, alone: boolean } | null> {
    const database = await environment.database()
    return forTitle(database, kind, mediaId, () => enqueueInLine(environment, database, kind, mediaId, action, fields, statusByProgress, user, way))
}

async function enqueueInLine(environment: Environment, database: CoreDatabase, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, user: string, { auto = false, offer = false }: { auto?: boolean, offer?: boolean }): Promise<{ id: number, alone: boolean } | null> {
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

/* ---- The guard ---- */

/** The account a token was last found to belong to. Kept in memory only, for as long as the token is the same. */
let checked: { token: string, id: number } | null = null

/**
 * The host can name the one account the core may change (`onlyAccount`: the throw-away app names its test account, so
 * that a wrong sign-in can never change a real one). Then the token's account is asked of AniList before anything is
 * sent, and anything but that account, or no answer, stops the change before it is queued.
 */
async function mayChange(environment: Environment): Promise<void> {
    const only = environment.onlyAccount?.() ?? null
    if (only === null) return
    const token = await environment.secret(ACCOUNT_TOKEN_SECRET)
    if (!token) throw new CoreError(NOT_LOGGED_IN, 500)
    if (checked?.token !== token) {
        let id: unknown
        try {
            id = record((await askAnilist(clientFor(environment), VIEWER_ID, {})).Viewer).id
        }
        catch (error) {
            if (!(error instanceof AnilistFailure)) throw error
        }
        if (!wholeNumber(id)) throw new CoreError(CHANGES_UNCHECKED, 403)
        checked = { token, id }
    }
    if (checked.id !== only) throw new CoreError(CHANGES_LOCKED, 403)
}

/* ---- Sending ---- */

async function entryOnAnilist(environment: Environment, mediaId: number): Promise<Json | null> {
    const media = record((await askAnilist(clientFor(environment), VIEWER_ENTRY, { id: mediaId })).Media)
    return typeof media.mediaListEntry === "object" && media.mediaListEntry !== null ? media.mediaListEntry as Json : null
}

/** The user's entries of several titles, asked with one request; a title AniList does not name is missing */
async function entriesOnAnilist(environment: Environment, mediaIds: number[]): Promise<Map<number, Json | null>> {
    const page = record((await askAnilist(clientFor(environment), VIEWER_ENTRIES, { ids: mediaIds })).Page)
    const entries = new Map<number, Json | null>()
    for (const media of (Array.isArray(page.media) ? page.media : []).map(record)) {
        if (wholeNumber(media.id)) entries.set(media.id, typeof media.mediaListEntry === "object" && media.mediaListEntry !== null ? media.mediaListEntry as Json : null)
    }
    return entries
}

/** The user's entry on the service, in AniList's form; null: none (MAL: also a title MAL does not have) */
async function entryThere(environment: Environment, service: Service, kind: ListKind, mediaId: number): Promise<Json | null> {
    if (service === "anilist") return entryOnAnilist(environment, mediaId)
    const read = await readMalEntry(environment, mediaId, kind)
    return read?.entry ? read.entry as unknown as Json : null
}

/**
 * Sends one row to its service. `late`: the change waited, so it is held against the service's entry first, as the
 * app's own and offers always are (`read`: that entry, when it was read just now). Returns the progress the service has now (null: no entry). Throws AnilistFailure or MalFailure.
 */
async function sendRow(environment: Environment, database: CoreDatabase, row: Row, late: boolean, service: Service, read?: Json | null): Promise<Change["base"]> {
    const client = clientFor(environment)
    const kind = row.kind as ListKind
    const change = row.change as Change
    if (row.action === "delete" || change.afterDelete) {
        // MAL removes by its number of the title (404: removed already, send.ts)
        if (service === "mal") await sendToMal(environment, { kind, mediaId: row.mediaId, action: "delete", fields: {} })
        else {
            // the entry's number is AniList's to say; removed elsewhere meanwhile, there is nothing left to remove
            const there = await entryOnAnilist(environment, row.mediaId)
            if (wholeNumber(there?.id)) await changeAnilist(client, DELETE_ENTRY, { id: there.id })
        }
        if (row.action === "delete") {
            await removeEntry(database, kind, row.mediaId)
            return null
        }
    }

    let fields = { ...change.fields }
    let known = change.base
    const guarded = (late || change.auto) && !change.afterDelete && wholeNumber(fields.progress)
    const there = guarded || (change.offer && !change.afterDelete)
        ? read !== undefined ? read : await entryThere(environment, service, kind, row.mediaId) : null
    const theirs = wholeNumber(there?.progress) ? there.progress : null
    if (theirs !== null) known = { progress: theirs }
    if (guarded && wholeNumber(fields.progress)) {
        const further = theirs !== null && (change.auto ? theirs >= fields.progress : theirs > fields.progress && theirs !== (change.base?.progress ?? 0))
        if (there && further) {
            delete fields.progress
            if (change.statusByProgress) delete fields.status
            // of the app's own nothing is left to say: its dates (MAL) only followed from the progress
            if (change.auto) fields = {}
        }
        // "current" came from this device's list: a rewatch or a completed entry on the service stays one
        else if (change.auto && fields.status === "CURRENT" && (there?.status === "REPEATING" || there?.status === "COMPLETED")) delete fields.status
    }
    fields = fieldsOn(there, { fields, offer: change.offer })
    if (there && Object.keys(fields).length === 0) {
        // an offer asks nothing more for a title the lists do not know: a big import would double its requests
        await showEntry(environment, database, kind, row.mediaId, withoutEmpty(there) as Json, false, !change.offer)
        return known
    }
    if (fields.progress !== undefined) known = { progress: fields.progress }

    if (service === "mal") {
        // MAL answers with the entry as it stands now (list_status); a title not in the lists yet gets its title from AniList
        const sent = await sendToMal(environment, { kind, mediaId: row.mediaId, action: "save", fields })
        if (sent.entry) await showEntry(environment, database, kind, row.mediaId, withoutEmpty(sent.entry) as Json, false, true)
        return known
    }

    const variables: Json = { mediaId: row.mediaId }
    if (fields.status !== undefined) variables.status = fields.status
    if (fields.score !== undefined) variables.scoreRaw = fields.score
    if (fields.progress !== undefined) variables.progress = fields.progress
    if (fields.repeat !== undefined) variables.repeat = fields.repeat
    // a date with nothing in it takes the date away; a variable that is not sent leaves the field as it is
    if ("startedAt" in fields) variables.startedAt = fields.startedAt ?? { year: null, month: null, day: null }
    if ("completedAt" in fields) variables.completedAt = fields.completedAt ?? { year: null, month: null, day: null }
    const saved = (await changeAnilist(client, saveEntryMutation(kind), variables)).SaveMediaListEntry
    if (typeof saved !== "object" || saved === null) return known
    const { media, ...entry } = saved as Json
    await putEntry(database, kind, row.mediaId, withoutEmpty(entry) as Json, environment.now(), media ? withoutEmpty(media) as Json : undefined)
    return known
}

/** After a change the service refused: the lists show the service's entry again */
async function entryFromService(environment: Environment, database: CoreDatabase, service: Service, kind: ListKind, mediaId: number): Promise<void> {
    const there = await entryThere(environment, service, kind, mediaId)
    if (there) await putEntry(database, kind, mediaId, withoutEmpty(there) as Json, environment.now())
    else await removeEntry(database, kind, mediaId)
}

/**
 * What the server does after a change (recorded): it reads its lists again and tells every client, which makes the
 * screens read theirs again. Here the server is asked to read again (its pages of single titles and the library come
 * from its own lists), then the same event goes out.
 */
async function tellEveryone(environment: Environment, kinds: Set<ListKind>): Promise<void> {
    if (kinds.has("ANIME")) emitCoreEvent("refreshed-anilist-anime-collection", null)
    if (kinds.has("MANGA")) emitCoreEvent("refreshed-anilist-manga-collection", null)
}

let running: Promise<unknown> = Promise.resolve()
let retry: ReturnType<typeof setTimeout> | null = null
let retryDelay = FIRST_RETRY_MS

/** `wait`: known to be long enough (the rate limit), so it replaces a planned try and does not count as a failure */
function tryAgainLater(environment: Environment, wait: number | null = null) {
    if (retry && wait === null) return
    if (retry) clearTimeout(retry)
    retry = setTimeout(() => {
        retry = null
        const send = () => sendWaitingChanges(environment).catch(() => undefined)
        void (environment.unasked ? environment.unasked("sending the changes that waited", send) : send())
    }, wait ?? retryDelay)
    if (wait === null) retryDelay = Math.min(retryDelay * 2, LONGEST_RETRY_MS)
}

function noRetryNeeded() {
    if (retry) clearTimeout(retry)
    retry = null
    retryDelay = FIRST_RETRY_MS
}

/** When offers asked AniList, within the last minute */
let backlogAsked: number[] = []
/** Changes of the user's own that wait for the run before them */
let urgent = 0

/** The environment offers are sent with: its requests to AniList are counted */
function countedForBacklog(environment: Environment): Environment {
    return {
        ...environment,
        fetch: (url, init) => {
            if (url.startsWith(ANILIST_URL)) backlogAsked.push(environment.now())
            return environment.fetch(url, init)
        },
    }
}

/** How long offers have to wait: 0, or until the whole share of a minute is free again */
function backlogWait(now: number): number {
    backlogAsked = backlogAsked.filter(at => at <= now && now - at < MINUTE_MS)
    return backlogAsked.length < BACKLOG_A_MINUTE ? 0 : Math.max(...backlogAsked) + MINUTE_MS - now
}

/** How long AniList's rate limit lasts; null: longer than its minute */
async function limitWait(environment: Environment): Promise<number | null> {
    let wait = 0
    const soon = await waitForRateLimit({ ...clientFor(environment), sleep: async ms => void (wait = ms) })
    return soon ? Math.max(wait, SOON_MS) : null
}

/** For tests: as after a new start of the app */
export function forgetChanges() {
    noRetryNeeded()
    backlogAsked = []
    urgent = 0
    checked = null
    running = Promise.resolve()
    sharedSignIn.rejected = false
    forgetMalSending()
}

/** Turned away, too slow, locked, too early or too many requests: says nothing about the change itself */
const NOT_ABOUT_THE_CHANGE = [403, 408, 420, 423, 425, 429]

/** What a failure of a row means: wait for a sign-in, refused (dropped), MAL lost the title (dropped), or try later */
function failedAs(error: unknown): "signin" | "refused" | "gone" | "later" {
    if (error instanceof AnilistFailure) {
        if (error.status === 401) return "signin"
        return error.status >= 400 && error.status < 500 && !NOT_ABOUT_THE_CHANGE.includes(error.status) ? "refused" : "later"
    }
    if (error instanceof MalFailure) {
        if (error.kind === "signedOut") return "signin"
        if (error.kind === "notFound") return "gone"
        return error.kind === "refused" && !NOT_ABOUT_THE_CHANGE.includes(error.status) ? "refused" : "later"
    }
    // anything unexpected: the change stays, and the run still plans its next try
    return "later"
}

/** After this many failed tries a change that alone breaks the service no longer holds back the ones after it */
const TRIES_BEFORE_PASSED = 3

/** A change answered with 403 is given up after this many tries and this long, and only while the service answers otherwise */
const TRIES_BEFORE_FORBIDDEN = 10
const FORBIDDEN_AFTER_MS = 86_400_000

const forbidden = (error: unknown) => (error instanceof AnilistFailure || error instanceof MalFailure) && error.status === 403

/** Whether a 403 means this change and not the moment: refused for a day, while the service answers for the same title */
async function forbiddenForGood(environment: Environment, service: Service, row: Row, error: unknown): Promise<boolean> {
    if (!forbidden(error) || row.attempts + 1 < TRIES_BEFORE_FORBIDDEN || environment.now() - row.createdAt < FORBIDDEN_AFTER_MS) return false
    return entryThere(environment, service, row.kind as ListKind, row.mediaId).then(() => true, () => false)
}

/** The service answered, but not for this change (an error of its own, a 403); 503 is a service that can't be reached (client.ts) */
function failsOnItsOwn(error: unknown): boolean {
    if (!(error instanceof AnilistFailure) && !(error instanceof MalFailure)) return true
    return forbidden(error) || (typeof error.status === "number" && error.status >= 500 && error.status !== 503)
}

async function sendAll(environment: Environment, direct: number | null, ownOnly: boolean): Promise<Map<number, Outcome>> {
    const outcomes = new Map<number, Outcome>()
    const database = await environment.database()
    const rows = await waitingRows(database)
    if (rows.length === 0) return outcomes
    for (const row of rows) outcomes.set(row.id, "kept")
    let target: ListTarget
    try {
        target = await listTarget(environment)
        if (target.service === "anilist") await mayChange(environment)
    }
    catch (error) {
        // locked or signed out: nothing is sent and nothing is lost
        if (!(error instanceof CoreError)) throw error
        return outcomes
    }
    if (target.service === "local") return outcomes
    const { service, account: user } = target

    const told = new Set<ListKind>()
    let stopped = false
    let signedOut = false
    /** How long the rate limit lasts when it stopped the run */
    let wait: number | null = null
    const offers = rows.filter(isOffer)
    const counted = countedForBacklog(environment)
    let read = new Map<number, Json | null | undefined>()
    let readAt = 0

    /** The entry an offer is held against: read for the next ones along with it; undefined: to be asked alone */
    const entryRead = async (row: Row): Promise<Json | null | undefined> => {
        if (service !== "anilist" || (row.change as Change).afterDelete) return undefined
        if (!read.has(row.mediaId) || environment.now() - readAt > READ_VALID_MS) {
            const next = offers.slice(offers.indexOf(row))
                .filter(item => item.kind === row.kind && item.account === user && !(item.change as Change).afterDelete).slice(0, READ_TOGETHER)
            if (next.length < 2) return undefined
            let entries = new Map<number, Json | null>()
            try {
                entries = await entriesOnAnilist(counted, next.map(item => item.mediaId))
            }
            catch (error) {
                // refused as a whole says nothing about this title
                if (failedAs(error) !== "refused") throw error
            }
            read = new Map(next.map(item => [item.mediaId, entries.get(item.mediaId)]))
            readAt = environment.now()
        }
        return read.get(row.mediaId)
    }

    for (const row of ownOnly ? rows.filter(item => !isOffer(item)) : [...rows.filter(item => !isOffer(item)), ...offers]) {
        const kind = row.kind as ListKind
        // a row of the other service waits for it (switching the service sends or drops it: mal/service.ts)
        if (serviceOfRow(row) !== service) continue
        if (row.account !== user) {
            await dropRow(database, row.id)
            outcomes.set(row.id, { refused: OTHER_ACCOUNT })
            continue
        }
        const offer = isOffer(row)
        if (offer) {
            const pause = urgent > 0 ? SOON_MS : backlogWait(environment.now())
            if (pause > 0) {
                stopped = true
                wait = Math.max(pause, SOON_MS)
                break
            }
        }
        try {
            const base = await sendRow(offer ? counted : environment, database, row, row.id !== direct || row.attempts > 0, service, offer ? await entryRead(row) : undefined)
            // before the row is gone: lists read before the service had the change are not taken any more (anilist.ts)
            listsChanged(database, kind)
            await dropIfUnchanged(environment, database, row, base)
            outcomes.set(row.id, "sent")
            // recorded: the number of rewatches alone is followed by no event
            if (row.action === "delete" || Object.keys((row.change as Change).fields).join() !== "repeat") told.add(kind)
        }
        catch (error) {
            const failed = await forbiddenForGood(environment, service, row, error) ? "refused" : failedAs(error)
            const message = (error as Error).message
            if (failed === "signin") {
                // the sign-in is turned away (or no token is left): this row and all after it wait for the next sign-in
                // (MAL: client.ts marks the account as signed out, mal/auth.ts sends the queue after the new sign-in)
                if (service === "anilist") signInAccepted(false)
                await inOrder(database, () => database.update(anilistChanges).set({ attempts: row.attempts + 1, lastError: message }).where(eq(anilistChanges.id, row.id)))
                outcomes.set(row.id, "signin")
                signedOut = true
                break
            }
            if (failed === "refused" || failed === "gone") {
                listsChanged(database, kind)
                await dropIfUnchanged(environment, database, row)
                // MAL no longer knows the title: its number is forgotten and it leaves the lists
                if (failed === "gone") {
                    await forgetMalNumber(environment, row.mediaId, kind)
                    await removeEntry(database, kind, row.mediaId)
                }
                else await entryFromService(environment, database, service, kind, row.mediaId).catch(() => undefined)
                await showWaiting(environment, database, kind, row.mediaId)
                const reason = failed === "gone" ? GONE_FROM_MAL : message
                outcomes.set(row.id, { refused: reason })
                told.add(kind)
                if (row.id !== direct) emitCoreEvent("error-toast", `${serviceName(service)} did not take a change that waited: ${reason}`)
                continue
            }
            await inOrder(database, () => database.update(anilistChanges).set({ attempts: row.attempts + 1, lastError: message }).where(eq(anilistChanges.id, row.id)))
            stopped = true
            // each title has one row, so the next ones don't depend on this one
            if (row.attempts >= TRIES_BEFORE_PASSED && failsOnItsOwn(error)) continue
            if (error instanceof AnilistFailure && error.status === 429) wait = await limitWait(environment)
            break
        }
    }
    if (told.size > 0) await tellEveryone(environment, told)
    const results = [...outcomes.values()]
    const sentCount = results.filter(outcome => outcome === "sent").length
    if (sentCount > 0) retryDelay = FIRST_RETRY_MS
    if (stopped) tryAgainLater(environment, wait)
    else if (!signedOut && ownOnly && offers.some(row => serviceOfRow(row) === service && row.account === user)) {
        if (!retry || sentCount > 0) tryAgainLater(environment, Math.max(SOON_MS, backlogWait(environment.now())))
    }
    else noRetryNeeded()
    // counts only: which titles and what was changed is the user's
    console.log(`[Core] info changes for ${serviceName(service)}: ${sentCount} sent, ${results.filter(outcome => typeof outcome === "object").length} dropped, ${results.filter(outcome => outcome === "kept" || outcome === "signin").length} waiting`)
    if (service === "anilist") anilistStateChanged(sentCount)
    return outcomes
}

/**
 * Sends what waits, in order, one run at a time. `direct` is the row of a change made just now: it goes out as it is.
 * Never fails because AniList does; what could not be sent stays and is tried again. `ownOnly`: a change the app waits
 * for; offers are left for the next run, and one that is sending them stops for it.
 */
export function sendWaitingChanges(environment: Environment, direct: number | null = null, ownOnly = false): Promise<Map<number, Outcome>> {
    if (ownOnly) urgent++
    const run = running.then(() => {
        if (ownOnly) urgent = Math.max(0, urgent - 1)
        return sendAll(environment, direct, ownOnly)
    })
    running = run.catch(() => undefined)
    return run
}

/**
 * The lists just read, with the changes that still wait on top: reading the lists replaces what was kept, and a change
 * AniList has not seen must not disappear from the app by that.
 */
export async function listsWithWaitingChanges(environment: Environment, kind: ListKind, read: ListCollection): Promise<ListCollection> {
    const database = await environment.database()
    const rows = (await waitingRows(database)).filter(row => row.kind === kind)
    if (rows.length === 0) return read
    for (const row of rows) await showWaiting(environment, database, kind, row.mediaId)
    return (await storedCollection(database, kind)) ?? read
}

/** A date of an entry as the server's page of a title carries it (recorded: "2026-11-01T00:00:00Z") */
function dayText(value: unknown): string | undefined {
    const { year, month, day } = record(value) as FuzzyDate
    if (!wholeNumber(year)) return undefined
    const two = (part: number | null | undefined) => String(part || 1).padStart(2, "0")
    return `${String(year).padStart(4, "0")}-${two(month)}-${two(day)}T00:00:00Z`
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

/** A list entry as an anime page carries it (recorded form: no field for 0 or for no date) */
export function listDataOf(entry: Json): Json {
    const listData = {
        progress: entry.progress || undefined,
        score: entry.score || undefined,
        status: entry.status,
        repeat: entry.repeat || undefined,
        startedAt: dayText(entry.startedAt),
        completedAt: dayText(entry.completedAt),
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
    }
    return JSON.parse(JSON.stringify(listData)) as Json
}

/* ---- The interfaces ---- */

/**
 * The dates AniList fills in on a status change, for the local account (nobody else does it there): a change to
 * COMPLETED without a completion date completes it today, a change to CURRENT without a start date starts it today.
 * A date the entry has or the change brings is never replaced.
 */
export function localEntryDates(current: Json | null, fields: Fields, now: number): Fields {
    const before = current?.status
    const status = fields.status ?? before
    if (status === before) return fields
    const hasDate = (field: "startedAt" | "completedAt") => !!dateOf(fields[field]) || !!dateOf(current?.[field])
    if (status === "COMPLETED" && !hasDate("completedAt")) return { ...fields, completedAt: today(now) }
    if (status === "CURRENT" && !hasDate("startedAt")) return { ...fields, startedAt: today(now) }
    return fields
}

/** The local account's change: into the core's lists only, nothing to send */
async function changeLocally(environment: Environment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, imported: boolean): Promise<boolean> {
    const database = await environment.database()
    const now = environment.now()
    await localCollection(database, kind, now)
    await forTitle(database, kind, mediaId, async () => {
        if (action === "delete") return removeEntry(database, kind, mediaId)
        const current = await storedEntry(database, kind, mediaId)
        // an import brings only the file's dates: hundreds of titles "completed today" would be wrong
        const dated = imported ? better(fields, current ? stateOf(current) : null) : localEntryDates(current, fields, now)
        if (current && Object.keys(dated).length === 0) return
        const shown = await showEntry(environment, database, kind, mediaId, entryAfter(current, mediaId, { fields: dated, statusByProgress }, now, !imported), current !== null, true)
        if (!shown) throw new CoreError("this title is not known on this device yet; open it once with a network", 500)
    })
    await tellEveryone(environment, new Set([kind]))
    return true
}

/** How a change came: `auto` the app wrote it by itself (the player's progress), `imported` a list import brought it */
type ChangeWay = { auto?: boolean, imported?: boolean }

async function change(environment: Environment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, auto = false): Promise<boolean> {
    await changeEntry(environment, kind, mediaId, action, fields, statusByProgress, { auto })
    return true
}

/**
 * "waiting" when the change stays in the queue for later. On MAL a title without a MAL number takes no change: the
 * user's own change is refused (422), the app's own is let go, with one word per title and start of the app. An
 * imported change fills in no dates and shows no "kept for later" (the import counts the waiting ones itself).
 */
async function changeEntry(environment: Environment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, way: ChangeWay): Promise<"done" | "waiting"> {
    const { auto = false, imported = false } = way
    const target = await listTarget(environment)
    if (target.service === "local") {
        await changeLocally(environment, kind, mediaId, action, fields, statusByProgress, imported)
        return "done"
    }
    if (target.service === "anilist") await mayChange(environment)
    else {
        let malId: number | null | undefined
        try {
            malId = await malNumberOf(environment, mediaId, kind)
        }
        catch (error) {
            // AniList cannot say the number now: the change waits like any other
            if (!(error instanceof MalFailure)) throw error
        }
        if (malId === null) {
            if (!auto) throw new CoreError(NOT_ON_MAL, 422)
            if (firstNotOnMal(kind, mediaId)) emitCoreEvent("info-toast", NOT_ON_MAL)
            return "done"
        }
        // MAL fills in no dates by itself: the core does, as for the local account
        if (action === "save" && !imported) fields = localEntryDates(await storedEntry(await environment.database(), kind, mediaId), fields, environment.now())
    }
    const queued = await enqueue(environment, kind, mediaId, action, fields, statusByProgress, target.account, { auto, offer: imported })
    if (!queued) return "done"
    const { id, alone } = queued
    // the next try is planned already: a title more does not start one of its own
    if (imported && retry) return "waiting"
    const outcomes = await sendWaitingChanges(environment, alone ? id : null, !imported)
    const outcome = outcomes.get(id)
    if (typeof outcome === "object") throw new CoreError(outcome.refused, target.service === "mal" && outcome.refused === NOT_ON_MAL ? 422 : 500)
    // waiting for a new sign-in: the app's sync service says so, with a way to sign in (anilist-sync.tsx)
    const forSignIn = target.service === "mal" ? [...outcomes.values()].includes("signin") : sharedSignIn.rejected
    if (outcome === "kept" && !forSignIn && !imported) emitCoreEvent("info-toast", target.service === "mal" ? MAL_KEPT_FOR_LATER : KEPT_FOR_LATER)
    // no outcome: the run of another change of this title took it along
    return outcome === "sent" || outcome === undefined ? "done" : "waiting"
}

/**
 * POST /api/v1/anilist/list-entry: the entry as the app's sheet has it. Status, score, progress and both dates are
 * set; a date the request leaves out is taken away (recorded). Score and progress must be there, in AniList's words.
 */
export async function editListEntry(request: CoreRequest, environment: Environment): Promise<boolean> {
    const body = record(request.body)
    const reasons: string[] = []
    if (!wholeNumber(body.score)) reasons.push("The score raw must be an integer.")
    if (!wholeNumber(body.progress)) reasons.push("The progress must be an integer.")
    if (!wholeNumber(body.mediaId) || body.mediaId <= 0) reasons.push("The selected media id is invalid.")
    if (body.status !== undefined && body.status !== null && !STATUSES.includes(body.status as string)) reasons.push("The selected status is invalid.")
    if (reasons.length > 0) throw new CoreError(reasons.join(" "), 500)
    const fields: Fields = {
        ...(typeof body.status === "string" ? { status: body.status } : {}),
        score: body.score as number,
        progress: body.progress as number,
        startedAt: dateOf(body.startedAt),
        completedAt: dateOf(body.completedAt),
    }
    return change(environment, kindOf(body.type), body.mediaId as number, "save", fields, false)
}

/** DELETE /api/v1/anilist/list-entry */
export async function deleteListEntry(request: CoreRequest, environment: Environment): Promise<boolean> {
    const body = record(request.body)
    if (!wholeNumber(body.mediaId) || body.mediaId <= 0 || typeof body.type !== "string" || !body.type) throw new CoreError(MISSING_PARAMETERS, 500)
    const kind = kindOf(body.type)
    if (!(await storedEntry(await environment.database(), kind, body.mediaId))) throw new CoreError(ENTRY_NOT_FOUND, 500)
    return change(environment, kind, body.mediaId, "delete", {}, false)
}

/**
 * POST /api/v1/library/anime-entry/update-progress and /api/v1/manga/update-progress: an episode or chapter was marked.
 * The progress is set to it, up or down. The status follows (recorded): the last one completes the entry, a rewatch
 * stays a rewatch, everything else becomes "current"; a title not in the lists gets an entry.
 * What the app writes by itself (`auto: true`: the player's 80 %, a playlist, the manga reader's auto progress) never
 * lowers the progress and never takes a completed entry back to "current" (4.3.1); only a mark the user sets may.
 * `raise: true`: the user said yes to saving the episode just watched (auto-progress-question.tsx). It only raises, like
 * the app's own, and counts as marked by hand for the tracking services.
 */
export function updateProgressOf(kind: ListKind) {
    return async (request: CoreRequest, environment: CoreEnvironment): Promise<boolean> => {
        const body = record(request.body)
        const progress = kind === "ANIME" ? body.episodeNumber : body.chapterNumber
        const total = kind === "ANIME" ? body.totalEpisodes : body.totalChapters
        // a title of TVmaze (negative id): its progress stays on the device, AniList is never asked (tvmaze/own-shows.ts)
        if (kind === "ANIME" && typeof body.mediaId === "number" && isTvmazeId(body.mediaId)) {
            if (!wholeNumber(progress) || progress < 0) throw new CoreError(MISSING_PARAMETERS, 500)
            if (body.auto === true && await incognitoOn(environment)) throw new CoreError(INCOGNITO_ERROR, 409)
            return setOwnProgress(environment, body.mediaId, progress, body.auto === true)
        }
        if (!wholeNumber(body.mediaId) || body.mediaId <= 0 || !wholeNumber(progress) || progress < 0) throw new CoreError(MISSING_PARAMETERS, 500)
        // incognito mode: only what the app writes by itself stops (`auto: true`: the player's 80 %, a playlist, the manga
        // reader's auto progress); a mark the user sets ("mark as watched", "+1", the list editor) goes through (settings/incognito.ts)
        if (body.auto === true && await incognitoOn(environment)) throw new CoreError(INCOGNITO_ERROR, 409)
        const current = await storedEntry(await environment.database(), kind, body.mediaId)
        const auto = body.auto === true || body.raise === true
        // the app's own update: nothing to do when the entry is there or further (a reader opened without the list's data)
        if (auto && current && progress <= (Number(current.progress) || 0)) return true
        const status = wholeNumber(total) && total > 0 && progress >= total ? "COMPLETED"
            : current?.status === "REPEATING" ? "REPEATING" : auto && current?.status === "COMPLETED" ? "COMPLETED" : "CURRENT"
        const done = await change(environment, kind, body.mediaId, "save", { status, progress }, true, auto)
        // an episode marked by hand as watched also goes to the tracking services when their switch says so (trackers/scrobble.ts)
        if (kind === "ANIME" && (!auto || body.raise === true) && progress > (Number(current?.progress) || 0)) {
            void scrobbleMarked(body.mediaId, progress, environment)
                .catch((error: unknown) => console.log(`[Core] info tracker: marked episode not queued: ${error instanceof Error ? error.message : String(error)}`))
        }
        return done
    }
}

/** The fields a change may set (list-import/apply.ts) */
export type EntryFields = Fields

/**
 * What a list import brings for a title (list-import/apply.ts): only what is better than the entry there is set.
 * It takes the same way as every change: the active account's queue, or the core's lists for the local account.
 */
export function saveImportedEntry(environment: Environment, kind: ListKind, mediaId: number, fields: Fields): Promise<"done" | "waiting"> {
    return changeEntry(environment, kind, mediaId, "save", fields, false, { imported: true })
}

/** POST /api/v1/library/anime-entry/update-repeat: how often the anime was watched again */
export async function updateRepeat(request: CoreRequest, environment: Environment): Promise<boolean> {
    const body = record(request.body)
    if (!wholeNumber(body.mediaId) || body.mediaId <= 0 || !wholeNumber(body.repeat) || body.repeat < 0) throw new CoreError(MISSING_PARAMETERS, 500)
    return change(environment, "ANIME", body.mediaId, "save", { repeat: body.repeat }, false)
}

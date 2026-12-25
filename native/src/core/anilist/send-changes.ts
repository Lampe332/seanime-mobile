// geschrieben nach: Aufzeichnung api-anilist-schreibend vom 13.11.2026 (Fehlertexte, welche Ereignisse der Server nach einer Änderung sendet), der öffentlichen AniList-Doku (SaveMediaListEntry, DeleteMediaListEntry, Media.mediaListEntry) und Plan „Eigener Kern“ Stufe 2b; kein Server-Quelltext

import { eq } from "drizzle-orm"
import { type CoreDatabase, inOrder } from "../database/database"
import { anilistChanges } from "../database/schema"
import { CoreError } from "../errors"
import { emitCoreEvent } from "../events"
import { ACCOUNT_TOKEN_SECRET } from "../move/move"
import type { CoreEnvironment } from "../registry"
import { anilistStateChanged, sharedCacheOnly } from "./cache-only"
import { ANILIST_URL, AnilistFailure, askAnilist, changeAnilist, clientFor, sharedSignIn, signInAccepted, waitForRateLimit } from "./client"
import { DELETE_ENTRY, saveEntryMutation, VIEWER_ENTRY, VIEWER_ID } from "./queries"
import { type ListKind, listsChanged, putEntry, removeEntry, withoutEmpty } from "./store"
import { MalFailure } from "../mal/client"
import { forgetMalNumber, forgetMalSending, GONE_FROM_MAL, readMalEntry, sendToMal } from "../mal/send"
import type { Json } from "../values"
import { type Change, dateFields, fieldsOn, isOffer, record, type Row, wholeNumber } from "./change-fields"
import { dropIfUnchanged, dropRow, type ListTarget, listTarget, NOT_LOGGED_IN, type Service, serviceName, serviceOfRow, showEntry, showWaiting, waitingChanges, waitingRows, withoutAnilistAccount } from "./change-queue"

/** What became of a row in one run of the queue; "signin": kept until the user signs in to AniList again */
type Outcome = "sent" | "kept" | "signin" | { refused: string }

const OTHER_ACCOUNT = "the change was made with another AniList account"
export const CHANGES_LOCKED = "this app may only change its test account on AniList, and another one is signed in"
export const CHANGES_UNCHECKED = "this app may only change its test account on AniList, and the account could not be checked"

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

const VIEWER_ENTRIES = `query ViewerEntries($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids) { id mediaListEntry { id score(format: POINT_100) progress status repeat private startedAt ${dateFields} completedAt ${dateFields} updatedAt createdAt } } } }`

type AnilistSyncState = { waiting: number, reachable: boolean, localAccount: boolean, signInExpired: boolean }

/** What the app's sync hint shows: changes waiting, whether AniList answers (cache-only.ts) and takes the sign-in (client.ts) */
export async function anilistSyncState(environment: Pick<CoreEnvironment, "database" | "secret">): Promise<AnilistSyncState> {
    const localAccount = await withoutAnilistAccount(environment)
    return { waiting: await waitingChanges(environment), reachable: !sharedCacheOnly.failed, localAccount, signInExpired: !localAccount && sharedSignIn.rejected }
}

/** The account a token was last found to belong to. Kept in memory only, for as long as the token is the same. */
let checked: { token: string, id: number } | null = null

/**
 * The host can name the one account the core may change (`onlyAccount`: the throw-away app names its test account, so
 * that a wrong sign-in can never change a real one). Then the token's account is asked of AniList before anything is
 * sent, and anything but that account, or no answer, stops the change before it is queued.
 */
export async function mayChange(environment: CoreEnvironment): Promise<void> {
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

async function entryOnAnilist(environment: CoreEnvironment, mediaId: number): Promise<Json | null> {
    const media = record((await askAnilist(clientFor(environment), VIEWER_ENTRY, { id: mediaId })).Media)
    return typeof media.mediaListEntry === "object" && media.mediaListEntry !== null ? media.mediaListEntry as Json : null
}

/** The user's entries of several titles, asked with one request; a title AniList does not name is missing */
async function entriesOnAnilist(environment: CoreEnvironment, mediaIds: number[]): Promise<Map<number, Json | null>> {
    const page = record((await askAnilist(clientFor(environment), VIEWER_ENTRIES, { ids: mediaIds })).Page)
    const entries = new Map<number, Json | null>()
    for (const media of (Array.isArray(page.media) ? page.media : []).map(record)) {
        if (wholeNumber(media.id)) entries.set(media.id, typeof media.mediaListEntry === "object" && media.mediaListEntry !== null ? media.mediaListEntry as Json : null)
    }
    return entries
}

/** The user's entry on the service, in AniList's form; null: none (MAL: also a title MAL does not have) */
async function entryThere(environment: CoreEnvironment, service: Service, kind: ListKind, mediaId: number): Promise<Json | null> {
    if (service === "anilist") return entryOnAnilist(environment, mediaId)
    const read = await readMalEntry(environment, mediaId, kind)
    return read?.entry ? read.entry as unknown as Json : null
}

/**
 * Sends one row to its service. `late`: the change waited, so it is held against the service's entry first, as the
 * app's own and offers always are (`read`: that entry, when it was read just now). Returns the progress the service has now (null: no entry). Throws AnilistFailure or MalFailure.
 */
async function sendRow(environment: CoreEnvironment, database: CoreDatabase, row: Row, late: boolean, service: Service, read?: Json | null): Promise<Change["base"]> {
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
async function entryFromService(environment: CoreEnvironment, database: CoreDatabase, service: Service, kind: ListKind, mediaId: number): Promise<void> {
    const there = await entryThere(environment, service, kind, mediaId)
    if (there) await putEntry(database, kind, mediaId, withoutEmpty(there) as Json, environment.now())
    else await removeEntry(database, kind, mediaId)
}

/** Every screen reads the changed lists again */
export async function tellEveryone(kinds: Set<ListKind>): Promise<void> {
    if (kinds.has("ANIME")) emitCoreEvent("refreshed-anilist-anime-collection", null)
    if (kinds.has("MANGA")) emitCoreEvent("refreshed-anilist-manga-collection", null)
}

let running: Promise<unknown> = Promise.resolve()
export let retry: ReturnType<typeof setTimeout> | null = null
let retryDelay = FIRST_RETRY_MS

/** `wait`: known to be long enough (the rate limit), so it replaces a planned try and does not count as a failure */
function tryAgainLater(environment: CoreEnvironment, wait: number | null = null) {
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
function countedForBacklog(environment: CoreEnvironment): CoreEnvironment {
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
async function limitWait(environment: CoreEnvironment): Promise<number | null> {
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
async function forbiddenForGood(environment: CoreEnvironment, service: Service, row: Row, error: unknown): Promise<boolean> {
    if (!forbidden(error) || row.attempts + 1 < TRIES_BEFORE_FORBIDDEN || environment.now() - row.createdAt < FORBIDDEN_AFTER_MS) return false
    return entryThere(environment, service, row.kind as ListKind, row.mediaId).then(() => true, () => false)
}

/** The service answered, but not for this change (an error of its own, a 403); 503 is a service that can't be reached (client.ts) */
function failsOnItsOwn(error: unknown): boolean {
    if (!(error instanceof AnilistFailure) && !(error instanceof MalFailure)) return true
    return forbidden(error) || (typeof error.status === "number" && error.status >= 500 && error.status !== 503)
}

async function sendAll(environment: CoreEnvironment, direct: number | null, ownOnly: boolean): Promise<Map<number, Outcome>> {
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
    if (told.size > 0) await tellEveryone(told)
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
export function sendWaitingChanges(environment: CoreEnvironment, direct: number | null = null, ownOnly = false): Promise<Map<number, Outcome>> {
    if (ownOnly) urgent++
    const run = running.then(() => {
        if (ownOnly) urgent = Math.max(0, urgent - 1)
        return sendAll(environment, direct, ownOnly)
    })
    running = run.catch(() => undefined)
    return run
}

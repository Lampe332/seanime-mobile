// geschrieben nach: docs/NATIVE-UMBAU.md (Warteschlange, „Nur WLAN“, Fehlerklassen, Fortsetzen), docs/EIGENER-KERN.md §4o (Hintergrund-Kette, Bremse), React-Native-Doku „Headless JS“ (Zeitgeber, während die App nicht vorn ist); kein Server-Quelltext

import { sql } from "drizzle-orm"
import { inOrder } from "../database/database"
import { offlineItems } from "../database/schema"
import { type LoaderEvent, worthAnotherTry } from "../download/loader"
import { errorText } from "../errors"
import { emitCoreEvent } from "../events"
import { type Json, withoutUndefined } from "../values"
import { OFFLINE_EVENT, type OfflineFailure, type OfflineItem, type OfflineNetwork, type OfflineSnapshot, type Row, type Service, type Source } from "./types"
import { type Picture, picturesOf, planFailure, planOf, refusedAgain, wantedQuality, wordsOf } from "./plan"
import { sizeOfStream } from "./size"

/** How many episodes load at the same time; the others wait in their order */
export const AT_ONCE = 2
/** The pauses before the tries after a failure that another try may heal; after the last one the episode has failed */
export const RETRY_PAUSES_MS = [15_000, 60_000, 5 * 60_000]
/** A run that brought new data for this long was no failed try: the tries count anew */
const GOOD_RUN_MS = 60_000
/** The snapshot goes out at most this often while only the progress changes */
const PROGRESS_EVERY_MS = 1_000

/** The longest wait of a source (Retry-After) the queue keeps to before a new try */
export const LONGEST_WAIT_MS = 30 * 60_000
/** A source that asks for more than this (some close for an hour after a few episodes) is left for another one */
const LONG_WAIT_MS = 2 * 60_000

/** So many episodes in a row without a connection: not one of them is at fault, the queue waits as a whole */
const BROKEN_TOGETHER = 3
/** The rows of one statement: SQLite takes 32766 values, a row has nine */
const ROWS_AT_ONCE = 3_000

export const UNKNOWN_NETWORK: OfflineNetwork = { known: false, connected: true, metered: false }

/** Runs work no request started (an event of the loader, a timer) so that the host sees it like a request */
export function unasked(s: Service, what: string, work: () => Promise<unknown>): void {
    const run = s.environment.core.unasked
    void (run ? run(`offline: ${what}`, work) : work()).catch(() => undefined)
}

/** Why nothing may load now, whatever waits: "" when it may */
function blockOf(s: Service): "" | "wifi" | "internet" {
    if (s.network.known && !s.network.connected) return "internet"
    // a network the device has not told about yet counts as mobile data: "Wi-Fi only" waits until it is known
    if (s.wifiOnly && (!s.network.known || s.network.metered)) return "wifi"
    return ""
}

/** Why this episode may not load now: what holds every episode, or Wi-Fi for one that loads on Wi-Fi only */
function rowBlockOf(s: Service, row: Row): "" | "wifi" | "internet" {
    const block = blockOf(s)
    if (block !== "") return block
    return row.item.wifiOnly === true && (!s.network.known || s.network.metered) ? "wifi" : ""
}

export const wantsToLoad = (row: Row) => row.item.status === "queued" || row.item.status === "resolving" || row.item.status === "downloading"

/** An episode saved before the loaded quality was noted knows only the wish: it claims none */
const shownQuality = (row: Row): string => row.item.status === "ready" && row.source.wanted === undefined ? "Auto" : row.item.quality

/** An entry as the screens get it, built anew only when it changed: of hundreds, mostly one moves */
function shownItem(row: Row, now: number): OfflineItem {
    const quality = shownQuality(row)
    const retryAt = row.item.status === "queued" && row.retryAt > now ? row.retryAt : undefined
    if (row.shown?.of !== row.item || row.shown.quality !== quality || row.shown.retryAt !== retryAt) {
        row.shown = { of: row.item, quality, retryAt, item: withoutUndefined({ ...row.item, quality, files: { ...row.item.files }, retryAt }) }
    }
    return row.shown.item
}

export function snapshotOf(s: Service): OfflineSnapshot {
    const rows = [...s.rows.values()].sort((a, b) => a.item.order - b.item.order)
    const wanting = rows.filter(wantsToLoad)
    // waiting for Wi-Fi also when only episodes that load on Wi-Fi only are left to load
    const held = wanting.map(row => rowBlockOf(s, row))
    const now = s.environment.core.now()
    return {
        items: rows.map(row => shownItem(row, now)),
        wifiOnly: s.wifiOnly,
        network: { ...s.network },
        waiting: wanting.length === 0 ? "" : blockOf(s) || (held.every(block => block === "wifi") ? "wifi" : ""),
    }
}

export function tell(s: Service): void {
    if (s.progressTimer) clearTimeout(s.progressTimer)
    s.progressTimer = null
    emitCoreEvent(OFFLINE_EVENT, snapshotOf(s))
}

function tellSoon(s: Service): void {
    s.progressTimer ??= setTimeout(() => {
        s.progressTimer = null
        emitCoreEvent(OFFLINE_EVENT, snapshotOf(s))
    }, PROGRESS_EVERY_MS)
}

const WRITTEN = {
    mediaId: sql`excluded.media_id`,
    queueOrder: sql`excluded.queue_order`,
    status: sql`excluded.status`,
    item: sql`excluded.item`,
    source: sql`excluded.source`,
    tries: sql`excluded.tries`,
    retryAt: sql`excluded.retry_at`,
    changedAt: sql`excluded.changed_at`,
}

/** Writes episodes down, all of them with one statement */
export async function store(s: Service, ...rows: Row[]): Promise<void> {
    const database = await s.environment.core.database()
    const valuesOf = (row: Row) => ({
        id: row.item.id,
        mediaId: row.item.mediaId,
        queueOrder: row.item.order,
        status: row.item.status,
        item: withoutUndefined(row.item) as Json,
        source: row.source as Json,
        tries: row.tries,
        retryAt: row.retryAt,
        changedAt: s.environment.core.now(),
    })
    for (let at = 0; at < rows.length; at += ROWS_AT_ONCE) {
        const values = rows.slice(at, at + ROWS_AT_ONCE).map(valuesOf)
        await inOrder(database, () => database.insert(offlineItems).values(values).onConflictDoUpdate({ target: offlineItems.id, set: WRITTEN }))
    }
}

/** Changes episodes, writes them down and tells the screens once. An episode that neither finds its source nor loads gives its place back. */
export async function changeAll(s: Service, rows: Row[], fields: Partial<OfflineItem>): Promise<void> {
    for (const row of rows) {
        row.item = { ...row.item, ...fields }
        row.item.ready = row.item.status === "ready"
        if (row.item.status !== "resolving" && row.item.status !== "downloading") s.active.delete(row.item.id)
    }
    // removed in the meantime: nothing to write
    const there = rows.filter(row => s.rows.get(row.item.id) === row)
    if (there.length === 0) return
    try {
        await store(s, ...there)
    }
    finally {
        // a full storage refuses the note too: the screens hear of the change all the same
        tell(s)
    }
}

export const change = (s: Service, row: Row, fields: Partial<OfflineItem>): Promise<void> => changeAll(s, [row], fields)

/** A source answered: the connection holds, the queue does not wait for it any more */
function reached(s: Service): void {
    s.broken.clear()
    s.holdUntil = 0
    s.holds = 0
}

/** Another network, or the user wants to go on: what waited only for the connection is tried at once */
export function wakeBroken(s: Service): void {
    for (const id of s.broken) {
        const row = s.rows.get(id)
        if (row?.item.status === "queued") row.retryAt = 0
    }
    reached(s)
}

/** One episode after the other found no connection: all wait together and none uses up its tries */
async function holdBack(s: Service, row: Row, failure: OfflineFailure, error: string): Promise<void> {
    const now = s.environment.core.now()
    // one that was still on its way when the wait began adds nothing to it
    if (now >= s.holdUntil) {
        s.holdUntil = now + (RETRY_PAUSES_MS[s.holds] ?? LONGEST_WAIT_MS)
        s.holds += 1
        // said once for all of them, after as many tries as a single episode has
        if (s.holds === RETRY_PAUSES_MS.length + 1) s.environment.device.notify?.({ ...row.item, failure, error }, "failed")
    }
    // its source may be the dead one: the next try takes the next one, after the last the first again
    if (failure === "CONNECTION") {
        const others = row.source.others ?? 0
        row.source = { ...row.source, ...(others > 0 ? { spare: (row.source.spare ?? 0) + 1, others: others - 1 } : { spare: undefined, others: undefined }) }
    }
    row.retryAt = s.holdUntil
    await change(s, row, { status: "queued" })
}

/** `wait`: what the source asked for with its refusal (Retry-After); the next try never comes sooner */
async function failed(s: Service, row: Row, failure: OfflineFailure, error: string, again: boolean, wait = 0): Promise<void> {
    // a provider that does not answer looks the same whether it or the internet is gone
    if (again && (failure === "CONNECTION" || failure === "SOURCE_UNAVAILABLE")) s.broken.add(row.item.id)
    else reached(s)
    try {
        if (wait > LONG_WAIT_MS && row.host) s.resting.set(row.host, s.environment.core.now() + wait)
        if (again && wait > LONG_WAIT_MS && (row.source.others ?? 0) > 0) {
            // no failed try: the next start takes the next source, this one rests. It is over once every source rests.
            await change(s, row, { status: "queued" })
        }
        else if (s.broken.size >= BROKEN_TOGETHER) {
            await holdBack(s, row, failure, error)
        }
        else if (failure === "STORAGE_FULL" && s.full) {
            // one episode has told of it already: this one waits with the others
            await change(s, row, { status: "queued" })
        }
        else if (again && row.tries < RETRY_PAUSES_MS.length) {
            // a new address did not help: the next try takes the provider's next source. A broken connection may be the user's own, it gets one try more.
            if ((row.source.others ?? 0) > 0 && row.tries >= (failure === "SOURCE_REFUSED" ? 1 : 2)) {
                row.source = { ...row.source, spare: (row.source.spare ?? 0) + 1, others: row.source.others! - 1 }
            }
            row.retryAt = s.environment.core.now() + Math.max(RETRY_PAUSES_MS[row.tries]!, Math.min(wait, LONGEST_WAIT_MS))
            row.tries += 1
            await change(s, row, { status: "queued" })
        }
        else {
            if (failure === "STORAGE_FULL") s.full = true
            await change(s, row, { status: "failed", failure, error })
            if (s.rows.get(row.item.id) === row) s.environment.device.notify?.(row.item, "failed")
        }
    }
    finally {
        // also when the change could not be written down: the free place goes to the next one
        pump(s)
    }
}

/**
 * The system stopped the run and says the user did it. Phones say so for their own power managers too, so the episode
 * waits its pause and goes on by itself, but only as often as the other tries: a user who stops it again and again in
 * the system's list of tasks means it, and then it pauses like the app's own button.
 */
async function stopped(s: Service, row: Row): Promise<void> {
    const pause = RETRY_PAUSES_MS[row.tries]
    if (pause === undefined) {
        await change(s, row, { status: "paused" })
        pump(s)
        return
    }
    row.retryAt = s.environment.core.now() + pause
    row.tries += 1
    await change(s, row, { status: "queued" })
    pump(s)
}

export async function finish(s: Service, row: Row, bytes: number): Promise<void> {
    // told twice, by the loader's event and by its record at the app's start: once is enough
    if (row.ending) return
    row.ending = true
    try {
        await end(s, row, bytes)
    }
    finally {
        row.ending = false
    }
}

async function end(s: Service, row: Row, bytes: number): Promise<void> {
    const { core, device } = s.environment
    row.tries = 0
    row.retryAt = 0
    // the pictures that came with the files: from now on the screens take them from the device
    const pictures = picturesOf(row.item)
    const saved: Partial<Record<Picture["field"], string>> = {}
    for (const picture of pictures) {
        const there = device.has ? await device.has(`${device.root}/artwork/${picture.name}`).catch(() => false) : false
        if (there) saved[picture.field] = picture.name
    }
    // the same for the subtitles: one its source did not give was passed over, the player must not be offered it
    const came = await Promise.all((row.item.files?.subtitles ?? []).map(async subtitle => !device.has || await device.has(`${device.root}/episodes/${row.item.id}/${subtitle.file}`).catch(() => false)))
    const subtitles = row.item.files?.subtitles?.filter((_, index) => came[index])
    const files = withoutUndefined({ ...row.item.files, subtitles: subtitles?.length ? subtitles : undefined })
    try {
        await change(s, row, { status: "ready", progress: 1, bytes, files, failure: undefined, error: undefined, ...saved, metadataSaved: Object.keys(saved).length === pictures.length })
    }
    catch (error) {
        // not written down: the loader's record stays, the next start of the app takes the episode from it
        pump(s)
        throw error
    }
    if (s.rows.get(row.item.id) === row) device.notify?.(row.item, "finished")
    await device.loader.forget(row.item.id).catch(() => undefined)
    // the next episode's start is a piece of its own (with the end of this one it took 14.8 ms while the app was not in front)
    await core.pause("offline: next")
    pump(s)
}

/** An episode takes its turn: find its files, hand them to the loader. Paused or removed on the way, it lets go. */
async function begin(s: Service, row: Row): Promise<void> {
    const id = row.item.id
    const turn = (s.turns.get(id) ?? 0) + 1
    // paused and let go on again meanwhile, another start has taken over
    const latest = () => s.turns.get(id) === turn
    const mine = () => latest() && s.rows.get(id) === row && row.item.status === "resolving"
    // paused or removed between getting the place and taking it
    if (s.rows.get(id) !== row || row.item.status !== "queued") {
        s.active.delete(id)
        return
    }
    s.turns.set(id, turn)
    row.run = undefined
    row.handed = false
    row.early = undefined
    try {
        await change(s, row, { status: "resolving", failure: undefined, error: undefined })
        const plan = await planOf(s, row)
        if (!mine()) return
        // handing some hundred parts to the loader is a piece of its own
        await s.environment.core.pause("offline: loader")
        if (!mine()) return
        if (row.source.kept !== plan.mark) {
            const { device } = s.environment
            // a run before this one: `wanted` tells it for one of 4.6.0, which noted no mark
            if (row.source.kept !== undefined || row.source.wanted !== undefined) {
                await device.loader.forget(id).catch(() => undefined)
                if (!mine()) return
                await device.removeFolder(`${device.root}/episodes/${id}`).catch(() => undefined)
                if (!mine()) return
            }
            // noted before the loader has the request: ended in between, the next start finds nothing to keep
            row.source = { ...row.source, kept: plan.mark }
            await change(s, row, { progress: 0, bytes: 0, size: undefined })
            if (!mine()) return
        }
        row.handed = true
        await s.environment.device.loader.enqueue(plan.request)
        if (!mine()) {
            // the loader knows one run per id: with a later start under way it is not this one's to cancel
            if (latest()) await s.environment.device.loader.cancel(id).catch(() => undefined)
            return
        }
        row.source = { ...row.source, wanted: wantedQuality(row) }
        await change(s, row, { status: "downloading", quality: plan.quality, files: plan.files, ...(plan.audioLanguage ? { audioLanguage: plan.audioLanguage } : {}) })
        if (row.early && latest()) await onLoaderEvent(s, row.early)
        // beside the download, which does not wait for it
        void sizeOfStream(s.environment.core, plan.direct, plan.stream).then(size => {
            if (size <= 0 || !latest() || s.rows.get(id) !== row || row.item.status !== "downloading") return
            row.item = { ...row.item, size: Math.round(size) }
            tellSoon(s)
            // a start that finds the run still going does not measure again
            return store(s, row)
        }).catch(() => undefined)
    }
    catch (error) {
        if (!mine()) return
        const { failure, again, wait } = planFailure(error, row)
        await failed(s, row, failure, (failure === "STORAGE_FULL" ? wordsOf(error) : errorText(error)).slice(0, 300), again, wait)
    }
}

/** Gives the free places to the waiting episodes in their order; an episode pausing before a new try is passed over */
export function pump(s: Service): void {
    if (s.retryTimer) clearTimeout(s.retryTimer)
    s.retryTimer = null
    if (blockOf(s) !== "" || s.full) return
    const now = s.environment.core.now()
    let nextTry = Infinity
    const waiting = [...s.rows.values()].filter(row => row.item.status === "queued" && !s.active.has(row.item.id))
        // those that found no connection come last: an episode of a source that works must get its turn
        .sort((a, b) => Number(s.broken.has(a.item.id)) - Number(s.broken.has(b.item.id)) || a.item.order - b.item.order)
    for (const row of waiting) {
        if (s.active.size >= AT_ONCE) break
        if (rowBlockOf(s, row) !== "") continue
        const from = Math.max(row.retryAt, s.holdUntil)
        if (from > now) {
            nextTry = Math.min(nextTry, from)
            continue
        }
        s.active.add(row.item.id)
        unasked(s, "start of a download", () => begin(s, row))
    }
    const { wakeIn } = s.environment.device
    if (nextTry !== Infinity) {
        const wait = Math.max(0, nextTry - now) + 50
        s.retryTimer = setTimeout(() => pump(s), wait)
        // no download may run during the wait; the system then puts the app to rest and the timer with it: the device comes back by itself
        if (wakeIn && s.wakeAt !== nextTry) {
            s.wakeAt = nextTry
            wakeIn(wait)
        }
    }
    else if (s.wakeAt !== 0) {
        s.wakeAt = 0
        wakeIn?.(null)
    }
}

export async function onLoaderEvent(s: Service, event: LoaderEvent): Promise<void> {
    const row = s.rows.get(event.id)
    if (row?.item.status === "resolving" && row.handed && event.type !== "progress") row.early = event
    if (!row || row.item.status !== "downloading") return
    if (event.type === "progress") {
        const progress = event.fraction ?? (event.total ? event.bytes / event.total : row.item.progress)
        row.item = { ...row.item, progress: Math.min(1, Math.max(0, progress)), bytes: event.bytes }
        const now = s.environment.core.now()
        row.run ??= { since: now, bytes: event.bytes }
        if (s.broken.size > 0 && event.bytes > row.run.bytes) {
            const held = s.holdUntil > now
            reached(s)
            if (held) pump(s)
        }
        if (row.tries > 0 && event.bytes > row.run.bytes && now - row.run.since >= GOOD_RUN_MS) {
            row.tries = 0
            await change(s, row, {})
        }
        else {
            tellSoon(s)
        }
    }
    else if (event.type === "done") {
        reached(s)
        await finish(s, row, event.bytes)
    }
    else if (event.kind === "CANCELLED") {
        await stopped(s, row)
    }
    else {
        const failure: OfflineFailure = event.kind === "CONNECTION" || event.kind === "STORAGE_FULL" || event.kind === "SOURCE_REFUSED" ? event.kind : "UNKNOWN"
        const again = event.kind === "SOURCE_REFUSED" ? refusedAgain(row, event.httpStatus) : worthAnotherTry(event)
        await failed(s, row, failure, event.message.slice(0, 300), again, event.retryAfterMs ?? 0)
    }
}

/** The network changed or "Wi-Fi only" did: what may not load any more goes back to waiting (its part stays), else the queue goes on */
export async function networkChanged(s: Service): Promise<void> {
    for (const row of s.rows.values()) {
        if (row.item.status !== "resolving" && row.item.status !== "downloading") continue
        if (rowBlockOf(s, row) === "") continue
        // a note that finds no room must not keep the loader going
        await change(s, row, { status: "queued" }).catch(() => undefined)
        await s.environment.device.loader.cancel(row.item.id).catch(() => undefined)
    }
    tell(s)
    pump(s)
}

export function rowOf(stored: { item: Json, source: Json, tries: number, retryAt: number }): Row {
    return { item: stored.item as unknown as OfflineItem, source: stored.source as Source, tries: stored.tries, retryAt: stored.retryAt }
}

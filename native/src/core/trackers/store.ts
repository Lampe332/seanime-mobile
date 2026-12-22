// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, lte } from "drizzle-orm"
import { trackerAccounts, trackerQueue } from "../database/schema"
import { inOrder } from "../database/database"
import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import { backoffMs, DUPLICATE_WINDOW_MS, MAX_TRIES, TRACKER_SECRETS, trackerAvailable } from "./config"
import {
    isTrackerService, TRACKER_SERVICES, type TrackerEntry, type TrackerOverview, type TrackerQueueKind, type TrackerServiceId,
    type TrackerServiceStatus, type TrackerSession,
} from "./types"

/* Accounts, sign-ins and the send queue of the tracking services, all on this device. */

export function trackerServiceOf(value: unknown): TrackerServiceId {
    if (!isTrackerService(value)) throw new CoreError("Unknown tracking service", 404)
    return value
}

export async function sessionOf(service: TrackerServiceId, environment: CoreEnvironment): Promise<TrackerSession | null> {
    const raw = await environment.secret(TRACKER_SECRETS[service])
    if (!raw) return null
    try {
        const parsed = JSON.parse(raw) as Partial<TrackerSession> | null
        if (parsed && typeof parsed.access === "string") {
            return { access: parsed.access, refresh: typeof parsed.refresh === "string" ? parsed.refresh : null, expiresAt: typeof parsed.expiresAt === "number" ? parsed.expiresAt : null }
        }
    } catch {
        // a plain key
    }
    return { access: raw, refresh: null, expiresAt: null }
}

export async function keepSession(service: TrackerServiceId, session: TrackerSession | null, environment: CoreEnvironment) {
    if (!environment.keepSecret) throw new CoreError("This device cannot keep a sign-in", 500)
    await environment.keepSecret(TRACKER_SECRETS[service], session === null ? null : JSON.stringify(session))
}

export async function accountOf(service: TrackerServiceId, environment: CoreEnvironment) {
    const database = await environment.database()
    const [row] = await database.select().from(trackerAccounts).where(eq(trackerAccounts.service, service))
    return row ?? null
}

export async function saveAccount(service: TrackerServiceId, username: string | null, environment: CoreEnvironment) {
    const database = await environment.database()
    const connectedAt = environment.now()
    await database.insert(trackerAccounts).values({ service, username, connectedAt })
        .onConflictDoUpdate({ target: trackerAccounts.service, set: { username, connectedAt } })
}

export async function trackerStatus(service: TrackerServiceId, environment: CoreEnvironment): Promise<TrackerServiceStatus> {
    const account = await accountOf(service, environment)
    const session = await sessionOf(service, environment)
    const database = await environment.database()
    const open = await database.select({ tries: trackerQueue.tries }).from(trackerQueue)
        .where(and(eq(trackerQueue.service, service), isNull(trackerQueue.sentAt)))
    const gaveUp = open.filter(row => row.tries >= MAX_TRIES).length
    return {
        service,
        available: trackerAvailable(service),
        connected: account !== null && session !== null,
        signedOut: account !== null && session === null,
        username: account?.username ?? null,
        sendAuto: account?.sendAuto ?? false,
        sendManual: account?.sendManual ?? false,
        waiting: open.length - gaveUp,
        gaveUp,
    }
}

export async function trackerOverview(environment: CoreEnvironment): Promise<TrackerOverview> {
    const services: TrackerServiceStatus[] = []
    for (const service of TRACKER_SERVICES) services.push(await trackerStatus(service, environment))
    return { services }
}

export async function saveTrackerSettings(value: unknown, body: unknown, environment: CoreEnvironment): Promise<TrackerOverview> {
    const service = trackerServiceOf(value)
    if (!(await accountOf(service, environment))) throw new CoreError("Connect this service first", 409)
    const changes = (body ?? {}) as Record<string, unknown>
    const set: { sendAuto?: boolean, sendManual?: boolean } = {}
    for (const key of ["sendAuto", "sendManual"] as const) {
        const given = changes[key]
        if (given === undefined) continue
        if (typeof given !== "boolean") throw new CoreError(`${key} must be true or false`, 400)
        set[key] = given
    }
    if (Object.keys(set).length === 0) throw new CoreError("Nothing to save", 400)
    const database = await environment.database()
    await database.update(trackerAccounts).set(set).where(eq(trackerAccounts.service, service))
    return trackerOverview(environment)
}

export async function disconnectTracker(value: unknown, environment: CoreEnvironment): Promise<TrackerOverview> {
    const service = trackerServiceOf(value)
    await keepSession(service, null, environment)
    const database = await environment.database()
    await database.delete(trackerAccounts).where(eq(trackerAccounts.service, service))
    await database.delete(trackerQueue).where(eq(trackerQueue.service, service))
    console.log(`[Core] info tracker: ${service} disconnected`)
    return trackerOverview(environment)
}

export type TrackerQueueItem = { kind: TrackerQueueKind, item: string, payload: unknown, watchedAt: number }

/** false when the service has no account or the same entry was queued within 12 h */
export async function enqueueTracker(service: TrackerServiceId, entry: TrackerQueueItem, environment: CoreEnvironment): Promise<boolean> {
    const database = await environment.database()
    const now = environment.now()
    const since = now - DUPLICATE_WINDOW_MS
    await database.delete(trackerQueue).where(and(isNotNull(trackerQueue.sentAt), lt(trackerQueue.madeAt, since)))
    const account = await accountOf(service, environment)
    if (!account) return false
    // in one turn: two reports of the same episode at once would both find nothing and queue it twice
    return inOrder(database, async () => {
        const [same] = await database.select({ id: trackerQueue.id }).from(trackerQueue)
            .where(and(eq(trackerQueue.service, service), eq(trackerQueue.kind, entry.kind), eq(trackerQueue.item, entry.item), gte(trackerQueue.madeAt, since)))
            .limit(1)
        if (same) return false
        await database.insert(trackerQueue).values({
            service, kind: entry.kind, item: entry.item, payload: entry.payload, watchedAt: entry.watchedAt, tries: 0, nextTryAt: 0, madeAt: now, account: account.username,
        })
        return true
    })
}

function unsentOf(service: TrackerServiceId) {
    return and(eq(trackerQueue.service, service), isNull(trackerQueue.sentAt), lt(trackerQueue.tries, MAX_TRIES))
}

export async function readyEntries(service: TrackerServiceId, limit: number, environment: CoreEnvironment): Promise<TrackerEntry[]> {
    const database = await environment.database()
    return database.select({ id: trackerQueue.id, kind: trackerQueue.kind, item: trackerQueue.item, payload: trackerQueue.payload, tries: trackerQueue.tries })
        .from(trackerQueue)
        .where(and(unsentOf(service), lte(trackerQueue.nextTryAt, environment.now())))
        .orderBy(asc(trackerQueue.watchedAt), asc(trackerQueue.id))
        .limit(Math.max(1, limit))
}

export async function nextTryOf(service: TrackerServiceId, environment: CoreEnvironment): Promise<number | null> {
    const database = await environment.database()
    const [row] = await database.select({ at: trackerQueue.nextTryAt }).from(trackerQueue).where(unsentOf(service)).orderBy(asc(trackerQueue.nextTryAt)).limit(1)
    return row ? row.at : null
}

export async function markSent(ids: number[], environment: CoreEnvironment) {
    const database = await environment.database()
    await database.update(trackerQueue).set({ sentAt: environment.now() }).where(inArray(trackerQueue.id, ids))
}

/** the whole queue of the service waits, not only the entries it was asked with */
export async function postpone(service: TrackerServiceId, milliseconds: number, environment: CoreEnvironment) {
    const database = await environment.database()
    await database.update(trackerQueue).set({ nextTryAt: environment.now() + milliseconds }).where(unsentOf(service))
}

/** counts a failed try; answers how many entries were given up with it */
export async function markFailed(entries: TrackerEntry[], environment: CoreEnvironment): Promise<number> {
    const database = await environment.database()
    const now = environment.now()
    let given = 0
    for (const entry of entries) {
        const tries = entry.tries + 1
        if (tries >= MAX_TRIES) given += 1
        await database.update(trackerQueue).set({ tries, nextTryAt: now + backoffMs(tries) }).where(eq(trackerQueue.id, entry.id))
    }
    return given
}

export async function dropEntries(ids: number[], environment: CoreEnvironment) {
    const database = await environment.database()
    await database.delete(trackerQueue).where(inArray(trackerQueue.id, ids))
}

/** `restMs`: only those whose last try is at least this long ago */
export async function retryGivenUp(service: TrackerServiceId, environment: CoreEnvironment, restMs?: number) {
    const database = await environment.database()
    await database.update(trackerQueue).set({ tries: 0, nextTryAt: 0 })
        .where(and(eq(trackerQueue.service, service), isNull(trackerQueue.sentAt), gte(trackerQueue.tries, MAX_TRIES),
            restMs === undefined ? undefined : lte(trackerQueue.nextTryAt, environment.now() - restMs)))
}

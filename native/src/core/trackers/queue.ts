// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

import type { CoreEnvironment } from "../registry"
import { adapterOf, backoffMs, FIRST_BACKOFF_MS, GIVEN_UP_REST_MS, MAX_UNREACHED_MS, SEND_GAP_MS, TRACKER_SECRETS, trackerAvailable, waitFor } from "./config"
import {
    dropEntries, keepSession, markFailed, markSent, nextTryOf, postpone, readyEntries, retryGivenUp, sessionOf, trackerOverview, trackerServiceOf,
} from "./store"
import type { SendAnswer, TrackerAdapter, TrackerEntry, TrackerOverview, TrackerServiceId, TrackerSession } from "./types"

/* Sends the queue of one service in order, 1.1 s apart, one sender per service. */

const running = new Map<TrackerServiceId, Promise<void>>()
const lastSent = new Map<TrackerServiceId, number>()
const renewals = new Map<TrackerServiceId, Promise<TrackerSession | null>>()
/** ends the wait of a queue whose service is not reached */
const wakers = new Map<TrackerServiceId, () => void>()
const started = new Set<TrackerServiceId>()

/** app or address turned away, too slow, client id refused, account at its limit, account locked, too early: the entries themselves are fine */
const NOT_ABOUT_ENTRIES = [403, 408, 412, 420, 423, 425]

export function forgetTrackerSenders() {
    running.clear()
    lastSent.clear()
    renewals.clear()
    wakers.clear()
    started.clear()
}

/** a sign-in this close to its end is renewed before it is used */
export const RENEW_AHEAD_MS = 60 * 60 * 1000

/**
 * Renews the sign-in and keeps the new one. One renewal at a time: Trakt takes each refresh token only once, so a second
 * one with the same token would be refused. Null when the service refuses the sign-in; throws when it was not reached.
 */
function renew(adapter: TrackerAdapter, session: TrackerSession, environment: CoreEnvironment): Promise<TrackerSession | null> {
    const service = adapter.service
    const under = renewals.get(service)
    if (under) return under
    const renewal = (async () => {
        // renewed by someone else since `session` was read
        const kept = await sessionOf(service, environment)
        if (kept && kept.access !== session.access) return kept
        const renewed = await adapter.refresh(session, environment)
        // disconnected or signed in anew meanwhile: that stays
        const now = await sessionOf(service, environment)
        if (now?.access !== session.access) return now
        if (renewed) await keepSession(service, renewed, environment)
        return renewed
    })().finally(() => renewals.delete(service))
    renewals.set(service, renewal)
    return renewal
}

/** The sign-in, renewed ahead when its access token (SIMKL: 7 days) is (nearly) over. A renewal that fails keeps the old one: the 401 path decides */
export async function liveSession(service: TrackerServiceId, environment: CoreEnvironment): Promise<TrackerSession | null> {
    const session = await sessionOf(service, environment)
    if (!session || session.expiresAt === null || !session.refresh || environment.now() < session.expiresAt - RENEW_AHEAD_MS) return session
    const adapter = adapterOf(service)
    const renewed = adapter ? await renew(adapter, session, environment).catch(() => null) : null
    return renewed ?? sessionOf(service, environment)
}

/** Plan §4: sending starts after the sign-in, at the app's start and after each completed episode. Asked with every status request, so given-up entries come back at the first one only, later after a rest */
export function startTrackerQueues(environment: CoreEnvironment): Promise<void> {
    const services = (Object.keys(TRACKER_SECRETS) as TrackerServiceId[]).filter(service => trackerAvailable(service))
    return Promise.all(services.map(async service => {
        const first = !started.has(service)
        started.add(service)
        await retryGivenUp(service, environment, first ? undefined : GIVEN_UP_REST_MS)
            .catch((error: unknown) => console.log(`[Core] info tracker: ${service} given-up entries stay: ${error instanceof Error ? error.message : String(error)}`))
        await sendTrackerQueue(service, environment)
    })).then(() => undefined)
}

/** Retry-After as seconds or as an HTTP date */
export function retryAfterSecondsOf(value: string | number | null | undefined, now: number): number | undefined {
    if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : undefined
    if (typeof value !== "string" || !value.trim()) return undefined
    const trimmed = value.trim()
    if (/^\d+$/.test(trimmed)) return Number(trimmed)
    const at = Date.parse(trimmed)
    if (Number.isNaN(at)) return undefined
    return Math.max(0, Math.ceil((at - now) / 1000))
}

export function sendTrackerQueue(service: TrackerServiceId, environment: CoreEnvironment): Promise<void> {
    const busy = running.get(service)
    if (busy) {
        wakers.get(service)?.()
        return busy
    }
    const run = drain(service, environment)
        .catch((error: unknown) => console.log(`[Core] info tracker: ${service} queue stopped: ${error instanceof Error ? error.message : String(error)}`))
        .finally(() => running.delete(service))
    running.set(service, run)
    return run
}

async function sendOnce(adapter: TrackerAdapter, entries: TrackerEntry[], session: TrackerSession, environment: CoreEnvironment): Promise<SendAnswer> {
    lastSent.set(adapter.service, environment.now())
    try {
        return await adapter.send(entries, session, environment)
    } catch {
        return { status: 0 }
    }
}

/**
 * Waits while the service cannot be reached: without a network until the device reports one, otherwise with a growing
 * pause. A new episode or the next start of the app ends the wait early.
 */
async function untilReachable(service: TrackerServiceId, misses: number, environment: CoreEnvironment) {
    const device = await environment.offline?.().catch(() => null)
    const network = await device?.network().catch(() => null)
    let down = network?.known === true && !network.connected
    let stop: (() => void) | undefined
    await new Promise<void>(resolve => {
        wakers.set(service, resolve)
        stop = device?.onNetwork(next => {
            if (!next.known) return
            if (next.connected && down) resolve()
            down = !next.connected
        })
        if (!down) void waitFor(Math.min(MAX_UNREACHED_MS, FIRST_BACKOFF_MS * 2 ** (misses - 1)), environment).then(resolve)
    })
    wakers.delete(service)
    stop?.()
}

async function drain(service: TrackerServiceId, environment: CoreEnvironment) {
    const adapter = adapterOf(service)
    if (!adapter) return
    // the sign-in our own renewal brought: refused as well, the account is signed out
    let renewedAccess: string | null = null
    let misses = 0
    let slowed = 0
    // of a batch the service refused: how many entries still go out one by one, to find the one it means
    let alone = 0
    for (;;) {
        const next = await nextTryOf(service, environment)
        if (next === null) return
        const last = lastSent.get(service)
        await waitFor(Math.max(next, last === undefined ? 0 : last + SEND_GAP_MS) - environment.now(), environment)
        // read after the wait: the account and its queue can change meanwhile
        const session = await liveSession(service, environment)
        if (!session) return
        const entries = await readyEntries(service, alone > 0 ? 1 : adapter.batchSize ?? 1, environment)
        if (entries.length === 0) continue
        const ids = entries.map(entry => entry.id)
        const answer = await sendOnce(adapter, entries, session, environment)
        if (answer.status !== 0) misses = 0
        if (answer.status !== 429) slowed = 0
        if ((answer.status >= 200 && answer.status < 300) || answer.status === 409) {
            await markSent(ids, environment)
            alone = Math.max(0, alone - 1)
            continue
        }
        if (answer.status === 401) {
            if (session.access !== renewedAccess) {
                let renewed: TrackerSession | null
                try {
                    renewed = await renew(adapter, session, environment)
                }
                catch {
                    // not refused, only not reached: the sign-in and the entries wait for the next sending
                    console.log(`[Core] info tracker: ${service} renewal did not get through, ${ids.length} entries kept`)
                    return
                }
                if (renewed) {
                    renewedAccess = renewed.access
                    continue
                }
            }
            // signed in anew since: that account was not refused
            if ((await sessionOf(service, environment))?.access !== session.access) continue
            await keepSession(service, null, environment)
            console.log(`[Core] info tracker: ${service} signed out, ${ids.length} entries kept`)
            return
        }
        if (answer.status === 429) {
            slowed += 1
            // "Retry-After: 0" would ask again at once, without end
            const pause = Math.max(backoffMs(slowed), (answer.retryAfterSeconds ?? 60) * 1000)
            await postpone(service, pause, environment)
            await waitFor(pause, environment)
            continue
        }
        if (answer.status === 0) {
            misses += 1
            if (misses === 1) console.log(`[Core] info tracker: ${service} not reached, ${ids.length} entries kept`)
            await untilReachable(service, misses, environment)
            continue
        }
        if (answer.status >= 500 || NOT_ABOUT_ENTRIES.includes(answer.status)) {
            const given = await markFailed(entries, environment)
            alone = Math.max(0, alone - 1)
            if (given > 0) console.log(`[Core] info tracker: ${service} gave up on ${given} entries`)
            continue
        }
        if (ids.length > 1) {
            alone = ids.length
            console.log(`[Core] info tracker: ${service} refused ${ids.length} entries together (${answer.status}), sending them one by one`)
            continue
        }
        await dropEntries(ids, environment)
        alone = Math.max(0, alone - 1)
        console.log(`[Core] info tracker: ${service} refused ${ids.length} entries (${answer.status})`)
    }
}

/** Route: tries the given-up entries again */
export async function retryTracker(value: unknown, environment: CoreEnvironment): Promise<TrackerOverview> {
    const service = trackerServiceOf(value)
    await retryGivenUp(service, environment)
    const overview = await trackerOverview(environment)
    void sendTrackerQueue(service, environment)
    return overview
}

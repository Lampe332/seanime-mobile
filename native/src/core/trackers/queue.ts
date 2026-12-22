// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

import type { CoreEnvironment } from "../registry"
import { adapterOf, SEND_GAP_MS, TRACKER_SECRETS, trackerAvailable, waitFor } from "./config"
import {
    dropEntries, keepSession, markFailed, markSent, nextTryOf, postpone, readyEntries, retryGivenUp, sessionOf, trackerOverview, trackerServiceOf,
} from "./store"
import type { SendAnswer, TrackerAdapter, TrackerEntry, TrackerOverview, TrackerServiceId, TrackerSession } from "./types"

/* Sends the queue of one service in order, 1.1 s apart, one sender per service. */

const running = new Map<TrackerServiceId, Promise<void>>()
const lastSent = new Map<TrackerServiceId, number>()
const renewals = new Map<TrackerServiceId, Promise<TrackerSession | null>>()

export function forgetTrackerSenders() {
    running.clear()
    lastSent.clear()
    renewals.clear()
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
    return renewed ?? session
}

/** Plan §4: sending starts after the sign-in, at the app's start and after each completed episode; no timer runs */
export function startTrackerQueues(environment: CoreEnvironment): Promise<void> {
    const services = (Object.keys(TRACKER_SECRETS) as TrackerServiceId[]).filter(service => trackerAvailable(service))
    return Promise.all(services.map(service => sendTrackerQueue(service, environment))).then(() => undefined)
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
    if (busy) return busy
    const run = drain(service, environment)
        .catch((error: unknown) => console.log(`[Core] info tracker: ${service} queue stopped: ${error instanceof Error ? error.message : String(error)}`))
        .finally(() => running.delete(service))
    running.set(service, run)
    return run
}

async function sendOnce(adapter: TrackerAdapter, entries: TrackerEntry[], session: TrackerSession, environment: CoreEnvironment): Promise<SendAnswer> {
    const last = lastSent.get(adapter.service)
    if (last !== undefined) await waitFor(last + SEND_GAP_MS - environment.now(), environment)
    lastSent.set(adapter.service, environment.now())
    try {
        return await adapter.send(entries, session, environment)
    } catch {
        return { status: 0 }
    }
}

async function drain(service: TrackerServiceId, environment: CoreEnvironment) {
    const adapter = adapterOf(service)
    if (!adapter) return
    let session = await liveSession(service, environment)
    let refreshed = false
    while (session) {
        const entries = await readyEntries(service, adapter.batchSize ?? 1, environment)
        if (entries.length === 0) {
            const next = await nextTryOf(service, environment)
            if (next === null) return
            await waitFor(next - environment.now(), environment)
            continue
        }
        const ids = entries.map(entry => entry.id)
        const answer = await sendOnce(adapter, entries, session, environment)
        if ((answer.status >= 200 && answer.status < 300) || answer.status === 409) {
            await markSent(ids, environment)
            continue
        }
        if (answer.status === 401) {
            if (!refreshed) {
                refreshed = true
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
                    session = renewed
                    continue
                }
            }
            await keepSession(service, null, environment)
            console.log(`[Core] info tracker: ${service} signed out, ${ids.length} entries kept`)
            return
        }
        if (answer.status === 429) {
            await postpone(ids, (answer.retryAfterSeconds ?? 60) * 1000, environment)
            continue
        }
        if (answer.status === 0 || answer.status >= 500) {
            const given = await markFailed(entries, environment)
            if (given > 0) console.log(`[Core] info tracker: ${service} gave up on ${given} entries`)
            continue
        }
        await dropEntries(ids, environment)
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

// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

import type { CoreEnvironment } from "../registry"
import { adapterOf, SEND_GAP_MS, waitFor } from "./config"
import {
    dropEntries, keepSession, markFailed, markSent, nextTryOf, postpone, readyEntries, retryGivenUp, sessionOf, trackerOverview, trackerServiceOf,
} from "./store"
import type { SendAnswer, TrackerAdapter, TrackerEntry, TrackerOverview, TrackerServiceId, TrackerSession } from "./types"

/* Sends the queue of one service in order, 1.1 s apart, one sender per service. */

const running = new Map<TrackerServiceId, Promise<void>>()
const lastSent = new Map<TrackerServiceId, number>()

export function forgetTrackerSenders() {
    running.clear()
    lastSent.clear()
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
    let session = await sessionOf(service, environment)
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
                const renewed = await adapter.refresh(session, environment).catch(() => null)
                if (renewed) {
                    await keepSession(service, renewed, environment)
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

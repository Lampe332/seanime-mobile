// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

import type { CoreEnvironment } from "../registry"
import type { TrackerAdapter, TrackerServiceId } from "./types"

/* Names, limits and the registered services. The secrets stay on this device (never in SYNCED_SECRETS). */

export const TRACKER_SECRETS: Record<TrackerServiceId, string> = {
    trakt: "seanime-core.tracker.trakt",
    simkl: "seanime-core.tracker.simkl",
    mdblist: "seanime-core.tracker.mdblist-key",
}

export const SEND_GAP_MS = 1100
export const FIRST_BACKOFF_MS = 5000
export const MAX_BACKOFF_MS = 60_000
export const MAX_TRIES = 5
/** the longest pause while a service is not reached at all; such a try is never counted */
export const MAX_UNREACHED_MS = 15 * 60 * 1000
/** given-up entries rest this long before a running app takes them up again */
export const GIVEN_UP_REST_MS = 60 * 60 * 1000
export const DUPLICATE_WINDOW_MS = 12 * 60 * 60 * 1000
export const SLOW_DOWN_MS = 5000

/** Read from the build only; never written into the repo */
export function simklClientId(): string {
    return (process.env.EXPO_PUBLIC_SIMKL_CLIENT_ID ?? "").trim()
}

/** Read from the build only; never written into the repo. Trakt needs no secret for the device sign-in */
export function traktClientId(): string {
    return (process.env.EXPO_PUBLIC_TRAKT_CLIENT_ID ?? "").trim()
}

const adapters = new Map<TrackerServiceId, TrackerAdapter>()

export function registerTrackerAdapter(adapter: TrackerAdapter) {
    adapters.set(adapter.service, adapter)
}

export function forgetTrackerAdapters() {
    adapters.clear()
}

export function adapterOf(service: TrackerServiceId): TrackerAdapter | null {
    return adapters.get(service) ?? null
}

export function trackerAvailable(service: TrackerServiceId): boolean {
    if (service === "simkl" && !simklClientId()) return false
    if (service === "trakt" && !traktClientId()) return false
    return adapters.has(service)
}

/** 5 s after the first failed try, doubled each time, at most 60 s */
export function backoffMs(tries: number): number {
    return Math.min(MAX_BACKOFF_MS, FIRST_BACKOFF_MS * 2 ** Math.max(0, tries - 1))
}

export async function waitFor(milliseconds: number, environment: CoreEnvironment) {
    if (milliseconds <= 0) return
    if (environment.sleep) return environment.sleep(milliseconds)
    await new Promise<void>(resolve => setTimeout(resolve, milliseconds))
}

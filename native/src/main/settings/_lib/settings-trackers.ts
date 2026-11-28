// geschrieben nach: Seanime_Tracking_Dienste_Plan.md §4 (UI), Lauf L1
import type { TrackerOverview, TrackerService, TrackerServiceStatus } from "@/api/hooks/trackers.hooks"

/*
 * Logic of Settings › Tracking services without React: which services the page shows and in which order (Trakt is not one
 * of them), what a service's row says, and how often the sign-in is checked.
 */

/** The services on the page, in this order; anything else the core reports is left out */
export const SHOWN_TRACKERS: readonly TrackerService[] = ["simkl", "mdblist"]

export const TRACKER_NAMES: Record<TrackerService, string> = { simkl: "SIMKL", mdblist: "MDBList" }

/** A service the core did not report: not usable, nothing sent */
export function trackerFallback(service: TrackerService): TrackerServiceStatus {
    return { service, available: false, connected: false, signedOut: false, username: null, sendAuto: false, sendManual: false, waiting: 0, gaveUp: 0 }
}

/** One status per shown service, in the page's order */
export function shownTrackers(overview: TrackerOverview | null | undefined): TrackerServiceStatus[] {
    const services = overview?.services ?? []
    return SHOWN_TRACKERS.map(service => services.find(status => status.service === service) ?? trackerFallback(service))
}

export type TrackerRowState = "unavailable" | "connected" | "signedOut" | "notConnected"

export function trackerRowState(status: TrackerServiceStatus): TrackerRowState {
    if (!status.available) return "unavailable"
    if (status.connected) return "connected"
    if (status.signedOut) return "signedOut"
    return "notConnected"
}

/** The switches only matter once an account is kept */
export function trackerSwitchesShown(status: TrackerServiceStatus): boolean {
    const state = trackerRowState(status)
    return state === "connected" || state === "signedOut"
}

/** The service's own interval, never faster than every 2 s */
export function devicePollMs(intervalSeconds: number): number {
    return Math.max(2, Number.isFinite(intervalSeconds) ? intervalSeconds : 5) * 1000
}

export type DeviceFailure = "unavailable" | "unreachable" | "expired" | "denied"

/** The core's answer status of a failed device call: 409 not in this build, 410 no sign-in waiting any more */
export function deviceFailureOf(error: unknown): DeviceFailure {
    const status = (error as { response?: { status?: unknown } } | null)?.response?.status
    if (status === 409) return "unavailable"
    if (status === 410) return "expired"
    return "unreachable"
}

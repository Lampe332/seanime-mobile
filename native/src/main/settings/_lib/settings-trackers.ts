// geschrieben nach: Seanime_Tracking_Dienste_Plan.md §4 (UI), Lauf L1
import type { MdblistKeyStatus, MdblistListItem, MdblistRating, TrackerOverview, TrackerService, TrackerServiceStatus } from "@/api/hooks/trackers.hooks"
import type { Translate } from "@/lib/app-language"
import { intlLanguage } from "@/lib/i18n/format"

/*
 * Logic of Settings › Tracking services without React: which services the page shows and in which order, what a service's row says, and how often the sign-in is checked.
 */

/** The services on the page, in this order; anything else the core reports is left out */
export const SHOWN_TRACKERS: readonly TrackerService[] = ["trakt", "simkl", "mdblist"]

export const TRACKER_NAMES: Record<TrackerService, string> = { trakt: "Trakt", simkl: "SIMKL", mdblist: "MDBList" }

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
/** The service's page as one types it on another device: "https://simkl.com/pin/AB12/" → "simkl.com/pin/AB12" */
export function typedAddress(url: string): string {
    return url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "")
}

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

/** MDBList's sources on the anime page, in this order, by their own names */
export const MDBLIST_SOURCES = [
    { source: "imdb", name: "IMDb", digits: 1, unit: "" },
    { source: "tomatoes", name: "Rotten Tomatoes", digits: 0, unit: "%" },
    { source: "metacritic", name: "Metacritic", digits: 0, unit: "" },
    { source: "letterboxd", name: "Letterboxd", digits: 1, unit: "" },
] as const

/** "IMDb 8.9 · Rotten Tomatoes 100% · Letterboxd 4.5" in the app's number format; "" without a known rating */
export function mdblistRatingLine(ratings: readonly Pick<MdblistRating, "source" | "value">[], language: string): string {
    return MDBLIST_SOURCES.flatMap(({ source, name, digits, unit }) => {
        const rating = ratings.find(entry => entry.source === source)
        if (!rating || !(rating.value > 0)) return []
        const shown = new Intl.NumberFormat(intlLanguage(language), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(rating.value)
        return [`${name} ${shown}${unit}`]
    }).join(" · ")
}

/** the key row's note: today's allowance, or that MDBList refused the kept key */
/** The Disconnect question's text: MDBList is only read from, the others are sent to */
export function disconnectText(t: Translate, service: TrackerService): string {
    if (service === "mdblist") return t("This app stops reading ratings and lists from MDBList. Your key is removed from this device.", "Die App lädt dann keine Bewertungen und Listen mehr von MDBList. Dein Schlüssel wird von diesem Gerät entfernt.")
    return t("This app stops sending to {0}. Your list there stays as it is.", "Diese App sendet dann nichts mehr an {0}. Deine Liste dort bleibt, wie sie ist.").replace("{0}", TRACKER_NAMES[service])
}

export function mdblistAllowance(t: Translate, status: MdblistKeyStatus | undefined): string | undefined {
    if (status?.valid === false) return t("This key was not accepted.", "Dieser Schlüssel wurde nicht angenommen.")
    if (!status?.limits) return undefined
    return t("{0} of {1} requests used today", "Heute {0} von {1} Anfragen verbraucht")
        .replace("{0}", String(status.limits.used)).replace("{1}", String(status.limits.requests))
}

/** "Movie" or "Series" for MDBList's mediatype ("movie", "show"); null for anything else */
export function mdblistKind(t: Translate, mediatype: string | null): string | null {
    if (mediatype === "movie") return t("Movie", "Film")
    if (mediatype === "show") return t("Series", "Serie")
    return null
}

/** A list title's line under its name: "2019, Series"; "" without a year or a known type */
export function mdblistItemNote(t: Translate, item: Pick<MdblistListItem, "year" | "mediatype">): string {
    const year = item.year !== null && item.year > 0 ? String(item.year) : null
    return [year, mdblistKind(t, item.mediatype)].filter(Boolean).join(", ")
}

/** The rank in front of a list title: "12"; "" without one */
export function mdblistRank(rank: number | null): string {
    return rank !== null && Number.isFinite(rank) && rank > 0 ? String(Math.round(rank)) : ""
}

/** The search tab with the title typed in; `at` makes a second tap on the same title search again */
export function mdblistSearchHref(title: string, at: number): `/search?q=${string}` {
    return `/search?q=${encodeURIComponent(title.trim())}&at=${at}`
}

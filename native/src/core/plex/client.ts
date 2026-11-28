// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 Plex (Kopfzeilen, Antwort `MediaContainer`), Plex Media Server API https://developer.plex.tv/pms/ und "Authenticating with Plex" https://forums.plex.tv/t/authenticating-with-plex/609370

import type { HttpFetch } from "../anilist/client"
import type { JellyfinIdentity } from "../jellyfin/client"

/*
 * The client of Plex (plex.tv and a Plex Media Server): the header lines, one call, its failure. Own rules:
 *
 * - Every call carries `X-Plex-Product`, `-Version`, `-Client-Identifier`, `-Platform: Android`, `-Device`, `-Device-Name`,
 *   `Accept: application/json` and, once known, `X-Plex-Token`.
 * - The token never goes into an address, and a failure names the status or the time limit, never the address.
 * - Any status other than 2xx, an answer that is not JSON or a timeout (10 s, or the caller's): `PlexFailure`.
 */

type Json = Record<string, unknown>

export const PLEX_PRODUCT = "Seanime Mobile"
export const PLEX_TIMEOUT_MS = 10_000

/** Who asks: the app on this device (`deviceId` is the Plex client identifier) */
export type PlexIdentity = Pick<JellyfinIdentity, "device" | "deviceId" | "version">

/** Plex could not be asked or did not answer usefully */
export class PlexFailure extends Error {
    readonly status: number

    constructor(message: string, status: number) {
        super(message)
        this.name = "PlexFailure"
        this.status = status
    }
}

export const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)
export const text = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "")
export const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null)
export const records = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isRecord) : [])

/** The header lines of every call; without a token (before signing in) `X-Plex-Token` is left out */
export function plexHeaders(identity: PlexIdentity, token?: string): Record<string, string> {
    const headers: Record<string, string> = {
        "X-Plex-Product": PLEX_PRODUCT,
        "X-Plex-Version": identity.version,
        "X-Plex-Client-Identifier": identity.deviceId,
        "X-Plex-Platform": "Android",
        "X-Plex-Device": identity.device,
        "X-Plex-Device-Name": identity.device,
        Accept: "application/json",
    }
    if (token) headers["X-Plex-Token"] = token
    return headers
}

/** The address of a path on a server or plex.tv, with its query (empty values left out); a trailing slash of the base is dropped */
export function plexUrl(base: string, path: string, query: Record<string, string | number | boolean | undefined> = {}): string {
    const pairs = Object.entries(query)
        .filter((pair): pair is [string, string | number | boolean] => pair[1] !== undefined && pair[1] !== "")
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    return base.replace(/\/+$/, "") + path + (pairs.length ? `?${pairs.join("&")}` : "")
}

export interface PlexAsk {
    method?: string
    token?: string
    timeoutMs?: number
    /** Extra header lines (paging) */
    headers?: Record<string, string>
    /** Only the status counts (timeline and scrobble may answer XML) */
    ignoreBody?: boolean
}

/** One call; answers the parsed JSON, or null for an answer without content */
export async function askPlex(fetch: HttpFetch, url: string, identity: PlexIdentity, options: PlexAsk = {}): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? PLEX_TIMEOUT_MS)
    // the time limit holds even for a fetch that does not listen to the signal
    const late = new Promise<never>((_resolve, reject) => controller.signal.addEventListener("abort", () => reject(new PlexFailure("Plex did not answer in time", 0))))
    try {
        const headers = { ...plexHeaders(identity, options.token), ...options.headers }
        const response = await Promise.race([fetch(url, { method: options.method ?? "GET", headers, signal: controller.signal }), late])
        if (response.status < 200 || response.status > 299) throw new PlexFailure(`Plex answered ${response.status}`, response.status)
        if (options.ignoreBody) return null
        const body = await Promise.race([response.text(), late])
        return body.trim() === "" ? null : JSON.parse(body)
    }
    catch (error) {
        if (error instanceof PlexFailure) throw error
        throw new PlexFailure(error instanceof SyntaxError ? "Plex answered without JSON" : "Plex could not be asked", 0)
    }
    finally {
        clearTimeout(timer)
    }
}

/** The `MediaContainer` of a server answer, {} when there is none */
export const containerOf = (raw: unknown): Json => (isRecord(raw) && isRecord(raw.MediaContainer) ? raw.MediaContainer : {})

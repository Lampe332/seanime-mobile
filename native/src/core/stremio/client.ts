// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/requests/defineStreamHandler.md: GET <basis>/stream/{type}/{id}.json, Antwort { streams: [] }) und docs/api/responses/manifest.md; kein Addon-Quelltext

import type { HttpFetch } from "../anilist/client"
import { CoreError } from "../errors"

/*
 * Asking a stream addon over its protocol. The addon's address often holds the user's keys, so it is never part of an
 * error text: errors name only what went wrong. Every request has a timeout (AbortController), the answer is read as
 * text of at most ANSWER_MAX_CHARS and parsed in a try/catch; anything else than a 200 with JSON is a CoreError.
 */

type Json = Record<string, unknown>

/** An addon's answer larger than this is refused (about 2 MB of text) */
export const ANSWER_MAX_CHARS = 2 * 1024 * 1024
export const STREAMS_TIMEOUT_MS = 25_000

export const ADDON_TIMEOUT = "The addon did not answer in time"
export const ADDON_UNREACHABLE = "The addon could not be reached"
export const ADDON_NOT_JSON = "The addon's answer is not valid"
export const ADDON_TOO_LARGE = "The addon's answer is too large"

export function isRecord(value: unknown): value is Json {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** GETs `url` and returns its parsed JSON object; every failure is a CoreError without the address */
export async function askAddon(fetch: HttpFetch, url: string, timeoutMs: number): Promise<Json> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let status: number
    let body: string
    try {
        const response = await fetch(url, { method: "GET", headers: { Accept: "application/json" }, signal: controller.signal })
        status = response.status
        body = status === 200 ? await response.text() : ""
    }
    catch {
        throw new CoreError(controller.signal.aborted ? ADDON_TIMEOUT : ADDON_UNREACHABLE, controller.signal.aborted ? 504 : 502)
    }
    finally {
        clearTimeout(timer)
    }
    if (status !== 200) throw new CoreError(`The addon answered with status ${status}`, 502)
    if (body.length > ANSWER_MAX_CHARS) throw new CoreError(ADDON_TOO_LARGE, 502)
    let parsed: unknown
    try {
        parsed = JSON.parse(body)
    }
    catch {
        throw new CoreError(ADDON_NOT_JSON, 502)
    }
    if (!isRecord(parsed)) throw new CoreError(ADDON_NOT_JSON, 502)
    return parsed
}

/** The stream address of one item: `<base>/stream/<type>/<id>.json`, the colons of the id kept */
export function streamUrlOf(base: string, type: string, id: string): string {
    return `${base}/stream/${encodeURIComponent(type)}/${encodeURIComponent(id).replace(/%3A/g, ":")}.json`
}

/** The addon's streams for one item, as it sent them (sourcesOfStreams in streams.ts reads them) */
export async function fetchStreams(fetch: HttpFetch, base: string, type: string, id: string, timeoutMs: number = STREAMS_TIMEOUT_MS): Promise<unknown[]> {
    const answer = await askAddon(fetch, streamUrlOf(base, type, id), timeoutMs)
    if (!Array.isArray(answer.streams)) throw new CoreError(ADDON_NOT_JSON, 502)
    return answer.streams
}

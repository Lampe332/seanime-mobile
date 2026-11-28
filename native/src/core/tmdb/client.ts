// geschrieben nach: öffentliche TMDB-Doku (developer.themoviedb.org: Basis https://api.themoviedb.org/3, "API Read Access Token" als Authorization: Bearer, GET /authentication, 401 bei falschem Token, 429 mit Retry-After); tvmaze/client.ts; kein Server-Quelltext

import type { HttpFetch } from "../anilist/client"
import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"

/*
 * The client of TMDB, a third source of pictures and episode titles (plan "Medienserver und Metadaten" §5). TMDB needs
 * a key: the user's own "API Read Access Token", kept in the secured storage. Without one TMDB is off and nothing is
 * asked. The token goes only into the Authorization header, never into an address, an error text or a log.
 */

export const TMDB_URL = "https://api.themoviedb.org/3"
/** The user's TMDB read access token in the secured storage; stays on the device (not in the sync package) */
export const TMDB_TOKEN_SECRET = "seanime-tmdb-token"
export const TMDB_TOKEN_INVALID = "The TMDB token is not valid"

const TIMEOUT_MS = 10_000
/** A 429 is asked once more after Retry-After, when that is at most this long; else the error */
const LONGEST_RETRY_MS = 5_000
/** A 429 without Retry-After waits this long */
const DEFAULT_RETRY_MS = 1_000

export type TmdbClient = {
    fetch: HttpFetch
    token: string
    sleep?: (milliseconds: number) => Promise<void>
}

const sleepFor = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds))

/** The user's token, or null: TMDB is off */
export async function tmdbToken(environment: Pick<CoreEnvironment, "secret">): Promise<string | null> {
    const kept = await environment.secret(TMDB_TOKEN_SECRET).catch(() => null)
    const token = kept?.trim()
    return token ? token : null
}

/** How long to wait before the one more request after a 429; null: no more request */
export function tmdbRetryWait(retryAfter: string | null): number | null {
    if (retryAfter === null || retryAfter.trim() === "") return DEFAULT_RETRY_MS
    const seconds = Number(retryAfter)
    if (!Number.isFinite(seconds) || seconds < 0) return DEFAULT_RETRY_MS
    const wait = seconds * 1000
    return wait <= LONGEST_RETRY_MS ? wait : null
}

/** GET of a TMDB path ("/tv/1/images"); the parsed JSON. Throws CoreError for everything that went wrong. */
export async function askTmdb(client: TmdbClient, path: string): Promise<unknown> {
    const sleep = client.sleep ?? sleepFor
    for (let attempt = 0; ; attempt++) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
        let status: number
        let text: string
        let retryAfter: string | null
        try {
            const response = await client.fetch(TMDB_URL + path, {
                method: "GET",
                headers: { Accept: "application/json", Authorization: `Bearer ${client.token}` },
                signal: controller.signal,
            })
            status = response.status
            retryAfter = response.headers.get("Retry-After")
            text = await response.text()
        }
        catch {
            throw new CoreError("TMDB could not be reached", 503)
        }
        finally {
            clearTimeout(timer)
        }

        if (status === 401) throw new CoreError(TMDB_TOKEN_INVALID, 422)
        if (status === 429) {
            const wait = tmdbRetryWait(retryAfter)
            if (attempt === 0 && wait !== null) {
                await sleep(wait)
                continue
            }
            throw new CoreError("TMDB's rate limit is reached", 429)
        }
        if (status === 404) throw new CoreError("Not Found.", 404)
        if (status !== 200) throw new CoreError(`TMDB answered ${status}`, 502)
        try {
            return JSON.parse(text) as unknown
        }
        catch {
            throw new CoreError("TMDB's answer could not be read", 502)
        }
    }
}

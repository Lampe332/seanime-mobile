// geschrieben nach: offizielle Doku api.simkl.org (Device-Flow V2, Scrobble, /sync/history, IDs) und Seanime_Tracking_Dienste_Plan.md §2, §4; Antworten erfunden (simkl.invented.json)

import { registerTrackerAdapter, simklClientId } from "./config"
import type { TrackerIds, TrackerItem } from "./ids"
import { retryAfterSecondsOf } from "./queue"
import type { DeviceCheck, DeviceCode, SendAnswer, TrackerAdapter, TrackerEntry, TrackerEnvironment, TrackerSession } from "./types"

/*
 * SIMKL: device sign-in (AUTH V2, scope "media:read media:write", no secret), access token 7 days with a sliding refresh
 * token, live scrobbles (start, pause, stop; no heartbeats) and /sync/history in batches of 50. Every request carries client_id, app-name and app-version in the URL and our own User-Agent. Tokens never go
 * into a log line, only paths and statuses do.
 */

export const SIMKL_API = "https://api.simkl.com"
export const SIMKL_APP_NAME = "seanime-mobile"
export const SIMKL_BATCH = 50
export const SIMKL_SCOPE = "media:read media:write"
/** SIMKL's access token lives 7 days (the refresh token 180, sliding) */
export const SIMKL_ACCESS_MS = 7 * 24 * 60 * 60 * 1000
const TIMEOUT_MS = 15_000

export type SimklScrobbleAction = "start" | "pause" | "stop"

/** what the queue keeps for one watched episode or movie */
export type SimklHistoryPayload = { item: TrackerItem, watchedAt: number }

export function simklVersionOf(environment: TrackerEnvironment): string {
    const build = (environment.appBuild?.() ?? "").trim()
    const version = /^\d[\w.+-]*/.exec(build)?.[0]
    return version ?? "unknown"
}

export function simklUrl(path: string, environment: TrackerEnvironment): string {
    const query = new URLSearchParams({ "client_id": simklClientId(), "app-name": SIMKL_APP_NAME, "app-version": simklVersionOf(environment) })
    return `${SIMKL_API}${path}?${query.toString()}`
}

type Answer = { status: number, json: Record<string, unknown>, retryAfter: string | null }

async function ask(
    path: string,
    environment: TrackerEnvironment,
    options: { form?: Record<string, string>, json?: unknown, session?: TrackerSession, method?: "GET" | "POST" },
): Promise<Answer> {
    const headers: Record<string, string> = {
        "User-Agent": `${SIMKL_APP_NAME}/${simklVersionOf(environment)}`,
        "Accept": "application/json",
    }
    let body: string | undefined
    if (options.form) {
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        body = new URLSearchParams(options.form).toString()
    } else if (options.json !== undefined) {
        headers["Content-Type"] = "application/json"
        body = JSON.stringify(options.json)
    }
    if (options.session) headers.Authorization = `Bearer ${options.session.access}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
        const response = await environment.fetch(simklUrl(path, environment), { method: options.method ?? "POST", headers, body, signal: controller.signal })
        const raw = await response.text().catch(() => "")
        let json: Record<string, unknown> = {}
        try {
            const parsed: unknown = raw ? JSON.parse(raw) : {}
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) json = parsed as Record<string, unknown>
        } catch {
            // not JSON: only the status counts
        }
        return { status: response.status, json, retryAfter: response.headers.get("Retry-After") }
    } finally {
        clearTimeout(timer)
    }
}

function text(value: unknown): string | null {
    return typeof value === "string" && value ? value : null
}

function sessionOfAnswer(json: Record<string, unknown>, environment: TrackerEnvironment, previous?: TrackerSession): TrackerSession | null {
    const access = text(json.access_token)
    if (!access) return null
    const lifetime = typeof json.expires_in === "number" && json.expires_in > 0 ? json.expires_in * 1000 : SIMKL_ACCESS_MS
    // the refresh token slides and is not rotated: without a new one the old one stays
    return { access, refresh: text(json.refresh_token) ?? previous?.refresh ?? null, expiresAt: environment.now() + lifetime }
}

async function requestCode(environment: TrackerEnvironment): Promise<DeviceCode> {
    const answer = await ask("/oauth2/device", environment, { form: { client_id: simklClientId(), scope: SIMKL_SCOPE } })
    const deviceCode = text(answer.json.device_code)
    const userCode = text(answer.json.user_code)
    if (answer.status !== 200 || !deviceCode || !userCode) throw new Error(`SIMKL answered ${answer.status} for a device code`)
    const number = (value: unknown, fallback: number) => typeof value === "number" && value > 0 ? value : fallback
    return {
        deviceCode,
        userCode,
        verificationUrl: text(answer.json.verification_uri_complete) ?? text(answer.json.verification_uri) ?? "https://simkl.com/pin",
        expiresIn: number(answer.json.expires_in, 900),
        interval: number(answer.json.interval, 5),
    }
}

async function checkCode(deviceCode: string, environment: TrackerEnvironment): Promise<DeviceCheck> {
    const answer = await ask("/oauth2/token", environment, {
        form: { grant_type: "urn:ietf:params:oauth:grant-type:device_code", client_id: simklClientId(), device_code: deviceCode },
    })
    if (answer.status === 200) {
        const session = sessionOfAnswer(answer.json, environment)
        return session ? { state: "done", session } : { state: "pending" }
    }
    const error = text(answer.json.error)
    if (error === "slow_down") return { state: "slow_down" }
    if (error === "expired_token") return { state: "expired" }
    if (error === "access_denied") return { state: "denied" }
    if (answer.status === 401 || error === "invalid_client") {
        console.log("[Core] info tracker: simkl refused the client id (invalid_client)")
        return { state: "denied" }
    }
    return { state: "pending" }
}

async function refresh(session: TrackerSession, environment: TrackerEnvironment): Promise<TrackerSession | null> {
    if (!session.refresh) return null
    const answer = await ask("/oauth2/token", environment, { form: { grant_type: "refresh_token", client_id: simklClientId(), refresh_token: session.refresh } })
    if (answer.status !== 200) {
        console.log(`[Core] info tracker: simkl refresh answered ${answer.status}`)
        // only these refuse the sign-in itself; no answer, a limit or a server error says nothing about it
        if (answer.status === 400 || answer.status === 401) return null
        throw new Error(`simkl refresh answered ${answer.status}`)
    }
    return sessionOfAnswer(answer.json, environment, session)
}

async function username(session: TrackerSession, environment: TrackerEnvironment): Promise<string | null> {
    const answer = await ask("/users/settings", environment, { session, method: "GET" })
    if (answer.status !== 200) return null
    const user = answer.json.user
    return user && typeof user === "object" ? text((user as Record<string, unknown>).name) : null
}

export type SimklIds = { anilist?: string, mal?: string, anidb?: string }

/** anime-native ids only (episode number without season): AniList and MAL together when there, AniDB only without both */
export function simklIdsOf(ids: TrackerIds): SimklIds | null {
    const own: SimklIds = {}
    if (ids.anilist) own.anilist = String(ids.anilist)
    if (ids.mal) own.mal = String(ids.mal)
    if (!own.anilist && !own.mal && ids.anidb) own.anidb = String(ids.anidb)
    return Object.keys(own).length > 0 ? own : null
}

function isPayload(value: unknown): value is SimklHistoryPayload {
    const payload = value as SimklHistoryPayload | null
    return !!payload && typeof payload === "object" && !!payload.item && typeof payload.watchedAt === "number"
}

export type SimklHistoryBody = { anime: { ids: SimklIds, episodes: { number: number, watched_at: string }[] }[], movies?: { ids: SimklIds, watched_at: string }[] }

/** POST /sync/history, plural: one "anime" item per title with all its episodes (number only, no season) */
export function simklHistoryBody(entries: TrackerEntry[]): SimklHistoryBody {
    const movies: { ids: SimklIds, watched_at: string }[] = []
    const shows = new Map<string, SimklHistoryBody["anime"][number]>()
    for (const entry of entries) {
        if (!isPayload(entry.payload)) continue
        const { item, watchedAt } = entry.payload
        const ids = simklIdsOf(item.ids)
        if (!ids) continue
        const watched = new Date(watchedAt).toISOString()
        if (item.kind === "movie") {
            movies.push({ ids, watched_at: watched })
            continue
        }
        const key = JSON.stringify(ids)
        const show = shows.get(key) ?? { ids, episodes: [] }
        show.episodes.push({ number: item.episode.number, watched_at: watched })
        shows.set(key, show)
    }
    const body: SimklHistoryBody = { anime: [...shows.values()] }
    if (movies.length > 0) body.movies = movies
    return body
}

async function send(entries: TrackerEntry[], session: TrackerSession, environment: TrackerEnvironment): Promise<SendAnswer> {
    const body = simklHistoryBody(entries.slice(0, SIMKL_BATCH))
    // nothing SIMKL could match: counts as done
    if (body.anime.length === 0 && !body.movies) return { status: 200 }
    const answer = await ask("/sync/history", environment, { session, json: body })
    if (answer.status >= 300) console.log(`[Core] info tracker: simkl /sync/history answered ${answer.status}`)
    return { status: answer.status, retryAfterSeconds: retryAfterSecondsOf(answer.retryAfter, environment.now()) }
}

export function simklScrobbleBody(item: TrackerItem, progress: number): Record<string, unknown> | null {
    const ids = simklIdsOf(item.ids)
    if (!ids) return null
    // 0..100 with at most two decimals
    const rounded = Math.round(Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0)) * 100) / 100
    if (item.kind === "movie") return { progress: rounded, movie: { ids } }
    return { progress: rounded, anime: { ids }, episode: { number: item.episode.number } }
}

/** live, never kept for later: an old start or pause is worth nothing. A stop at 80 or more marks as watched, below only pauses. Status 0 is a network error */
export async function simklScrobble(action: SimklScrobbleAction, item: TrackerItem, progress: number, session: TrackerSession, environment: TrackerEnvironment): Promise<number> {
    const body = simklScrobbleBody(item, progress)
    if (!body) return 400
    try {
        const answer = await ask(`/scrobble/${action}`, environment, { session, json: body })
        if (answer.status >= 300) console.log(`[Core] info tracker: simkl scrobble ${action} answered ${answer.status}`)
        return answer.status
    } catch {
        return 0
    }
}

export const simklAdapter: TrackerAdapter = { service: "simkl", batchSize: SIMKL_BATCH, requestCode, checkCode, refresh, send, username }

export function registerSimkl() {
    registerTrackerAdapter(simklAdapter)
}

registerSimkl()

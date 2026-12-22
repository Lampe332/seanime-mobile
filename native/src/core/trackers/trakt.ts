// geschrieben nach: offizielle Doku developer.trakt.tv / trakt.docs.apiary.io (Device-Flow, Refresh, Users, Scrobble, Sync History) und Seanime_Tracking_Dienste_Plan.md §2, §4; ohne Client-Secret (Trakt vergibt keins mehr), Antworten erfunden (trakt.invented.json)

import { registerTrackerAdapter, traktClientId } from "./config"
import type { TrackerItem } from "./ids"
import { retryAfterSecondsOf } from "./queue"
import type { DeviceCheck, DeviceCode, SendAnswer, TrackerAdapter, TrackerEntry, TrackerEnvironment, TrackerSession } from "./types"

/*
 * Trakt: device sign-in without a client secret, an access token of 24 hours with a rotating refresh token. Every request
 * carries trakt-api-version 2, trakt-api-key (the public client id) and our own User-Agent. Tokens never go into a log
 * line, only paths and statuses do.
 */

export const TRAKT_API = "https://api.trakt.tv"
export const TRAKT_APP_NAME = "seanime-mobile"
export const TRAKT_REDIRECT = "urn:ietf:wg:oauth:2.0:oob"
/** Trakt's access token lives 24 hours since March 2025; expires_in wins when given */
export const TRAKT_ACCESS_MS = 24 * 60 * 60 * 1000
const TIMEOUT_MS = 15_000
/** history entries per request */
export const TRAKT_BATCH = 50

export type TraktScrobbleAction = "start" | "pause" | "stop"
/** what the queue keeps for a watched episode */
export type TraktHistoryPayload = { item: TrackerItem, watchedAt: number }

export function traktVersionOf(environment: TrackerEnvironment): string {
    const build = (environment.appBuild?.() ?? "").trim()
    return /^\d[\w.+-]*/.exec(build)?.[0] ?? "unknown"
}

type Answer = { status: number, json: unknown, retryAfter: string | null }

async function ask(path: string, environment: TrackerEnvironment, options: { json?: unknown, session?: TrackerSession, method?: "GET" | "POST" }): Promise<Answer> {
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": `${TRAKT_APP_NAME}/${traktVersionOf(environment)}`,
        "trakt-api-version": "2",
        "trakt-api-key": traktClientId(),
    }
    if (options.session) headers.Authorization = `Bearer ${options.session.access}`
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
        const body = options.json === undefined ? undefined : JSON.stringify(options.json)
        const response = await environment.fetch(`${TRAKT_API}${path}`, { method: options.method ?? "POST", headers, body, signal: controller.signal })
        const raw = await response.text().catch(() => "")
        let json: unknown = {}
        try {
            json = raw ? JSON.parse(raw) : {}
        } catch {
            // not JSON: only the status counts
        }
        return { status: response.status, json, retryAfter: response.headers.get("Retry-After") }
    } finally {
        clearTimeout(timer)
    }
}

function record(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function text(value: unknown): string | null {
    return typeof value === "string" && value ? value : null
}

function sessionOfAnswer(value: unknown, environment: TrackerEnvironment): TrackerSession | null {
    const json = record(value)
    const access = text(json.access_token)
    if (!access) return null
    const lifetime = typeof json.expires_in === "number" && json.expires_in > 0 ? json.expires_in * 1000 : TRAKT_ACCESS_MS
    // the refresh token rotates: the new one replaces the old one
    return { access, refresh: text(json.refresh_token), expiresAt: environment.now() + lifetime }
}

async function requestCode(environment: TrackerEnvironment): Promise<DeviceCode> {
    const answer = await ask("/oauth/device/code", environment, { json: { client_id: traktClientId() } })
    const json = record(answer.json)
    const deviceCode = text(json.device_code)
    const userCode = text(json.user_code)
    if (answer.status !== 200 || !deviceCode || !userCode) throw new Error(`Trakt answered ${answer.status} for a device code`)
    const number = (value: unknown, fallback: number) => typeof value === "number" && value > 0 ? value : fallback
    return {
        deviceCode,
        userCode,
        verificationUrl: text(json.verification_url) ?? "https://trakt.tv/activate",
        expiresIn: number(json.expires_in, 600),
        interval: number(json.interval, 5),
    }
}

/** 400 waiting, 404 unknown code, 409 already used, 410 expired, 418 declined, 429 too fast */
async function checkCode(deviceCode: string, environment: TrackerEnvironment): Promise<DeviceCheck> {
    const answer = await ask("/oauth/device/token", environment, { json: { code: deviceCode, client_id: traktClientId() } })
    if (answer.status === 200) {
        const session = sessionOfAnswer(answer.json, environment)
        return session ? { state: "done", session } : { state: "pending" }
    }
    if (answer.status === 429) return { state: "slow_down" }
    if (answer.status === 404 || answer.status === 409 || answer.status === 410) return { state: "expired" }
    if (answer.status === 418) return { state: "denied" }
    if (answer.status === 401 || answer.status === 403) {
        console.log(`[Core] info tracker: trakt refused the client id (${answer.status})`)
        return { state: "denied" }
    }
    return { state: "pending" }
}

async function refresh(session: TrackerSession, environment: TrackerEnvironment): Promise<TrackerSession | null> {
    if (!session.refresh) return null
    const answer = await ask("/oauth/token", environment, {
        json: { refresh_token: session.refresh, client_id: traktClientId(), redirect_uri: TRAKT_REDIRECT, grant_type: "refresh_token" },
    })
    if (answer.status !== 200) {
        console.log(`[Core] info tracker: trakt refresh answered ${answer.status}`)
        // only these refuse the sign-in itself; no answer, a limit or a server error says nothing about it
        if (answer.status === 400 || answer.status === 401) return null
        throw new Error(`trakt refresh answered ${answer.status}`)
    }
    return sessionOfAnswer(answer.json, environment)
}

async function username(session: TrackerSession, environment: TrackerEnvironment): Promise<string | null> {
    const answer = await ask("/users/settings", environment, { session, method: "GET" })
    if (answer.status !== 200) return null
    const user = record(record(answer.json).user)
    return text(user.username) ?? text(user.name)
}

type TvdbIds = { tvdb: number }
export type TraktEpisodeRef = { episode: { ids: TvdbIds } } | { show: { ids: TvdbIds }, episode: { season: number, number: number } }

/** the episode by its own TVDB id, else the show by its TVDB id with season and number; movies are not sent */
export function traktEpisodeOf(item: TrackerItem): TraktEpisodeRef | null {
    if (item.kind !== "show") return null
    if (item.episode.tvdb) return { episode: { ids: { tvdb: item.episode.tvdb } } }
    if (item.ids.tvdb && item.episode.season) return { show: { ids: { tvdb: item.ids.tvdb } }, episode: { season: item.episode.season, number: item.episode.number } }
    return null
}

function isPayload(value: unknown): value is TraktHistoryPayload {
    const payload = value as TraktHistoryPayload | null
    return !!payload && typeof payload === "object" && !!payload.item && typeof payload.watchedAt === "number"
}

type Watched = { number: number, watched_at: string }
export type TraktHistoryBody = {
    episodes?: { ids: TvdbIds, watched_at: string }[]
    shows?: { ids: TvdbIds, seasons: { number: number, episodes: Watched[] }[] }[]
}

/** POST /sync/history: episodes known by their own TVDB id alone, the others under their show and season */
export function traktHistoryBody(entries: TrackerEntry[]): TraktHistoryBody {
    const episodes: NonNullable<TraktHistoryBody["episodes"]> = []
    const shows = new Map<number, NonNullable<TraktHistoryBody["shows"]>[number]>()
    for (const entry of entries) {
        if (!isPayload(entry.payload)) continue
        const ref = traktEpisodeOf(entry.payload.item)
        if (!ref) continue
        const watched = new Date(entry.payload.watchedAt).toISOString()
        if (!("show" in ref)) {
            episodes.push({ ids: ref.episode.ids, watched_at: watched })
            continue
        }
        const show = shows.get(ref.show.ids.tvdb) ?? { ids: ref.show.ids, seasons: [] }
        let season = show.seasons.find(one => one.number === ref.episode.season)
        if (!season) {
            season = { number: ref.episode.season, episodes: [] }
            show.seasons.push(season)
        }
        season.episodes.push({ number: ref.episode.number, watched_at: watched })
        shows.set(ref.show.ids.tvdb, show)
    }
    const body: TraktHistoryBody = {}
    if (episodes.length > 0) body.episodes = episodes
    if (shows.size > 0) body.shows = [...shows.values()]
    return body
}

async function send(entries: TrackerEntry[], session: TrackerSession, environment: TrackerEnvironment): Promise<SendAnswer> {
    const body = traktHistoryBody(entries.slice(0, TRAKT_BATCH))
    // nothing Trakt could match: counts as done
    if (!body.episodes && !body.shows) return { status: 200 }
    const answer = await ask("/sync/history", environment, { session, json: body })
    if (answer.status >= 300) console.log(`[Core] info tracker: trakt /sync/history answered ${answer.status}`)
    return { status: answer.status, retryAfterSeconds: retryAfterSecondsOf(answer.retryAfter, environment.now()) }
}

export function traktScrobbleBody(item: TrackerItem, progress: number): Record<string, unknown> | null {
    const ref = traktEpisodeOf(item)
    if (!ref) return null
    // 0..100 with at most two decimals
    const rounded = Math.round(Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0)) * 100) / 100
    return { progress: rounded, ...ref }
}

/** live, never kept for later. A stop at 80 or more marks as watched, below only pauses; 409 is already scrobbled. Status 0 is a network error */
export async function traktScrobble(action: TraktScrobbleAction, item: TrackerItem, progress: number, session: TrackerSession, environment: TrackerEnvironment): Promise<number> {
    const body = traktScrobbleBody(item, progress)
    if (!body) return 400
    try {
        const answer = await ask(`/scrobble/${action}`, environment, { session, json: body })
        if (answer.status >= 300 && answer.status !== 409) console.log(`[Core] info tracker: trakt scrobble ${action} answered ${answer.status}`)
        return answer.status
    } catch {
        return 0
    }
}

export const traktAdapter: TrackerAdapter = { service: "trakt", batchSize: TRAKT_BATCH, requestCode, checkCode, refresh, send, username }

export function registerTrakt() {
    registerTrackerAdapter(traktAdapter)
}

registerTrakt()

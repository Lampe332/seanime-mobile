// geschrieben nach: offizielle Doku developer.trakt.tv / trakt.docs.apiary.io (Device-Flow, Refresh, Users) und Seanime_Tracking_Dienste_Plan.md §2, §4; ohne Client-Secret (Trakt vergibt keins mehr), Antworten erfunden (trakt.invented.json)

import { registerTrackerAdapter, traktClientId } from "./config"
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
        return null
    }
    return sessionOfAnswer(answer.json, environment)
}

async function username(session: TrackerSession, environment: TrackerEnvironment): Promise<string | null> {
    const answer = await ask("/users/settings", environment, { session, method: "GET" })
    if (answer.status !== 200) return null
    const user = record(record(answer.json).user)
    return text(user.username) ?? text(user.name)
}

/** sending comes with the scrobble step (L4); until then nothing is queued for Trakt, so nothing waits */
async function send(_entries: TrackerEntry[], _session: TrackerSession, _environment: TrackerEnvironment): Promise<SendAnswer> {
    return { status: 200 }
}

export const traktAdapter: TrackerAdapter = { service: "trakt", requestCode, checkCode, refresh, send, username }

export function registerTrakt() {
    registerTrackerAdapter(traktAdapter)
}

registerTrakt()

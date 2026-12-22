// geschrieben nach: Bauplan MAL Teil A (Stück S1, Abschnitt 5 Rate-Limits und Fehler), Muster core/trackers/queue.ts (liveSession, RENEW_AHEAD_MS) und core/trackers/simkl.ts (Zeitgrenze); MAL-Angaben aus der öffentlichen API-Doku, bis S6 unbelegt

import { eq } from "drizzle-orm"
import { malState } from "../database/schema"
import type { CoreEnvironment } from "../registry"
import { backoffMs, waitFor } from "../trackers/config"
import { retryAfterSecondsOf } from "../trackers/queue"
import {
    MAL_API_URL, MAL_GAP_MS, MAL_LONGEST_WAIT_MS, MAL_RENEW_AHEAD_MS, MAL_SESSION_SECRET, MAL_TIMEOUT_MS, MAL_TOKEN_URL, malClientId,
} from "./config"

/*
 * The one way to MyAnimeList: every request of the app (token and data, reading and writing) waits its turn on one
 * timeline, 1.1 s apart, 15 s at most. 429 (or 403 with a page instead of JSON, prüfen) waits Retry-After or 5 s doubled,
 * but never longer than 10 s. A 401 renews the sign-in once and repeats; renewing runs once at a time. A refused renewal
 * signs the user out (`mal_state.signed_out`), nothing is tried again. No token, code or verifier is ever logged or put
 * into an error's text.
 */

export type MalSession = { access: string, refresh: string | null, expiresAt: number | null }
export type MalFailureKind = "unreachable" | "refused" | "signedOut" | "notFound"
type Json = Record<string, unknown>
type Answer = { status: number, text: string, retryAfter: string | null }
type Init = { method: string, headers: Record<string, string>, body?: string }

export class MalFailure extends Error {
    readonly kind: MalFailureKind
    readonly status: number

    constructor(kind: MalFailureKind, status: number, message: string) {
        super(message)
        this.name = "MalFailure"
        this.kind = kind
        this.status = status
    }
}

const MOST_TRIES = 3
let lastAt: number | null = null
let line: Promise<unknown> = Promise.resolve()
let renewing: Promise<MalSession | null> | null = null

/** Tests start from an empty timeline */
export function forgetMalClient() {
    lastAt = null
    line = Promise.resolve()
    renewing = null
}

async function once(environment: CoreEnvironment, url: string, init: Init): Promise<Answer> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), MAL_TIMEOUT_MS)
    try {
        const response = await environment.fetch(url, { ...init, signal: controller.signal })
        return { status: response.status, text: await response.text(), retryAfter: response.headers.get("retry-after") }
    } catch {
        return { status: 0, text: "", retryAfter: null }
    } finally {
        clearTimeout(timer)
    }
}

function isJson(text: string): boolean {
    try {
        JSON.parse(text)
        return true
    } catch {
        return false
    }
}

/** Too many requests: 429, or 403 with a block page instead of JSON (prüfen, S6) */
const blocked = (answer: Answer) => answer.status === 429 || (answer.status === 403 && !isJson(answer.text))

async function send(environment: CoreEnvironment, url: string, init: Init): Promise<Answer> {
    for (let tries = 1; ; tries++) {
        if (lastAt !== null) await waitFor(lastAt + MAL_GAP_MS - environment.now(), environment)
        lastAt = environment.now()
        const answer = await once(environment, url, init)
        if (!blocked(answer) || tries >= MOST_TRIES) return answer
        const seconds = retryAfterSecondsOf(answer.retryAfter, environment.now())
        const wait = seconds !== undefined ? seconds * 1000 : backoffMs(tries)
        if (wait > MAL_LONGEST_WAIT_MS) return answer
        await waitFor(wait, environment)
    }
}

/** One request on the app's one timeline to MAL */
function onTimeline(environment: CoreEnvironment, url: string, init: Init): Promise<Answer> {
    const run = line.then(() => send(environment, url, init))
    line = run.catch(() => undefined)
    return run
}

/** MAL's short error code (`invalid_grant`, `not_found`), never anything else of the answer */
function codeOf(text: string): string | null {
    try {
        const error = (JSON.parse(text) as Json | null)?.error
        return typeof error === "string" && /^[a-z_]{1,40}$/.test(error) ? error : null
    } catch {
        return null
    }
}

function failureOf(answer: Answer, what: string, forToken = false): MalFailure {
    const code = codeOf(answer.text)
    const text = `MyAnimeList ${what}: ${answer.status === 0 ? "no answer" : answer.status}${code ? ` (${code})` : ""}`
    if (answer.status === 0 || answer.status >= 500 || blocked(answer)) return new MalFailure("unreachable", answer.status, text)
    if (answer.status === 401 && !forToken) return new MalFailure("signedOut", 401, text)
    if (answer.status === 404 && !forToken) return new MalFailure("notFound", 404, text)
    return new MalFailure("refused", answer.status, text)
}

const ok = (answer: Answer) => answer.status >= 200 && answer.status < 300 && !blocked(answer)

function parsed(answer: Answer, what: string): unknown {
    if (!answer.text.trim()) return null
    try {
        return JSON.parse(answer.text)
    } catch {
        throw new MalFailure("unreachable", answer.status, `MyAnimeList ${what}: the answer is not JSON`)
    }
}

export function formBody(form: Record<string, string | number | boolean>): string {
    return new URLSearchParams(Object.entries(form).map(([name, value]) => [name, String(value)])).toString()
}

export async function malSessionOf(environment: CoreEnvironment): Promise<MalSession | null> {
    const raw = await environment.secret(MAL_SESSION_SECRET)
    if (!raw) return null
    try {
        const session = JSON.parse(raw) as Partial<MalSession> | null
        if (!session || typeof session.access !== "string" || !session.access) return null
        return {
            access: session.access,
            refresh: typeof session.refresh === "string" ? session.refresh : null,
            expiresAt: typeof session.expiresAt === "number" ? session.expiresAt : null,
        }
    } catch {
        return null
    }
}

export async function keepMalSession(environment: CoreEnvironment, session: MalSession | null) {
    if (!environment.keepSecret) throw new MalFailure("refused", 500, "This device cannot keep a sign-in")
    await environment.keepSecret(MAL_SESSION_SECRET, session === null ? null : JSON.stringify(session))
}

/** Writes the one row of `mal_state`, made on first use */
export async function writeMalState(environment: CoreEnvironment, set: Partial<Omit<typeof malState.$inferInsert, "id" | "changedAt">>) {
    const database = await environment.database()
    const changedAt = environment.now()
    await database.insert(malState).values({ id: 1, ...set, changedAt })
        .onConflictDoUpdate({ target: malState.id, set: { ...set, changedAt } })
}

export async function malStateOf(environment: CoreEnvironment) {
    const database = await environment.database()
    const [row] = await database.select().from(malState).where(eq(malState.id, 1))
    return row ?? null
}

/** MAL turned the sign-in away: it is forgotten, the lists and waiting changes stay, nothing is tried again */
export async function markMalSignedOut(environment: CoreEnvironment) {
    await keepMalSession(environment, null)
    await writeMalState(environment, { signedOut: true })
    console.log("[Core] info mal: the sign-in was turned away, signing in again is needed")
}

/** POST /v1/oauth2/token as a form, no client secret. The answer's refresh token (prüfen: a new one each time) is the one kept */
export async function tokenRequest(environment: CoreEnvironment, form: Record<string, string>): Promise<MalSession> {
    const answer = await onTimeline(environment, MAL_TOKEN_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: formBody(form),
    })
    if (!ok(answer)) throw failureOf(answer, "token", true)
    const body = parsed(answer, "token") as Json | null
    if (typeof body?.access_token !== "string" || !body.access_token) throw new MalFailure("refused", answer.status, "MyAnimeList token: the answer has no token")
    return {
        access: body.access_token,
        refresh: typeof body.refresh_token === "string" && body.refresh_token ? body.refresh_token : null,
        expiresAt: typeof body.expires_in === "number" ? environment.now() + body.expires_in * 1000 : null,
    }
}

/**
 * Renews the sign-in; a second caller meanwhile waits for the same answer (a second renewal would make the new token
 * useless). Refused (400/401, `invalid_grant`): signed out, null. Not reachable: throws, the old sign-in stays.
 */
export function renewMalSession(environment: CoreEnvironment, session: MalSession): Promise<MalSession | null> {
    if (renewing) return renewing
    const run = (async () => {
        const current = await malSessionOf(environment)
        // renewed by someone else in between: its answer is the one to use
        if (current && current.refresh !== session.refresh) return current
        // signed out in between
        if (!current) return null
        if (!session.refresh) {
            await markMalSignedOut(environment)
            return null
        }
        try {
            const renewed = await tokenRequest(environment, { grant_type: "refresh_token", refresh_token: session.refresh, client_id: malClientId() })
            const kept = { ...renewed, refresh: renewed.refresh ?? session.refresh }
            // signed out, or in as someone else, while MAL answered: that stays
            const now = await malSessionOf(environment)
            if (now?.refresh !== session.refresh) return now
            await keepMalSession(environment, kept)
            return kept
        } catch (error) {
            if (error instanceof MalFailure && error.kind === "refused") {
                const now = await malSessionOf(environment)
                if (now?.refresh !== session.refresh) return now
                await markMalSignedOut(environment)
                return null
            }
            throw error
        }
    })().finally(() => {
        renewing = null
    })
    renewing = run
    return run
}

/** The sign-in, renewed when less than 24 h are left. Renewal not reachable: the old one (the 401 path decides) */
export async function liveMalSession(environment: CoreEnvironment): Promise<MalSession | null> {
    const session = await malSessionOf(environment)
    if (!session || !session.refresh || session.expiresAt === null || environment.now() < session.expiresAt - MAL_RENEW_AHEAD_MS) return session
    try {
        return await renewMalSession(environment, session)
    } catch {
        return session
    }
}

const notSignedIn = () => new MalFailure("signedOut", 401, "MyAnimeList: not signed in")

/** A data request with the sign-in; `given`: exactly this sign-in, without renewing (signing in, auth.ts) */
async function withSession(environment: CoreEnvironment, what: string, request: (session: MalSession) => Promise<Answer>, given?: MalSession): Promise<unknown> {
    const session = given ?? await liveMalSession(environment)
    if (!session) throw notSignedIn()
    let answer = await request(session)
    if (answer.status === 401 && !given) {
        const renewed = await renewMalSession(environment, session)
        if (!renewed) throw notSignedIn()
        answer = await request(renewed)
        if (answer.status === 401) {
            await markMalSignedOut(environment)
            throw notSignedIn()
        }
    }
    if (!ok(answer)) {
        const failure = failureOf(answer, what)
        console.log(`[Core] info mal: ${failure.message}`)
        throw failure
    }
    return parsed(answer, what)
}

const headersOf = (session: MalSession, extra: Record<string, string> = {}) => ({ Authorization: `Bearer ${session.access}`, Accept: "application/json", ...extra })

/** GET `https://api.myanimelist.net/v2<path>?<query>` with the sign-in */
export function askMal(environment: CoreEnvironment, path: string, query: Record<string, string | number | boolean | undefined> = {}, given?: MalSession): Promise<unknown> {
    const url = new URL(MAL_API_URL + path)
    for (const [name, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(name, String(value))
    return withSession(environment, `GET ${path}`, session => onTimeline(environment, url.toString(), { method: "GET", headers: headersOf(session) }), given)
}

/** PATCH/PUT/POST as a form, DELETE without a body, with the sign-in. An empty answer is null */
export function changeMal(environment: CoreEnvironment, method: "PATCH" | "PUT" | "POST" | "DELETE", path: string, form: Record<string, string | number | boolean> = {}): Promise<unknown> {
    const url = MAL_API_URL + path
    const withBody = method !== "DELETE"
    return withSession(environment, `${method} ${path}`, session => onTimeline(environment, url, {
        method,
        headers: headersOf(session, withBody ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(withBody ? { body: formBody(form) } : {}),
    }))
}

// geschrieben nach: Bauplan MAL Teil A (Stück S1: Anmeldung mit PKCE, Randfälle, Schnittstellen), RFC 7636 (PKCE, Zeichen des Verifiers), Muster core/anilist/auth.ts (Kontowechsel vergisst Listen); MAL-Angaben aus der öffentlichen API-Doku, bis S6 unbelegt

import { count, eq, isNull, like, notLike } from "drizzle-orm"
import { forgetLists } from "../anilist/auth"
import { anilistChanges, malIds } from "../database/schema"
import { CoreError } from "../errors"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { askMal, keepMalSession, MalFailure, malSessionOf, malStateOf, tokenRequest, writeMalState } from "./client"
import { MAL_AUTHORIZE_URL, MAL_LOGIN_MAX_AGE_MS, MAL_LOGIN_SECRET, MAL_REDIRECTS, malAccountOf, malAvailable, malClientId } from "./config"

/*
 * Signing in to MyAnimeList in the browser with PKCE (`plain`, the only method MAL knows: prüfen) and the way back into
 * the app (`<scheme>://auth/mal`). The started sign-in is a secret of at most 10 minutes, used once. The account goes to
 * `mal_state`, the sign-in to the secured storage. Each interface answers the status.
 */

type Json = Record<string, unknown>
export type ListService = "anilist" | "mal"
export type MalStatus = {
    available: boolean
    connected: boolean
    signedOut: boolean
    username: string | null
    listService: ListService
    unmatched: number
    waiting: number
}
type StartedLogin = { verifier: string, state: string, redirectUri: string, createdAt: number }

export const MAL_UNAVAILABLE = "MyAnimeList is not available in this build"
export const MAL_CANCELLED = "The sign-in on MyAnimeList was cancelled"

const UNRESERVED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
const LETTERS_AND_DIGITS = UNRESERVED.slice(0, 62)

function randomBytesOf(environment: CoreEnvironment, length: number): Uint8Array {
    if (environment.randomBytes) return environment.randomBytes(length)
    const crypto = (globalThis as { crypto?: { getRandomValues?: (array: Uint8Array) => Uint8Array } }).crypto
    if (crypto?.getRandomValues) return crypto.getRandomValues(new Uint8Array(length))
    throw new CoreError("This device has no secure random source", 500)
}

/** Even over the alphabet: bytes past the last whole round are dropped */
export function randomText(environment: CoreEnvironment, length: number, alphabet: string): string {
    const limit = 256 - (256 % alphabet.length)
    let text = ""
    while (text.length < length) {
        for (const byte of randomBytesOf(environment, length * 2)) {
            if (byte < limit && text.length < length) text += alphabet[byte % alphabet.length]
        }
    }
    return text
}

const fieldOf = (body: unknown, name: string): string | null => {
    const value = typeof body === "object" && body !== null ? (body as Json)[name] : undefined
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null
}

function keeping(environment: CoreEnvironment) {
    if (!environment.keepSecret) throw new CoreError("the secured storage is not available here")
    return environment.keepSecret
}

async function startedLoginOf(environment: CoreEnvironment): Promise<StartedLogin | null> {
    const raw = await environment.secret(MAL_LOGIN_SECRET)
    if (!raw) return null
    try {
        const login = JSON.parse(raw) as Partial<StartedLogin> | null
        if (typeof login?.verifier !== "string" || typeof login.state !== "string" || typeof login.redirectUri !== "string" || typeof login.createdAt !== "number") return null
        return login as StartedLogin
    } catch {
        return null
    }
}

/** The changes waiting for the other service: MAL's rows are `mal:<name>`, all others AniList's */
const waitingOf = (service: ListService) => service === "mal" ? like(anilistChanges.account, "mal:%") : notLike(anilistChanges.account, "mal:%")

/** GET /api/v1/mal/status */
export async function malStatus(environment: CoreEnvironment): Promise<MalStatus> {
    const database = await environment.database()
    const state = await malStateOf(environment)
    const session = await malSessionOf(environment)
    const [unmatched] = await database.select({ n: count() }).from(malIds).where(isNull(malIds.anilistId))
    const username = state?.username ?? null
    const [waiting] = username
        ? await database.select({ n: count() }).from(anilistChanges).where(eq(anilistChanges.account, malAccountOf(username)))
        : [{ n: 0 }]
    return {
        available: malAvailable(),
        connected: malAvailable() && session !== null && username !== null && !state?.signedOut,
        signedOut: state?.signedOut ?? false,
        username,
        listService: state?.listService ?? "anilist",
        unmatched: unmatched?.n ?? 0,
        waiting: waiting?.n ?? 0,
    }
}

/** POST /api/v1/mal/login/start `{ redirectUri }`: `{ url }` to open in the browser */
export async function startMalLogin(request: CoreRequest, environment: CoreEnvironment): Promise<{ url: string }> {
    if (!malAvailable()) throw new CoreError(MAL_UNAVAILABLE, 503)
    const keepSecret = keeping(environment)
    const redirectUri = fieldOf(request.body, "redirectUri")
    if (!redirectUri || !(MAL_REDIRECTS as readonly string[]).includes(redirectUri)) throw new CoreError("this way back into the app is not allowed for MyAnimeList", 400)
    const login: StartedLogin = {
        verifier: randomText(environment, 64, UNRESERVED),
        state: randomText(environment, 32, LETTERS_AND_DIGITS),
        redirectUri,
        createdAt: environment.now(),
    }
    await keepSecret(MAL_LOGIN_SECRET, JSON.stringify(login))
    const url = new URL(MAL_AUTHORIZE_URL)
    url.searchParams.set("response_type", "code")
    url.searchParams.set("client_id", malClientId())
    url.searchParams.set("state", login.state)
    url.searchParams.set("redirect_uri", redirectUri)
    url.searchParams.set("code_challenge", login.verifier)
    url.searchParams.set("code_challenge_method", "plain")
    return { url: url.toString() }
}

function signInErrorOf(error: unknown): CoreError {
    if (error instanceof MalFailure && error.kind === "unreachable") return new CoreError("MyAnimeList could not be reached, please try again", 502)
    if (error instanceof MalFailure) return new CoreError("MyAnimeList did not accept the sign-in, please start it again", 400)
    return error instanceof CoreError ? error : new CoreError("The sign-in to MyAnimeList failed", 500)
}

/** POST /api/v1/mal/login/finish `{ code, state }` or `{ error, state }`: the status */
export async function finishMalLogin(request: CoreRequest, environment: CoreEnvironment): Promise<MalStatus> {
    if (!malAvailable()) throw new CoreError(MAL_UNAVAILABLE, 503)
    const keepSecret = keeping(environment)
    const state = fieldOf(request.body, "state")
    if (!state) throw new CoreError("the answer of MyAnimeList has no state", 400)
    const login = await startedLoginOf(environment)
    if (!login) {
        // the same link a second time: the first one signed in already
        const status = await malStatus(environment)
        if (status.connected) return status
        throw new CoreError("no sign-in to MyAnimeList was started", 400)
    }
    if (login.state !== state) throw new CoreError("this answer of MyAnimeList does not belong to the sign-in that was started", 400)
    await keepSecret(MAL_LOGIN_SECRET, null)
    if (environment.now() - login.createdAt > MAL_LOGIN_MAX_AGE_MS) throw new CoreError("the sign-in took longer than 10 minutes, please start it again", 400)
    const refusal = fieldOf(request.body, "error")
    if (refusal) throw new CoreError(refusal === "access_denied" ? MAL_CANCELLED : "MyAnimeList refused the sign-in", 400)
    const code = fieldOf(request.body, "code")
    if (!code) throw new CoreError("the answer of MyAnimeList has no code", 400)

    let me: Json | null
    let session
    try {
        session = await tokenRequest(environment, {
            client_id: malClientId(),
            grant_type: "authorization_code",
            code,
            code_verifier: login.verifier,
            redirect_uri: login.redirectUri,
        })
        me = await askMal(environment, "/users/@me", {}, session) as Json | null
    } catch (error) {
        throw signInErrorOf(error)
    }
    if (typeof me?.id !== "number" || typeof me.name !== "string") throw new CoreError("MyAnimeList did not say who signed in", 502)

    const before = await malStateOf(environment)
    if (before?.username && before.username !== me.name) {
        // another MAL account: the numbers in mal_ids hold for all, the old account's lists and waiting changes are forgotten
        const database = await environment.database()
        await database.delete(anilistChanges).where(eq(anilistChanges.account, malAccountOf(before.username)))
        if (before.listService === "mal") await forgetLists(environment)
    }
    await writeMalState(environment, { username: me.name, userId: me.id, picture: typeof me.picture === "string" ? me.picture : null, signedOut: false })
    await keepMalSession(environment, session)
    console.log("[Core] info mal: signed in")
    return malStatus(environment)
}

/** POST /api/v1/mal/logout: back to AniList if MAL was the list service, its lists forgotten */
export async function logoutMal(_request: CoreRequest, environment: CoreEnvironment): Promise<MalStatus> {
    const keepSecret = keeping(environment)
    await keepSecret(MAL_LOGIN_SECRET, null)
    await keepMalSession(environment, null)
    const before = await malStateOf(environment)
    if (before?.listService === "mal") await forgetLists(environment)
    await writeMalState(environment, { username: null, userId: null, picture: null, signedOut: false, listService: "anilist" })
    return malStatus(environment)
}

/** POST /api/v1/mal/list-service `{ service, discardWaiting? }`: the status, or 409 `{ waiting }` while changes for the old service wait */
export async function chooseListService(request: CoreRequest, environment: CoreEnvironment): Promise<MalStatus> {
    const service = fieldOf(request.body, "service")
    if (service !== "anilist" && service !== "mal") throw new CoreError("the list service is anilist or mal", 400)
    const discard = typeof request.body === "object" && request.body !== null && (request.body as Json).discardWaiting === true
    const status = await malStatus(environment)
    if (service === status.listService) return status
    if (service === "mal" && !status.connected) throw new CoreError("Connect MyAnimeList first", 400)
    const database = await environment.database()
    const [waiting] = await database.select({ n: count() }).from(anilistChanges).where(waitingOf(status.listService))
    const n = waiting?.n ?? 0
    if (n > 0 && !discard) throw new CoreError(`${n} changes are not sent yet`, 409, { waiting: n })
    if (n > 0) await database.delete(anilistChanges).where(waitingOf(status.listService))
    await forgetLists(environment)
    await writeMalState(environment, { listService: service })
    return malStatus(environment)
}

// geschrieben nach: Quelltext von github.com/luckylittle/mdblist-cli (Basis https://api.mdblist.com, Query-Parameter apikey, GET /user, GET /{provider}/{mediaType}/{id}, GET /lists/user, GET /lists/{id}/items); Seanime_Tracking_Dienste_Plan.md §2 MDBList, Lauf L5; offizielle Doku nicht erreichbar

import { keepAnswer, storedAnswer, storedAnswerWithTime } from "../anilist/store"
import { CoreError } from "../errors"
import { animeMetadata } from "../library/metadata"
import type { CoreEnvironment } from "../registry"
import { tmdbExternalIds } from "../tmdb/tmdb"
import { isTvmazeId, toTvmazeId } from "../tvmaze/tvmaze"
import { TRACKER_SECRETS } from "./config"
import { saveAccount, sessionOf } from "./store"

/*
 * MDBList, read only: the user's own API key (kept on this device, never in SYNCED_SECRETS), its daily allowance, the
 * ratings of a title by its IMDb number (kept 7 days, the allowance is small) and the user's own lists. The key goes only
 * into the `apikey` query parameter; log lines and error texts carry the path and the status, never the address.
 * Without a key or without an IMDb number nothing is asked. A failed rating or list question is silent (empty).
 */

export const MDBLIST_API = "https://api.mdblist.com"
export const MDBLIST_KEY_INVALID = "The MDBList key is not valid"
/** found ratings are asked again after 7 days, an empty answer after a day */
export const MDBLIST_RATINGS_FRESH_MS = 7 * 24 * 60 * 60 * 1000
export const MDBLIST_EMPTY_FRESH_MS = 24 * 60 * 60 * 1000
/** the lists change rarely: asked again after an hour */
export const MDBLIST_LISTS_FRESH_MS = 60 * 60 * 1000
const TIMEOUT_MS = 10_000

type Environment = Pick<CoreEnvironment, "fetch" | "database" | "now" | "secret"> & Partial<Pick<CoreEnvironment, "keepSecret" | "sleep">>
type Json = Record<string, unknown>

export type MdblistLimits = { requests: number, used: number }
/** valid: null when MDBList could not be asked */
export type MdblistKeyStatus = { hasKey: boolean, valid: boolean | null, limits: MdblistLimits | null }
export type MdblistRating = { source: string, value: number, votes: number | null, url: string | null }
export type MdblistList = { id: number, name: string, slug: string | null, mediatype: string | null, items: number }
export type MdblistListItem = { id: number, rank: number | null, title: string, imdbId: string | null, mediatype: string | null, year: number | null }

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)
const isImdbId = (value: unknown): value is string => typeof value === "string" && /^tt\d+$/.test(value)
const numberOf = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null
const textOf = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null

type Answer = { status: number, json: unknown }

/** GET of an MDBList path; status 0 when it could not be reached. Logs the path and the status only. */
async function askMdblist(path: string, key: string, environment: Pick<CoreEnvironment, "fetch">): Promise<Answer> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    let answer: Answer
    try {
        const response = await environment.fetch(`${MDBLIST_API}${path}?${new URLSearchParams({ apikey: key }).toString()}`, {
            method: "GET",
            headers: { Accept: "application/json" },
            signal: controller.signal,
        })
        const raw = await response.text().catch(() => "")
        let json: unknown = null
        try {
            json = raw ? JSON.parse(raw) as unknown : null
        } catch {
            // not JSON: only the status counts
        }
        answer = { status: response.status, json }
    } catch {
        answer = { status: 0, json: null }
    } finally {
        clearTimeout(timer)
    }
    console.log(`[Core] info mdblist: ${path} ${answer.status === 0 ? "unreachable" : answer.status}`)
    return answer
}

/** The kept key, or null: MDBList is off */
export async function mdblistKey(environment: Pick<CoreEnvironment, "secret">): Promise<string | null> {
    const session = await sessionOf("mdblist", environment as CoreEnvironment).catch(() => null)
    const key = session?.access.trim()
    return key ? key : null
}

export function mdblistLimitsOf(raw: unknown): MdblistLimits | null {
    if (!isRecord(raw)) return null
    const requests = numberOf(raw.api_requests)
    const used = numberOf(raw.api_requests_count)
    return requests === null || used === null ? null : { requests, used }
}

/** GET /api/v1/trackers/mdblist/key: whether a key is kept, and its allowance for today; never the key */
export async function mdblistKeyStatus(environment: Environment): Promise<MdblistKeyStatus> {
    const key = await mdblistKey(environment)
    if (!key) return { hasKey: false, valid: null, limits: null }
    const answer = await askMdblist("/user", key, environment)
    if (answer.status === 401 || answer.status === 403) return { hasKey: true, valid: false, limits: null }
    const limits = answer.status === 200 ? mdblistLimitsOf(answer.json) : null
    return { hasKey: true, valid: limits ? true : null, limits }
}

/** POST /api/v1/trackers/mdblist/key { key }: checks the key with GET /user and keeps it only when MDBList accepts it */
export async function saveMdblistKey(body: unknown, environment: Environment): Promise<MdblistKeyStatus> {
    if (!environment.keepSecret) throw new CoreError("This device cannot keep a key", 500)
    const given = isRecord(body) ? body.key : undefined
    const key = typeof given === "string" ? given.trim() : ""
    if (!key) throw new CoreError("key must be a text", 400)
    const answer = await askMdblist("/user", key, environment)
    if (answer.status === 401 || answer.status === 403) throw new CoreError(MDBLIST_KEY_INVALID, 422)
    if (answer.status === 0) throw new CoreError("MDBList could not be reached", 503)
    if (answer.status === 429) throw new CoreError("MDBList's limit is reached", 429)
    if (answer.status !== 200) throw new CoreError(`MDBList answered ${answer.status}`, 502)
    const limits = mdblistLimitsOf(answer.json)
    // an answer without the allowance is no account
    if (!limits) throw new CoreError(MDBLIST_KEY_INVALID, 422)
    await environment.keepSecret(TRACKER_SECRETS.mdblist, key)
    await saveAccount("mdblist", null, environment as CoreEnvironment)
    console.log("[Core] info tracker: mdblist connected")
    return { hasKey: true, valid: true, limits }
}

export function mdblistRatingsOf(raw: unknown): MdblistRating[] {
    const list: unknown[] = isRecord(raw) && Array.isArray(raw.ratings) ? raw.ratings : []
    return list.flatMap(entry => {
        if (!isRecord(entry)) return []
        const source = textOf(entry.source)
        const value = numberOf(entry.value)
        if (!source || value === null || value <= 0) return []
        return [{ source, value, votes: numberOf(entry.votes), url: textOf(entry.url) }]
    })
}

type Kind = "show" | "movie"

/** The title's IMDb number: ani.zip's, else TMDB's (only with a TMDB token), else the kept TVmaze show's */
async function imdbOf(environment: Environment, mediaId: number): Promise<{ imdbId: string, kind: Kind } | null> {
    if (isTvmazeId(mediaId)) {
        const kept = await storedAnswer(await environment.database(), `tvmaze/show/${toTvmazeId(mediaId)}`)
        const show = isRecord(kept) && isRecord(kept.show) ? kept.show : {}
        const imdbId = isRecord(show.externals) ? show.externals.imdb : null
        return isImdbId(imdbId) ? { imdbId, kind: "show" } : null
    }
    const metadata = await animeMetadata(environment, mediaId).catch(() => null)
    const mappings: Json = isRecord(metadata?.mappings) ? metadata.mappings : {}
    const kind: Kind = mappings.type === "MOVIE" ? "movie" : "show"
    if (isImdbId(mappings.imdbId)) return { imdbId: mappings.imdbId, kind }
    const tmdbId = Number(mappings.themoviedbId)
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null
    const ids = await tmdbExternalIds(kind === "movie" ? "movie" : "tv", tmdbId, environment as Parameters<typeof tmdbExternalIds>[2]).catch(() => null)
    const imdbId = ids?.imdbId
    return isImdbId(imdbId) ? { imdbId, kind } : null
}

/** The ratings of one title by its IMDb number, kept 7 days (an empty answer one day); [] on any failure */
export async function mdblistRatingsByImdb(kind: Kind, imdbId: string, environment: Environment): Promise<MdblistRating[]> {
    const key = await mdblistKey(environment)
    if (!key || !isImdbId(imdbId)) return []
    const database = await environment.database()
    const question = `mdblist/imdb/${kind}/${imdbId}`
    const kept = await storedAnswerWithTime(database, question)
    const keptRatings = kept ? mdblistRatingsOf(kept.answer) : null
    if (kept && keptRatings) {
        const freshFor = keptRatings.length > 0 ? MDBLIST_RATINGS_FRESH_MS : MDBLIST_EMPTY_FRESH_MS
        if (environment.now() - kept.changedAt < freshFor) return keptRatings
    }
    const answer = await askMdblist(`/imdb/${kind}/${imdbId}`, key, environment)
    if (answer.status !== 200 && answer.status !== 404) return keptRatings ?? []
    const ratings = answer.status === 200 ? mdblistRatingsOf(answer.json) : []
    await keepAnswer(database, question, { ratings }, environment.now()).catch(() => undefined)
    return ratings
}

/** GET /api/v1/trackers/mdblist/ratings/{mediaId}: the title's ratings; empty without a key, an IMDb number or an answer */
export async function mdblistRatings(value: unknown, environment: Environment): Promise<{ ratings: MdblistRating[] }> {
    const mediaId = Number(value)
    if (!Number.isInteger(mediaId) || mediaId === 0) return { ratings: [] }
    if (!(await mdblistKey(environment))) return { ratings: [] }
    const found = await imdbOf(environment, mediaId).catch(() => null)
    if (!found) return { ratings: [] }
    return { ratings: await mdblistRatingsByImdb(found.kind, found.imdbId, environment).catch(() => []) }
}

export function mdblistListsOf(raw: unknown): MdblistList[] {
    return (Array.isArray(raw) ? raw as unknown[] : []).flatMap(entry => {
        if (!isRecord(entry)) return []
        const id = numberOf(entry.id)
        const name = textOf(entry.name)
        if (id === null || !name) return []
        return [{ id, name, slug: textOf(entry.slug), mediatype: textOf(entry.mediatype), items: numberOf(entry.items) ?? 0 }]
    })
}

export function mdblistListItemsOf(raw: unknown): MdblistListItem[] {
    if (!isRecord(raw)) return []
    const all: unknown[] = [...(Array.isArray(raw.movies) ? raw.movies : []), ...(Array.isArray(raw.shows) ? raw.shows : [])]
    const items = all.flatMap(entry => {
        if (!isRecord(entry)) return []
        const id = numberOf(entry.id)
        const title = textOf(entry.title)
        if (id === null || !title) return []
        const imdbId = isImdbId(entry.imdb_id) ? entry.imdb_id : null
        return [{ id, rank: numberOf(entry.rank), title, imdbId, mediatype: textOf(entry.mediatype), year: numberOf(entry.release_year) }]
    })
    return items.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
}

/** One kept or asked read of the user's lists; null on any failure without a kept answer */
async function keptOrAsked<T>(question: string, path: string, read: (raw: unknown) => T, environment: Environment): Promise<T | null> {
    const key = await mdblistKey(environment)
    if (!key) return null
    const database = await environment.database()
    const kept = await storedAnswerWithTime(database, question)
    if (kept && environment.now() - kept.changedAt < MDBLIST_LISTS_FRESH_MS) return read(kept.answer)
    const answer = await askMdblist(path, key, environment)
    if (answer.status !== 200) return kept ? read(kept.answer) : null
    await keepAnswer(database, question, answer.json, environment.now()).catch(() => undefined)
    return read(answer.json)
}

/** GET /api/v1/trackers/mdblist/lists: the user's own lists; null without a key or an answer */
export async function mdblistLists(environment: Environment): Promise<{ lists: MdblistList[] | null }> {
    return { lists: await keptOrAsked("mdblist/lists/user", "/lists/user", mdblistListsOf, environment).catch(() => null) }
}

/** GET /api/v1/trackers/mdblist/lists/{listId}: the titles of one list; null without a key or an answer */
export async function mdblistListItems(value: unknown, environment: Environment): Promise<{ items: MdblistListItem[] | null }> {
    const listId = Number(value)
    if (!Number.isInteger(listId) || listId <= 0) throw new CoreError("Unknown list", 404)
    return { items: await keptOrAsked(`mdblist/lists/${listId}`, `/lists/${listId}/items`, mdblistListItemsOf, environment).catch(() => null) }
}

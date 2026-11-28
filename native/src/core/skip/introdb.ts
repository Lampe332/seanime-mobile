// geschrieben nach: öffentliche Doku von introdb.app (api.introdb.app/openapi.json: GET /segments?imdb_id=&season=&episode=); kein Server-Quelltext

import { keepAnswer, storedAnswer, storedAnswerWithTime } from "../anilist/store"
import { animeMetadata } from "../library/metadata"
import type { CoreEnvironment } from "../registry"
import { tmdbExternalIds } from "../tmdb/tmdb"
import { isTvmazeId, toTvmazeId } from "../tvmaze/tvmaze"

/*
 * Intro, recap and outro times of introdb.app (a community database, no key): asked by the show's IMDb number, season
 * and episode. AniList titles take the IMDb number from ani.zip, TVmaze titles from the kept show (`externals.imdb`).
 * Any failure is null: the player then has no extra times, never an error.
 */

type Json = Record<string, unknown>
/** `secret` and `sleep` only for TMDB, the second source of the IMDb number */
type Environment = Pick<CoreEnvironment, "fetch" | "database" | "now"> & Partial<Pick<CoreEnvironment, "secret" | "sleep">>

export const INTRODB_URL = "https://api.introdb.app/segments"
const INTRODB_TIMEOUT_MS = 8_000
const DAY = 24 * 60 * 60 * 1000
/** A kept answer with times is not asked again for 7 days, one without for a day */
export const INTRODB_FOUND_FRESH_MS = 7 * DAY
export const INTRODB_EMPTY_FRESH_MS = DAY

export type IntroDbPart = { start: number, end: number }
export type IntroDbSegments = { intro: IntroDbPart | null, recap: IntroDbPart | null, outro: IntroDbPart | null }

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)
const positiveInteger = (value: unknown) => (finite(value) && value > 0 && Number.isInteger(value) ? value : null)

/** One part of the answer in seconds; null unless 0 <= start < end */
function partOf(raw: unknown): IntroDbPart | null {
    if (!isRecord(raw)) return null
    const start = finite(raw.start_ms) ? raw.start_ms / 1000 : raw.start_sec
    const end = finite(raw.end_ms) ? raw.end_ms / 1000 : raw.end_sec
    if (!finite(start) || !finite(end) || start < 0 || start >= end) return null
    return { start, end }
}

/** The answer of introdb.app in the app's form */
export function introDbSegmentsOf(raw: unknown): IntroDbSegments | null {
    if (!isRecord(raw)) return null
    return { intro: partOf(raw.intro), recap: partOf(raw.recap), outro: partOf(raw.outro) }
}

const isEmpty = (segments: IntroDbSegments) => !segments.intro && !segments.recap && !segments.outro

type Question = { imdbId: string, season: number, episode: number }

const isImdbId = (value: unknown): value is string => typeof value === "string" && /^tt\d+$/.test(value)

/** TMDB's IMDb number of the title (by ani.zip's TMDB number); null without a TMDB token or on any failure */
async function tmdbImdbId(environment: Environment, mappings: Json): Promise<string | null> {
    const id = Number(mappings.themoviedbId)
    if (!environment.secret || !Number.isInteger(id) || id <= 0) return null
    const kind = mappings.type === "MOVIE" ? "movie" : "tv"
    const ids = await tmdbExternalIds(kind, id, environment as Parameters<typeof tmdbExternalIds>[2]).catch(() => null)
    return ids?.imdbId ?? null
}

/** The IMDb number, season and episode of the title's episode; null when one of them is missing */
async function questionOf(environment: Environment, mediaId: number, episode: number): Promise<Question | null> {
    const metadata = await animeMetadata(environment, mediaId)
    const episodes = isRecord(metadata?.episodes) ? metadata.episodes : {}
    const found = episodes[String(episode)]
    if (!isRecord(found)) return null
    const season = positiveInteger(found.seasonNumber)
    const number = positiveInteger(found.episodeNumber)
    const mappings: Json = isRecord(metadata?.mappings) ? metadata.mappings : {}
    let imdbId: unknown = mappings.imdbId
    if (isTvmazeId(mediaId)) {
        // TVmaze's metadata carries no IMDb number; the show it was made from is kept (tvmaze.ts showOf)
        const kept = await storedAnswer(await environment.database(), `tvmaze/show/${toTvmazeId(mediaId)}`)
        const show = isRecord(kept) && isRecord(kept.show) ? kept.show : {}
        imdbId = isRecord(show.externals) ? show.externals.imdb : null
    }
    else if (!isImdbId(imdbId) && season !== null && number !== null) imdbId = await tmdbImdbId(environment, mappings)
    if (!isImdbId(imdbId) || season === null || number === null) return null
    return { imdbId, season, episode: number }
}

async function ask(environment: Environment, question: Question): Promise<IntroDbSegments | null> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), INTRODB_TIMEOUT_MS)
    try {
        const url = `${INTRODB_URL}?imdb_id=${encodeURIComponent(question.imdbId)}&season=${question.season}&episode=${question.episode}`
        const response = await environment.fetch(url, { method: "GET", headers: { Accept: "application/json" }, signal: controller.signal })
        if (response.status !== 200) return null
        return introDbSegmentsOf(JSON.parse(await response.text()))
    }
    finally {
        clearTimeout(timer)
    }
}

/** The skip times of introdb.app for the title's episode (AniList or TVmaze number); null when there are none to ask or asking fails */
export async function introDbSegments(mediaId: number, episode: number, environment: Environment): Promise<IntroDbSegments | null> {
    try {
        if (!Number.isInteger(mediaId) || mediaId === 0 || !Number.isInteger(episode) || episode < 1) return null
        const question = await questionOf(environment, mediaId, episode)
        if (!question) return null
        const database = await environment.database()
        const key = `introdb/${question.imdbId}/${question.season}/${question.episode}`
        const kept = await storedAnswerWithTime(database, key)
        const keptSegments = kept ? introDbSegmentsOf(kept.answer) : null
        if (kept && keptSegments) {
            const freshFor = isEmpty(keptSegments) ? INTRODB_EMPTY_FRESH_MS : INTRODB_FOUND_FRESH_MS
            if (environment.now() - kept.changedAt < freshFor) return keptSegments
        }
        const fresh = await ask(environment, question).catch(() => null)
        if (!fresh) return keptSegments
        await keepAnswer(database, key, {
            intro: fresh.intro && { start_sec: fresh.intro.start, end_sec: fresh.intro.end },
            recap: fresh.recap && { start_sec: fresh.recap.start, end_sec: fresh.recap.end },
            outro: fresh.outro && { start_sec: fresh.outro.start, end_sec: fresh.outro.end },
        }, environment.now()).catch(() => undefined)
        return fresh
    }
    catch {
        return null
    }
}

/** GET /api/v1/skip/introdb?mediaId=&episode= */
export async function introDbSkip(query: unknown, environment: CoreEnvironment): Promise<IntroDbSegments | null> {
    const params = isRecord(query) ? query : {}
    return introDbSegments(Number(params.mediaId), Number(params.episode), environment)
}

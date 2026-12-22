// geschrieben nach: öffentliche TMDB-Doku (GET /tv/{id}/images, /movie/{id}/images mit include_image_language, /tv/{id}/season/{n}?language=, /tv/{id}/external_ids, /authentication; Bilder unter https://image.tmdb.org/t/p/{Größe}{Pfad}); skip/introdb.ts (Ablage der Antworten)

import { keepAnswer, storedAnswerWithTime } from "../anilist/store"
import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import { askTmdb, TMDB_TOKEN_INVALID, TMDB_TOKEN_SECRET, type TmdbClient, tmdbToken } from "./client"

/*
 * What TMDB adds where AniList and ani.zip have gaps: pictures, the episodes of a season (also in German) and the
 * IMDb number. Every answer is kept 7 days; without a token nothing is asked and every function answers null.
 */

const DAY = 24 * 60 * 60 * 1000
export const TMDB_FRESH_MS = 7 * DAY
export const TMDB_IMAGE_URL = "https://image.tmdb.org/t/p"

export type TmdbKind = "tv" | "movie"
export type TmdbLanguage = "en-US" | "de-DE" | "es-ES" | "fr-FR" | "ja-JP" | "ko-KR" | "pt-BR" | "ru-RU" | "zh-CN"
    | "it-IT" | "pl-PL" | "tr-TR" | "id-ID" | "vi-VN" | "th-TH" | "ar-SA"

const TMDB_LANGUAGES: Record<string, TmdbLanguage> = {
    "en": "en-US", "de": "de-DE", "es": "es-ES", "fr": "fr-FR", "ja": "ja-JP", "ko": "ko-KR", "pt-BR": "pt-BR", "ru": "ru-RU", "zh-Hans": "zh-CN",
    "it": "it-IT", "pl": "pl-PL", "tr": "tr-TR", "id": "id-ID", "vi": "vi-VN", "th": "th-TH", "ar": "ar-SA",
}

/** TMDB's locale for an app language ("de", "zh-Hans", ...); English for any other */
export function tmdbLanguageOf(appLanguage: string): TmdbLanguage {
    const exact = TMDB_LANGUAGES[appLanguage]
    if (exact) return exact
    const base = appLanguage.split(/[-_]/)[0].toLowerCase()
    if (base === "zh") return "zh-CN"
    if (base === "pt") return "pt-BR"
    return TMDB_LANGUAGES[base] ?? "en-US"
}

export type TmdbImage = { path: string, width: number, height: number, language: string | null, votes: number }
export type TmdbImages = { backdrops: TmdbImage[], logos: TmdbImage[], posters: TmdbImage[] }
export type TmdbEpisode = { number: number, name: string, overview: string, stillPath: string | null, airDate: string | null }
export type TmdbSeason = { number: number, episodes: TmdbEpisode[] }
export type TmdbExternalIds = { imdbId: string | null, tvdbId: number | null }

type Environment = Pick<CoreEnvironment, "fetch" | "secret" | "database" | "now" | "sleep">

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value)
const text = (value: unknown): string => (typeof value === "string" ? value : "")
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null)
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0)
const isId = (id: number) => Number.isInteger(id) && id > 0

/** The address of a TMDB picture, e.g. tmdbImageUrl("/a.jpg") */
export function tmdbImageUrl(path: string, size = "w1280"): string {
    return `${TMDB_IMAGE_URL}/${size}${path}`
}

function imagesOf(value: unknown): TmdbImage[] {
    if (!Array.isArray(value)) return []
    return value.filter(isRecord).filter(image => text(image.file_path).startsWith("/")).map(image => ({
        path: text(image.file_path),
        width: count(image.width),
        height: count(image.height),
        language: textOrNull(image.iso_639_1),
        votes: count(image.vote_average),
    }))
}

export function tmdbImagesOf(answer: unknown): TmdbImages | null {
    if (!isRecord(answer)) return null
    return { backdrops: imagesOf(answer.backdrops), logos: imagesOf(answer.logos), posters: imagesOf(answer.posters) }
}

export function tmdbSeasonOf(answer: unknown): TmdbSeason | null {
    if (!isRecord(answer) || !Array.isArray(answer.episodes)) return null
    return {
        number: count(answer.season_number),
        episodes: answer.episodes.filter(isRecord).filter(episode => isId(count(episode.episode_number))).map(episode => ({
            number: count(episode.episode_number),
            name: text(episode.name),
            overview: text(episode.overview),
            stillPath: textOrNull(episode.still_path),
            airDate: textOrNull(episode.air_date),
        })),
    }
}

export function tmdbExternalIdsOf(answer: unknown): TmdbExternalIds | null {
    if (!isRecord(answer)) return null
    const imdbId = textOrNull(answer.imdb_id)
    const tvdbId = count(answer.tvdb_id)
    return { imdbId: imdbId && /^tt\d+$/.test(imdbId) ? imdbId : null, tvdbId: tvdbId > 0 ? tvdbId : null }
}

/** A kept answer younger than 7 days, else TMDB's (then kept); a failure falls back to the older kept one */
async function keptOrAsked<T>(environment: Environment, key: string, path: string, read: (answer: unknown) => T | null): Promise<T | null> {
    const token = await tmdbToken(environment)
    if (!token) return null
    const database = await environment.database()
    const kept = await storedAnswerWithTime(database, key)
    const keptValue = kept ? read(kept.answer) : null
    if (kept && keptValue !== null && environment.now() - kept.changedAt < TMDB_FRESH_MS) return keptValue
    const client: TmdbClient = { fetch: environment.fetch, token, sleep: environment.sleep }
    let answer: unknown
    try {
        answer = await askTmdb(client, path)
    }
    catch (error) {
        if (keptValue !== null) return keptValue
        throw error
    }
    const fresh = read(answer)
    if (fresh === null) return keptValue
    // TMDB's own answer is kept, so the same `read` turns it into the value again
    await keepAnswer(database, key, answer, environment.now()).catch(() => undefined)
    return fresh
}

/** Backdrops, logos and posters of a series or film (English, Japanese and without text) */
export async function tmdbImages(kind: TmdbKind, id: number, environment: Environment): Promise<TmdbImages | null> {
    if (!isId(id)) return null
    return keptOrAsked(environment, `tmdb/${kind}/${id}/images`, `/${kind}/${id}/images?include_image_language=en,ja,null`, tmdbImagesOf)
}

/** The episodes of a season in English or German */
export async function tmdbSeason(id: number, season: number, language: TmdbLanguage, environment: Environment): Promise<TmdbSeason | null> {
    if (!isId(id) || !Number.isInteger(season) || season < 0) return null
    return keptOrAsked(environment, `tmdb/tv/${id}/season/${season}/${language}`, `/tv/${id}/season/${season}?language=${language}`, tmdbSeasonOf)
}

export type TmdbMovie = { title: string, originalTitle: string, overview: string, backdropPath: string | null, releaseDate: string | null }

export function tmdbMovieOf(answer: unknown): TmdbMovie | null {
    if (!isRecord(answer) || !isId(count(answer.id))) return null
    return { title: text(answer.title), originalTitle: text(answer.original_title), overview: text(answer.overview), backdropPath: textOrNull(answer.backdrop_path), releaseDate: textOrNull(answer.release_date) }
}

/** A film's title and description in English or German */
export async function tmdbMovie(id: number, language: TmdbLanguage, environment: Environment): Promise<TmdbMovie | null> {
    if (!isId(id)) return null
    return keptOrAsked(environment, `tmdb/movie/${id}/${language}`, `/movie/${id}?language=${language}`, tmdbMovieOf)
}

/** The IMDb and TVDB numbers of a series or film */
export async function tmdbExternalIds(kind: TmdbKind, id: number, environment: Environment): Promise<TmdbExternalIds | null> {
    if (!isId(id)) return null
    return keptOrAsked(environment, `tmdb/${kind}/${id}/external_ids`, `/${kind}/${id}/external_ids`, tmdbExternalIdsOf)
}

/** What the settings page shows; never the token */
export type TmdbStatus = { enabled: boolean }

/** GET /api/v1/tmdb/status */
export async function tmdbStatus(environment: Pick<CoreEnvironment, "secret">): Promise<TmdbStatus> {
    return { enabled: (await tmdbToken(environment)) !== null }
}

/** POST /api/v1/tmdb/token { token }: checks the token with TMDB and keeps it; null or "" forgets it */
export async function saveTmdbToken(body: unknown, environment: CoreEnvironment): Promise<TmdbStatus> {
    if (!environment.keepSecret) throw new CoreError("the secured storage is not available here")
    const value = isRecord(body) ? body.token : undefined
    if (value !== undefined && value !== null && typeof value !== "string") throw new CoreError("token must be a text")
    const token = typeof value === "string" ? value.trim() : ""
    if (!token) {
        await environment.keepSecret(TMDB_TOKEN_SECRET, null)
        return tmdbStatus(environment)
    }
    const answer = await askTmdb({ fetch: environment.fetch, token, sleep: environment.sleep }, "/authentication")
    if (!isRecord(answer) || answer.success !== true) throw new CoreError(TMDB_TOKEN_INVALID, 422)
    await environment.keepSecret(TMDB_TOKEN_SECRET, token)
    return tmdbStatus(environment)
}

// geschrieben nach: öffentliche Doku des Dienstes ani.zip (api.ani.zip/mappings?anilist_id=…, Felder titles, episodes, episodeCount, specialCount, images, mappings; images an echten Antworten vom 29.11.2026 geprüft: coverType Banner/Poster/Fanart/Clearlogo, Fanart 1920x1080 von artworks.thetvdb.com), der Aufzeichnung api vom 13.11.2026 (ANIME.GetAnimeEpisodeCollection: Form von `metadata`), den App-Typen Metadata_AnimeMetadata/Metadata_EpisodeMetadata (src/api/generated/types.ts) und docs/EIGENER-KERN.md §4p; kein Server-Quelltext

import { eq } from "drizzle-orm"
import { type CoreDatabase, inOrder } from "../database/database"
import { episodeMetadata } from "../database/schema"
import type { CoreEnvironment } from "../registry"
import { tmdbToken } from "../tmdb/client"
import { type TmdbImages, tmdbImages, tmdbImageUrl, type TmdbLanguage, tmdbLanguageOf, tmdbMovie, type TmdbSeason, tmdbSeason } from "../tmdb/tmdb"
import { isTvmazeId, tvmazeMetadata } from "../tvmaze/tvmaze"

/*
 * The episode metadata of an anime: titles in several languages, a title, picture, air date and length for each episode,
 * and the anime's numbers in other databases (AniDB, TheTVDB, MyAnimeList, …). The source is the public service ani.zip
 * (free, no key, asked by AniList number); its answer is turned into the form the app knows (`Metadata_AnimeMetadata`)
 * and kept in `core.db` (table `episode_metadata`). Own rules (docs/EIGENER-KERN.md §4p):
 *
 * - A kept answer younger than a day is used as it is; an older one is asked again.
 * - The service fails (no network, timeout after 10 s, an error, an answer without episodes): the last kept state, of
 *   any age. Nothing kept: no metadata (`null`); the caller builds the episodes from AniList alone.
 * - Titles: all languages of the service, its romanised title ("x-jat") under "main".
 * - An episode: title in English, else romanised, else Japanese; `summary` = `overview`; `length` = the runtime;
 *   `anidbId` = the AniDB number of the episode; `hasImage` when a picture is there.
 * - Mappings: the numbers the app's type names, in its spelling (`anidb_id` → `anidbId`).
 * - Fanart: the first https picture of `images` with `coverType` "Fanart" (TheTVDB's landscape art, mostly 1920x1080) as
 *   `fanart`, the backdrop of tall tiles in place of AniList's flat banner; none, an empty or another kind of url: no field.
 *   A state kept before 4.5.0 has none until it is asked again (a day at most).
 * - Clearlogo: the same for `coverType` "Clearlogo" (TheTVDB's title logo, a PNG with transparency) as `clearlogo`, drawn
 *   in place of the title text of the heroes and the anime page; none: no field, the title stays text.
 */

type Json = Record<string, unknown>
/** `secret`, `sleep` and `language` only for TMDB (§ below); without the secret TMDB stays out */
type Environment = Pick<CoreEnvironment, "fetch" | "database" | "now"> & Partial<Pick<CoreEnvironment, "secret" | "sleep" | "language">>

export const METADATA_URL = "https://api.ani.zip/mappings?anilist_id="
/** A kept answer this young is not asked again */
export const METADATA_FRESH_MS = 24 * 60 * 60 * 1000
const METADATA_TIMEOUT_MS = 10_000

/** The service's names of the mappings and the app's */
const MAPPINGS: [string, string][] = [
    ["kitsu_id", "kitsuId"], ["mal_id", "malId"], ["type", "type"], ["anilist_id", "anilistId"], ["anisearch_id", "anisearchId"],
    ["anidb_id", "anidbId"], ["livechart_id", "livechartId"], ["thetvdb_id", "thetvdbId"], ["themoviedb_id", "themoviedbId"],
    ["imdb_id", "imdbId"],
]

function isRecord(value: unknown): value is Json {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

const text = (value: unknown) => (typeof value === "string" ? value : "")
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0)

/** One episode of the service in the app's form */
function episodeOf(raw: Json): Json {
    const titles = isRecord(raw.title) ? raw.title : {}
    const image = text(raw.image)
    const overview = text(raw.overview) || text(raw.summary)
    return {
        anidbId: number(raw.anidbEid),
        tvdbId: number(raw.tvdbId),
        title: text(titles.en) || text(titles["x-jat"]) || text(titles.ja),
        image,
        airDate: text(raw.airDate) || text(raw.airdate),
        length: number(raw.runtime) || number(raw.length),
        summary: overview,
        overview,
        episodeNumber: number(raw.episodeNumber),
        episode: text(raw.episode),
        seasonNumber: number(raw.seasonNumber),
        absoluteEpisodeNumber: number(raw.absoluteEpisodeNumber),
        anidbEid: number(raw.anidbEid),
        hasImage: image !== "",
    }
}

/** The url of ani.zip's first https picture of one `coverType`, or "" */
function imageOf(images: unknown, coverType: "Fanart" | "Clearlogo"): string {
    if (!Array.isArray(images)) return ""
    for (const image of images) {
        if (!isRecord(image) || image.coverType !== coverType) continue
        const url = text(image.url).trim()
        if (url.startsWith("https://")) return url
    }
    return ""
}

/** The url of ani.zip's first "Fanart" picture, or "" */
export function fanartOf(images: unknown): string {
    return imageOf(images, "Fanart")
}

/** The url of ani.zip's first "Clearlogo" (the title as a transparent PNG), or "" */
export function clearlogoOf(images: unknown): string {
    return imageOf(images, "Clearlogo")
}

/** ani.zip's landscape picture of the anime (`fanart` above) as the answer's `fanartImage`, or nothing when it has none or the state is older */
export function fanartPart(metadata: Json | null | undefined): { fanartImage?: string } {
    const fanart = metadata?.fanart
    return typeof fanart === "string" && fanart !== "" ? { fanartImage: fanart } : {}
}

/** ani.zip's title logo of the anime (`clearlogo` above) as the answer's `clearlogoImage`, or nothing when it has none or the state is older */
export function clearlogoPart(metadata: Json | null | undefined): { clearlogoImage?: string } {
    const clearlogo = metadata?.clearlogo
    return typeof clearlogo === "string" && clearlogo !== "" ? { clearlogoImage: clearlogo } : {}
}

/** The service's answer in the app's form, or null when it has no episodes */
export function metadataOf(raw: unknown): Json | null {
    if (!isRecord(raw) || !isRecord(raw.episodes) || Object.keys(raw.episodes).length === 0) return null
    const titles: Record<string, string> = {}
    if (isRecord(raw.titles)) {
        for (const [language, title] of Object.entries(raw.titles)) {
            if (typeof title === "string" && title !== "") titles[language === "x-jat" ? "main" : language] = title
        }
    }
    const episodes: Record<string, Json> = {}
    for (const [key, episode] of Object.entries(raw.episodes)) if (isRecord(episode)) episodes[key] = episodeOf(episode)
    const mappings: Json = {}
    if (isRecord(raw.mappings)) {
        for (const [theirs, ours] of MAPPINGS) {
            const value = raw.mappings[theirs]
            if (value !== null && value !== undefined && value !== "") mappings[ours] = value
        }
    }
    const fanart = fanartOf(raw.images)
    const clearlogo = clearlogoOf(raw.images)
    return {
        titles, episodes, episodeCount: number(raw.episodeCount), specialCount: number(raw.specialCount), mappings,
        ...(fanart ? { fanart } : {}), ...(clearlogo ? { clearlogo } : {}),
    }
}

async function kept(database: CoreDatabase, anilistId: number): Promise<{ content: Json, fetchedAt: number } | null> {
    const rows = await inOrder(database, () => database.select().from(episodeMetadata).where(eq(episodeMetadata.anilistId, anilistId)))
    return rows[0] ? { content: rows[0].content, fetchedAt: rows[0].fetchedAt } : null
}

async function ask(environment: Environment, anilistId: number): Promise<Json | null> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), METADATA_TIMEOUT_MS)
    try {
        const response = await environment.fetch(METADATA_URL + anilistId, { method: "GET", headers: { Accept: "application/json" }, signal: controller.signal })
        if (response.status !== 200) return null
        return metadataOf(JSON.parse(await response.text()))
    }
    catch {
        return null
    }
    finally {
        clearTimeout(timer)
    }
}

/**
 * The anime's episode metadata: ani.zip's (kept and fresh, else asked, else the last kept state; null when there is none),
 * with TMDB's episode titles and pictures over it when a TMDB token is there. Only ani.zip's answer is kept.
 */
export async function animeMetadata(environment: Environment, anilistId: number): Promise<Json | null> {
    // a negative number is a title of TVmaze: its episodes come from there, ani.zip knows only AniList's numbers
    if (isTvmazeId(anilistId)) return tvmazeMetadata(environment, anilistId)
    const metadata = await aniZipMetadata(environment, anilistId)
    // the anime page has no banner head (anime-entry-page.tsx): no backdrop is asked here
    if (!metadata || !environment.secret) return metadata
    return (await withTmdb(environment as TmdbEnvironment, metadata, { hasBanner: true })).metadata
}

async function aniZipMetadata(environment: Environment, anilistId: number): Promise<Json | null> {
    const database = await environment.database()
    const last = await kept(database, anilistId)
    if (last && environment.now() - last.fetchedAt < METADATA_FRESH_MS) return last.content
    const fresh = await ask(environment, anilistId)
    if (!fresh) return last?.content ?? null
    const now = environment.now()
    try {
        await inOrder(database, () => database.insert(episodeMetadata).values({ anilistId, content: fresh, fetchedAt: now })
            .onConflictDoUpdate({ target: episodeMetadata.anilistId, set: { content: fresh, fetchedAt: now } }))
    }
    catch {
        // the page gets the metadata all the same; the next opening asks again
    }
    return fresh
}

/*
 * TMDB next to ani.zip (only with a TMDB token; docs: Seanime_Medienserver_Metadaten_Plan §5). ani.zip stays the source
 * of the numbers; TMDB fills missing titles, pictures, descriptions and dates, and gives German titles when the app speaks
 * German. A series' season is mixed in only when it is certain: all of ani.zip's episodes name the same season with the
 * same shift (TMDB number − ani.zip number), and TMDB's season agrees on the air dates. Any TMDB failure changes nothing.
 */

type TmdbEnvironment = Pick<CoreEnvironment, "fetch" | "secret" | "database" | "now" | "sleep" | "language">
export type TmdbAdditions = { metadata: Json | null, backdrop: string | null }

const DAY_MS = 24 * 60 * 60 * 1000
/** TMDB's stand-in names ("Episode 5", "Folge 5", "第5話", ...) are no title */
const STAND_IN = /^(episode|folge|episodio|épisode|episódio|эпизод|серия|에피소드)\s*\d+$|^第\s*\d+\s*[話话集]$|^\d+\s*(화|회)$/i
const usableName = (name: string) => name.trim() !== "" && !STAND_IN.test(name.trim())
const sameDay = (ours: unknown, theirs: string | null) => {
    const a = Date.parse(text(ours))
    const b = theirs ? Date.parse(theirs) : Number.NaN
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= DAY_MS
}
const mainEntries = (episodes: Json) => Object.entries(episodes)
    .filter((entry): entry is [string, Json] => /^[1-9]\d*$/.test(entry[0]) && isRecord(entry[1]))

/** The backdrop without text first, then the best voted */
export function tmdbBackdropOf(images: TmdbImages | null): string | null {
    const best = [...(images?.backdrops ?? [])].sort((a, b) => Number(a.language !== null) - Number(b.language !== null) || b.votes - a.votes)[0]
    return best ? tmdbImageUrl(best.path) : null
}

/** The season all of ani.zip's episodes name and the shift of their numbers; null unless there is exactly one */
export function tmdbSeasonPlan(episodes: Json): { season: number, shift: number } | null {
    let plan: { season: number, shift: number } | null = null
    for (const [key, episode] of mainEntries(episodes)) {
        const season = number(episode.seasonNumber)
        const inSeason = number(episode.episodeNumber)
        if (season < 1 || inSeason < 1) return null
        const shift = inSeason - Number(key)
        if (plan && (plan.season !== season || plan.shift !== shift)) return null
        plan = { season, shift }
    }
    return plan
}

/** TMDB's season is the one ani.zip means: same number, and the compared air dates (at least one) agree */
function agrees(episodes: Json, plan: { season: number, shift: number }, season: TmdbSeason): boolean {
    if (season.number !== plan.season) return false
    const byNumber = new Map(season.episodes.map(episode => [episode.number, episode]))
    let compared = 0
    for (const [key, episode] of mainEntries(episodes)) {
        const theirs = byNumber.get(Number(key) + plan.shift)
        if (!theirs || !text(episode.airDate) || !theirs.airDate) continue
        if (!sameDay(episode.airDate, theirs.airDate)) return false
        compared++
    }
    return compared > 0
}

type Filling = { name: string, localName: string, overview: string, image: string | null, airDate: string | null }

/** ani.zip's episode with TMDB's parts where it has none (the title in the app language wins); a new one when ani.zip lacks it */
function filled(ours: Json | undefined, theirs: Filling, local: boolean, numbers: Json): Json {
    const episode: Json = ours ? { ...ours } : {
        anidbId: 0, tvdbId: 0, title: "", image: "", airDate: "", length: 0, summary: "", overview: "",
        episode: "", absoluteEpisodeNumber: 0, anidbEid: 0, hasImage: false, ...numbers,
    }
    if (local && usableName(theirs.localName)) episode.title = theirs.localName
    else if (!text(episode.title) && usableName(theirs.name)) episode.title = theirs.name
    if (!text(episode.image) && theirs.image) {
        episode.image = theirs.image
        episode.hasImage = true
    }
    if (!text(episode.overview) && theirs.overview) {
        episode.overview = theirs.overview
        episode.summary = theirs.overview
    }
    if (!text(episode.airDate) && theirs.airDate) episode.airDate = theirs.airDate
    return episode
}

/** `count`: ani.zip's number of episodes; a TMDB episode ani.zip does not have yet is added only up to it */
/** `language`: the app language's TMDB locale, null for English */
async function seasonFilled(environment: TmdbEnvironment, id: number, episodes: Json, language: TmdbLanguage | null, count: number): Promise<Json | null> {
    const plan = tmdbSeasonPlan(episodes)
    if (!plan) return null
    const english = await tmdbSeason(id, plan.season, "en-US", environment)
    if (!english || !agrees(episodes, plan, english)) return null
    const translated = language ? await tmdbSeason(id, plan.season, language, environment).catch(() => null) : null
    const localOf = new Map((translated?.episodes ?? []).map(episode => [episode.number, episode]))
    const result: Json = { ...episodes }
    for (const theirs of english.episodes) {
        const key = theirs.number - plan.shift
        if (key < 1) continue
        const ours = isRecord(episodes[String(key)]) ? episodes[String(key)] as Json : undefined
        if (!ours && key > count) continue
        const local = localOf.get(theirs.number)
        result[String(key)] = filled(ours, {
            name: theirs.name,
            localName: local?.name ?? "",
            overview: local?.overview || theirs.overview,
            image: theirs.stillPath ? tmdbImageUrl(theirs.stillPath, "w500") : null,
            airDate: theirs.airDate,
        }, language !== null, { episodeNumber: theirs.number, seasonNumber: plan.season })
    }
    return result
}

async function movieFilled(environment: TmdbEnvironment, id: number, episodes: Json, language: TmdbLanguage | null): Promise<Json | null> {
    const movie = await tmdbMovie(id, language ?? "en-US", environment)
    if (!movie) return null
    const ours = isRecord(episodes["1"]) ? episodes["1"] : undefined
    return {
        ...episodes,
        "1": filled(ours, {
            name: movie.title,
            // TMDB gives the original (Japanese) title when it has none in the asked language
            localName: language && movie.title !== movie.originalTitle ? movie.title : "",
            overview: movie.overview,
            image: movie.backdropPath ? tmdbImageUrl(movie.backdropPath, "w780") : null,
            airDate: movie.releaseDate,
        }, language !== null, { episodeNumber: 1, seasonNumber: 1 }),
    }
}

/**
 * TMDB's additions to ani.zip's metadata: the filled episodes and, when AniList has no banner (`hasBanner` false), a
 * backdrop. Without a token, without ani.zip's TMDB number or on any failure the metadata stays as it is.
 */
export async function withTmdb(environment: TmdbEnvironment, metadata: Json | null, anime: { hasBanner: boolean, movie?: boolean }): Promise<TmdbAdditions> {
    const unchanged = { metadata, backdrop: null }
    const mappings: Json = isRecord(metadata?.mappings) ? metadata.mappings : {}
    const id = Number(mappings.themoviedbId)
    if (!metadata || !Number.isInteger(id) || id <= 0) return unchanged
    try {
        if (!(await tmdbToken(environment))) return unchanged
        const movie = anime.movie === true || mappings.type === "MOVIE"
        const tmdbLanguage = tmdbLanguageOf(environment.language?.() ?? "en")
        const language = tmdbLanguage === "en-US" ? null : tmdbLanguage
        const episodes = isRecord(metadata.episodes) ? metadata.episodes : {}
        const [images, filledEpisodes] = await Promise.all([
            anime.hasBanner ? null : tmdbImages(movie ? "movie" : "tv", id, environment).catch(() => null),
            (movie ? movieFilled(environment, id, episodes, language) : seasonFilled(environment, id, episodes, language, number(metadata.episodeCount))).catch(() => null),
        ])
        return { metadata: filledEpisodes ? { ...metadata, episodes: filledEpisodes } : metadata, backdrop: tmdbBackdropOf(images) }
    }
    catch {
        return unchanged
    }
}


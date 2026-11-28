// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/requests/defineStreamHandler.md: Serienfolge als {metaId}:{staffel}:{folge}; docs/api/responses/manifest.md: types, idPrefixes), den ID-Formen anilist:/kitsu:/mal:/anidb:/tmdb:/tvdb: der Anime-Addons und der Form von `mappings`/`episodes` in library/metadata.ts; kein Addon-Quelltext

import type { StreamResource } from "./manifest"

/*
 * Which id an addon is asked with. `idCandidates` lists the ids of one episode in a fixed order (AniList first, it is
 * always there; then the numbers ani.zip kept); `pickId` takes the first the addon's `stream` resource accepts.
 * Season and episode of the IMDb, TMDB and TheTVDB ids come from ani.zip only: when one is missing the id is left out.
 */

type Json = Record<string, unknown>

export type IdCandidate = { type: "series" | "movie", id: string }

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)

/** A positive whole number as text, or "" */
function numberText(value: unknown): string {
    if (typeof value === "number" && Number.isInteger(value) && value > 0) return String(value)
    if (typeof value === "string" && /^\d+$/.test(value.trim()) && Number(value) > 0) return value.trim()
    return ""
}

function imdbOf(value: unknown): string {
    if (typeof value !== "string") return ""
    const id = value.trim().toLowerCase()
    if (/^tt\d+$/.test(id)) return id
    return /^\d+$/.test(id) ? "tt" + id : ""
}

/**
 * The ids of episode `episode` (the AniList progress number) of `media` (AniList), with `metadata` the kept ani.zip
 * answer or null. A movie gets ids without an episode.
 */
export function idCandidates(media: Json, metadata: Json | null, episode: number): IdCandidate[] {
    const movie = media.format === "MOVIE"
    const type = movie ? "movie" : "series"
    const mappings = metadata && isRecord(metadata.mappings) ? metadata.mappings : {}
    const episodes = metadata && isRecord(metadata.episodes) ? metadata.episodes : {}
    const anizipEpisode = isRecord(episodes[String(episode)]) ? episodes[String(episode)] as Json : {}
    const season = numberText(anizipEpisode.seasonNumber)
    const seasonEpisode = numberText(anizipEpisode.episodeNumber)
    const ep = numberText(episode)
    if (!movie && ep === "") return []

    const candidates: IdCandidate[] = []
    const withEpisode = (prefix: string, id: string) => {
        if (id !== "") candidates.push({ type, id: movie ? `${prefix}${id}` : `${prefix}${id}:${ep}` })
    }
    const withSeason = (prefix: string, id: string) => {
        if (id === "") return
        if (movie) candidates.push({ type, id: `${prefix}${id}` })
        else if (season !== "" && seasonEpisode !== "") candidates.push({ type, id: `${prefix}${id}:${season}:${seasonEpisode}` })
    }
    withEpisode("anilist:", numberText(media.id))
    withEpisode("kitsu:", numberText(mappings.kitsuId))
    withEpisode("mal:", numberText(media.idMal) || numberText(mappings.malId))
    withEpisode("anidb:", numberText(mappings.anidbId))
    withSeason("", imdbOf(mappings.imdbId))
    withSeason("tmdb:", numberText(mappings.themoviedbId))
    withSeason("tvdb:", numberText(mappings.thetvdbId))
    return candidates
}

/** The type the addon is asked with: the candidate's, else "anime" when the resource names only that; null: none fits */
function typeFor(resource: StreamResource, candidate: IdCandidate): string | null {
    if (resource.types.length === 0 || resource.types.includes(candidate.type)) return candidate.type
    return resource.types.includes("anime") ? "anime" : null
}

/** The first candidate the addon's `stream` resource takes, with the type to ask for; null when it takes none */
export function pickId(resource: StreamResource, candidates: IdCandidate[]): { type: string, id: string } | null {
    for (const candidate of candidates) {
        const type = typeFor(resource, candidate)
        if (type === null) continue
        const prefixes = resource.idPrefixes
        if (prefixes === null || prefixes.length === 0 || prefixes.some(prefix => candidate.id.startsWith(prefix))) return { type, id: candidate.id }
    }
    return null
}

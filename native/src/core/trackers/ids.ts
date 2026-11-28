// geschrieben nach: Plan Tracking-Dienste (Lauf L1), Kern ohne Trakt

/* Which ids each service gets for a watched episode. When it is not clear, nothing is sent. */

export type TrackerMedia = {
    anilistId: number
    malId?: number | null
    anidbId?: number | null
    imdbId?: string | null
    themoviedbId?: number | null
    thetvdbId?: number | null
    movie?: boolean
}

export type TrackerEpisode = { number: number, recap?: boolean }

export type TrackerIds = { anilist?: number, mal?: number, anidb?: number, tmdb?: number, imdb?: string, tvdb?: number }

export type TrackerItem = { kind: "show", ids: TrackerIds, episode: { number: number } } | { kind: "movie", ids: TrackerIds }

function notMapped(media: TrackerMedia, episode: TrackerEpisode | null): null {
    console.log(`[Core] info tracker: not mapped ${media.anilistId} ep ${episode ? episode.number : "-"}`)
    return null
}

function isId(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0
}

function isClearEpisode(episode: TrackerEpisode | null): episode is TrackerEpisode {
    return episode !== null && Number.isInteger(episode.number) && episode.number >= 1 && !episode.recap
}

export function simklItemOf(media: TrackerMedia, episode: TrackerEpisode | null): TrackerItem | null {
    if (media.movie) {
        const ids: TrackerIds = {}
        if (isId(media.malId)) ids.mal = media.malId
        if (isId(media.anidbId)) ids.anidb = media.anidbId
        return Object.keys(ids).length > 0 ? { kind: "movie", ids } : notMapped(media, episode)
    }
    if (!isId(media.anilistId) || !isClearEpisode(episode)) return notMapped(media, episode)
    const ids: TrackerIds = { anilist: media.anilistId }
    if (isId(media.malId)) ids.mal = media.malId
    return { kind: "show", ids, episode: { number: episode.number } }
}

function mdblistIdsOf(media: TrackerMedia): TrackerIds | null {
    if (isId(media.themoviedbId)) return { tmdb: media.themoviedbId }
    if (typeof media.imdbId === "string" && /^tt\d+$/.test(media.imdbId)) return { imdb: media.imdbId }
    if (isId(media.thetvdbId)) return { tvdb: media.thetvdbId }
    return null
}

export function mdblistItemOf(media: TrackerMedia, episode: TrackerEpisode | null): TrackerItem | null {
    const ids = mdblistIdsOf(media)
    if (!ids) return notMapped(media, episode)
    if (media.movie) return { kind: "movie", ids }
    if (!isClearEpisode(episode)) return notMapped(media, episode)
    return { kind: "show", ids, episode: { number: episode.number } }
}

/** the queue's duplicate key */
export function trackerItemKey(media: TrackerMedia, episode: TrackerEpisode | null): string {
    return `${media.anilistId}:${episode ? episode.number : "movie"}`
}

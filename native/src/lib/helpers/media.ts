import type { AL_BaseAnime, Nullish } from "@/api/generated/types"

/** How many episodes are out: up to the one airing next, else all of them; -1 without an anime */
export function anilist_getCurrentEpisodes(anime: Nullish<AL_BaseAnime>): number {
    if (!anime) return -1
    const next = anime.nextAiringEpisode?.episode
    return next ? next - 1 : anime.episodes ?? 0
}

export function anilist_getUnwatchedCount(anime: Nullish<AL_BaseAnime>, progress: Nullish<number>): number | false {
    return !!anime && anilist_getCurrentEpisodes(anime) - (progress ?? 0)
}

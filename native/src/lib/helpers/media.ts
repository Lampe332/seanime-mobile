import type { AnilistAnime, Nullish } from "@/api/types"

/** How many episodes are out: up to the one airing next, else all of them; -1 without an anime */
export function airedEpisodesOf(anime: Nullish<AnilistAnime>): number {
    if (!anime) return -1
    const next = anime.nextAiringEpisode?.episode
    return next ? next - 1 : anime.episodes ?? 0
}

export function unwatchedCountOf(anime: Nullish<AnilistAnime>, progress: Nullish<number>): number | false {
    return !!anime && airedEpisodesOf(anime) - (progress ?? 0)
}

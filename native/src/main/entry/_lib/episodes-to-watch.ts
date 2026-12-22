import type { Anime_Episode } from "@/api/generated/types"

type Numbered = Pick<Anime_Episode, "episodeNumber" | "progressNumber">
const numberOf = (episode: Numbered) => episode.progressNumber || episode.episodeNumber

/** The episodes after the progress, by their number: a list with a gap would be off by one by its places. All of them backwards once the anime is done. */
export function episodesToWatch<T extends Numbered>(episodes: readonly T[], progress: number | undefined, total: number | undefined): T[] {
    if (!progress) return [...episodes]
    if (total && progress === total) return [...episodes].reverse()
    return episodes.filter(episode => numberOf(episode) > progress)
}

/** The episode that starts when the page opens to play: the link's (`?episode=`), else the next one to watch. */
export function episodeToStart<T extends Numbered>(episodes: readonly T[], next: readonly T[], linked: number | undefined): T | undefined {
    return (linked ? episodes.find(episode => numberOf(episode) === linked) : undefined) ?? next[0]
}

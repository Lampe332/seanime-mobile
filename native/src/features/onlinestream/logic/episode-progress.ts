import type { WatchPositions, Nullish } from "@/api/types"
import { getEpisodePercentageComplete } from "@/api/hooks/continuity.hooks"

/** How far a started episode is, for the bar on its row; undefined when no position is known or the episode is finished. */
export function startedPercent(history: Nullish<WatchPositions>, mediaId: number, episode: number, progress: Nullish<number>): number | undefined {
    if (progress && episode <= progress) return undefined
    return getEpisodePercentageComplete(history, mediaId, episode) || undefined
}

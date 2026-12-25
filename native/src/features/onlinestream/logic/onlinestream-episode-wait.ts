export const EPISODE_LIST_SLOW_MS = 12_000
export const EPISODE_LIST_LIMIT_MS = 30_000

/** The episode list's wait: the skeleton alone, then with a hint, then given up */
export function episodeListWait(elapsedMs: number): "loading" | "slow" | "timeout" {
    return elapsedMs >= EPISODE_LIST_LIMIT_MS ? "timeout" : elapsedMs >= EPISODE_LIST_SLOW_MS ? "slow" : "loading"
}

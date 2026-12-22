// Session-only state: returning to a series keeps its selected episode without
// writing progress or overriding a deliberate Home continuation URL.
const selectedEpisodes = new Map<number, number>()
export function rememberMobileEpisode(mediaId: number, episode: number) {
    selectedEpisodes.set(mediaId, episode)
}
/**
 * Previous/next of the online page and player: the nearest episode the provider has, below or above the current one, so a
 * gap in the numbering (1, 2, 4 or a 12.5) is stepped over instead of ending at ±1; null when there is none.
 */
export function neighbourEpisode(numbers: number[], current: number | null, which: "next" | "previous"): number | null {
    if (current === null) return null
    let found: number | null = null
    for (const n of numbers) {
        if (which === "next" ? n > current && (found === null || n < found) : n < current && (found === null || n > found)) found = n
    }
    return found
}

/**
 * The episode to show: the one in the link, the one chosen this session, the next to watch, the first. A list that lost
 * the episode on screen (`current`, e.g. after a Sub/Dub or provider change) moves to the nearest one below it, else above
 * it, instead of jumping back to the link's, the next to watch or the first.
 */
export function getMobileInitialEpisode(mediaId: number, numbers: number[], progress: number, urlEpisode?: number, current?: number | null) {
    const nearest = current == null ? null : neighbourEpisode(numbers, current, "previous") ?? neighbourEpisode(numbers, current, "next")
    if (nearest !== null) return nearest
    return [urlEpisode, selectedEpisodes.get(mediaId), progress + 1, numbers[0]].find(n => n !== undefined && numbers.includes(n))
}

/**
 * The episode for a list that just came in. A running episode stays, also when the list lacks it: another source's list
 * must not start a different episode by itself. Only while nothing plays the nearest one takes its place.
 */
export function episodeForList({ mediaId, numbers, progress, urlEpisode, current, playing }: {
    mediaId: number
    numbers: number[]
    progress: number
    urlEpisode?: number | null
    current: number | null
    playing: boolean
}): number | null {
    if (current !== null && (playing || numbers.includes(current))) return current
    return getMobileInitialEpisode(mediaId, numbers, progress, urlEpisode ?? undefined, current) ?? null
}

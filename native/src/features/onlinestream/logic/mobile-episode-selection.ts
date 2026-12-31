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

/** The number under which the list has the episode, else null; a film's only entry counts whatever its number is */
export function episodeInList(numbers: number[], episode: number, total?: number | null): number | null {
    if (numbers.includes(episode)) return episode
    return total === 1 && numbers.length === 1 ? numbers[0] : null
}

type Wanted = { mediaId: number, progress: number, total?: number | null, urlEpisode?: number | null }

/** The episode "Continue" means: the one in the link, the one chosen this session, the next to watch; null once all are watched */
export function wantedEpisode({ mediaId, progress, total, urlEpisode }: Wanted): number | null {
    if (urlEpisode != null && Number.isFinite(urlEpisode)) return urlEpisode
    return selectedEpisodes.get(mediaId) ?? (total && progress >= total ? null : progress + 1)
}

/**
 * The episode whose source is asked for, or null. While the list is still on its way that is the chosen or wanted one
 * (the core gets the list itself); once it is there, only one it has.
 */
export function askedEpisode({ listPending, listReady, providerReady, chosen, current, wanted, settled, numbers }: {
    listPending: boolean
    listReady: boolean
    /** the provider is known for sure, with its sub/dub */
    providerReady: boolean
    /** `current` belongs to this anime */
    chosen: boolean
    current: number | null
    wanted: number | null
    settled: boolean
    numbers: number[]
}): number | null {
    if (listPending) return !providerReady ? null : chosen && current !== null ? (settled ? current : null) : wanted
    return listReady && chosen && settled && current !== null && numbers.includes(current) ? current : null
}

/**
 * the wanted episode if the list lacks it. The page may show another one then (getMobileInitialEpisode), but it must
 * not start it by itself.
 */
export function missingWantedEpisode({ numbers, ...wanted }: Wanted & { numbers: number[] }): number | null {
    const episode = wantedEpisode(wanted)
    return episode === null || episodeInList(numbers, episode, wanted.total) !== null ? null : episode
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

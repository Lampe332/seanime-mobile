/*
 * episode-window.ts (Vollprüfung V1): a long online episode list (Black Clover 170) pushed characters, relations and
 * recommendations out of reach. The page shows EPISODE_WINDOW episodes first, from the next unwatched one (else from the
 * first), and a row that shows them all in place.
 */

export const EPISODE_WINDOW = 10

/** The episodes shown before "Show all": all of them when only a couple more would be hidden */
export function episodeWindow<T extends { number: number }>(episodes: readonly T[], progress: number, size = EPISODE_WINDOW): readonly T[] {
    return episodeWindowBy(episodes, e => e.number, progress, size)
}

/** R18 (V1): the same window for lists numbered otherwise (the library's progressNumber, a torrent list's episodeNumber) */
export function episodeWindowBy<T>(episodes: readonly T[], numberOf: (episode: T) => number, progress: number, size = EPISODE_WINDOW): readonly T[] {
    if (episodes.length <= size + 2) return episodes
    const next = progress > 0 ? episodes.findIndex(e => numberOf(e) > progress) : 0
    const start = Math.min(Math.max(next, 0), episodes.length - size)
    return episodes.slice(start, start + size)
}

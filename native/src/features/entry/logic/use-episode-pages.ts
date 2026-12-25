import { firstOpenPage, pageWithin } from "@/features/entry/logic/episode-row"
import { episodeWindowBy } from "@/features/onlinestream/logic/episode-window"
import React from "react"

export const EPISODE_PAGE = 24
export const PAGINATE_FROM = 29

/**
 * Ten episodes from the next unwatched one; the rest behind "Show all" in place, remembered for this anime. A long list then
 * comes in pages and opens on the page of the next unwatched episode.
 */
export function useEpisodePages<T>(all: T[], numberOf: (episode: T) => number, progress: number, mediaId: number) {
    const [chosenPage, setPage] = React.useState<number | null>(null)
    const [allShownFor, setAllShownFor] = React.useState<number | null>(null)
    const windowed = episodeWindowBy(all, numberOf, progress)
    const allShown = allShownFor === mediaId || windowed.length === all.length
    const paginate = allShown && all.length >= PAGINATE_FROM
    const pages = paginate ? Math.ceil(all.length / EPISODE_PAGE) : 1
    const numbers = all.map(numberOf)
    const page = pageWithin(chosenPage ?? firstOpenPage(numbers, progress, EPISODE_PAGE), pages)
    const showAll = () => {
        setAllShownFor(mediaId)
        setPage(null)
    }
    return {
        episodes: !allShown ? windowed : paginate ? all.slice((page - 1) * EPISODE_PAGE, page * EPISODE_PAGE) : all,
        numbers, pages, page, setPage, allShown, showAll,
    }
}

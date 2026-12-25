import type { AnilistAnime, AnilistManga, AnimeSearchPage, MangaSearchPage } from "@/api/types"
import { useLastData } from "@/hooks/use-last-data"
import React from "react"
import { listRowState, mediaPage } from "@/lib/helpers/media-page"


export type Media = AnilistAnime | AnilistManga
export type MediaType = "anime" | "manga"

/**
 * A Discover tab: it rises 6dp and fades in each time it is picked (swapIn's move, the phone curve or the tablet's ease-out),
 * drawn as one GPU layer only while it moves (the hidden panes never get one); hidden while another tab shows, its native
 * views kept (display none would take them down and build them again on the next switch). Reduced motion: it is simply there.
 */
/** Pulling down reads the rows of the tab on screen again; each mounted row hands in its own request here */
export type RowRefreshes = Set<() => Promise<unknown>>
export const RowRefreshContext = React.createContext<RowRefreshes | null>(null)

// A plugin can turn the server's answer into null: a broken answer shows the row's error with Reload, not "nothing here".
export const mediaOf = (data: AnimeSearchPage | MangaSearchPage | null) => (mediaPage(data) ?? null) as Media[] | null

export type RowItems<T = Media> = {
    /** The items to show; undefined while there is nothing yet, or the row failed */
    items: T[] | undefined
    /** The items are the last genre's, dimmed until the new genre arrives */
    stale: boolean
    failed: boolean
    /** React Query holds the request until the connection is back */
    offline: boolean
    retry: () => void
}

type RowQuery<D> = { data: D | undefined, isError: boolean, isFetching: boolean, isPaused: boolean, refetch: () => unknown }

/**
 * A row's state: bones until the first answer, the last genre's items (dimmed) while the next genre loads, the notice
 * when the request failed (bones again while it is retried) or waits for the connection.
 */
export function useRowItems<D, T>(query: RowQuery<D>, select: (data: D | null) => T[] | null): RowItems<T> {
    const last = useLastData(query.data)
    const refreshes = React.useContext(RowRefreshContext)
    const { refetch } = query
    React.useEffect(() => {
        if (!refreshes) return undefined
        const refresh = async () => refetch()
        refreshes.add(refresh)
        return () => void refreshes.delete(refresh)
    }, [refreshes, refetch])
    // `select` is a module-level function per row; the items only change with the data. null: a broken answer.
    const selected = React.useMemo(() => last === undefined ? undefined : select(last ?? null), [last, select])
    const items = selected ?? undefined
    const waiting = query.data === undefined
    const failed = listRowState(query, waiting ? undefined : items) === "error"
    const offline = waiting && query.isPaused
    return {
        items: failed || offline ? undefined : items,
        stale: waiting && !failed && !offline && items !== undefined,
        failed,
        offline,
        retry: () => void query.refetch(),
    }
}

export const unavailable = (row: RowItems<unknown>) => row.failed || row.offline

/** Bones while the trending titles load, also while a new genre loads after one without titles. */
export const spotlightLoading = (row: RowItems, spotlight: Media[]) => !unavailable(row) && (!row.items || (row.stale && !spotlight.length))

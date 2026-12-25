import { FIRST_ROWS, type Media, NO_SWAP, STAGED_ROWS, type Swap, SWAP_ROWS } from "@/features/search/search-results"
import { nextSwapFrom, type SearchType } from "@/features/search/logic/search-phone"
import React from "react"

type StagedResults = {
    gridItems: Media[]
    columns: number
    /** The search the items belong to; another key is a new result list */
    shownKey: string | undefined
    cellType: SearchType
    stale: boolean
}

/** Brings the search results into the grid a few rows per frame, so no single commit draws all cells at once. */
export function useStagedResults({ gridItems, columns, shownKey, cellType, stale }: StagedResults) {
    // The first results of a search come in over a few frames: the rows the screen shows under the head first, then
    // one more row per frame (all cells in one commit dropped frames on the S22). Only when the grid had no cards
    // before; new results over dimmed ones reuse the mounted cells.
    const showing = gridItems.length > 0
    const [wasShowing, setWasShowing] = React.useState(showing)
    const [stagedRows, setStagedRows] = React.useState(0)
    // New results over shown cards (a sort chip, a filter, a typed title) reach the mounted cells a few rows per
    // frame: the rows under the head first, the cells further down keep their dimmed card until their turn. The cards
    // before come from here, not from each cell: a cell keeping its card in state set it again on every recycle while
    // scrolling, a second render per cell
    const [seen, setSeen] = React.useState({ key: shownKey, items: gridItems, type: cellType })
    const [swap, setSwap] = React.useState<Swap>(NO_SWAP)
    if (shownKey !== seen.key || gridItems !== seen.items || cellType !== seen.type) {
        setSeen({ key: shownKey, items: gridItems, type: cellType })
        if (shownKey !== seen.key) {
            setSwap(wasShowing && showing && !stale && seen.items.length
                ? { from: nextSwapFrom(0, columns * SWAP_ROWS, gridItems.length), before: seen.items, type: seen.type }
                : NO_SWAP)
        }
    }
    const swapping = swap.from !== Infinity
    const swapLength = gridItems.length
    React.useEffect(() => {
        if (!swapping) return
        const frame = requestAnimationFrame(() => setSwap(current => {
            const from = nextSwapFrom(current.from, columns * SWAP_ROWS, swapLength)
            return from === Infinity ? NO_SWAP : { ...current, from }
        }))
        return () => cancelAnimationFrame(frame)
    }, [swapping, swap.from, swapLength, columns])
    if (showing !== wasShowing) {
        setWasShowing(showing)
        setStagedRows(showing ? FIRST_ROWS : 0)
    }
    const firstBatch = stagedRows > 0 && stagedRows * columns < gridItems.length
    if (stagedRows && !firstBatch) setStagedRows(0)
    React.useEffect(() => {
        if (!firstBatch) return
        const frame = requestAnimationFrame(() => setStagedRows(rows => rows && rows < STAGED_ROWS ? rows + 1 : 0))
        return () => cancelAnimationFrame(frame)
    }, [stagedRows, firstBatch])
    const listItems = firstBatch ? gridItems.slice(0, columns * stagedRows) : gridItems
    return { listItems, firstBatch, swap }
}

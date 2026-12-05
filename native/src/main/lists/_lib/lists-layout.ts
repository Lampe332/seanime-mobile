/*
 * Part "lists" (4.6.0 package 12a). Classic keeps the bare cover grid and the soft accent on the chosen status; New sets each
 * cover on its own tile (glass's small tint while glass is on) and fills the chosen status with the accent. The page reads
 * the part once (ListsCollection: listsSlots(usePart("lists"))); this file has no React Native in it, so it is tested alone.
 */

/** The tile's inset around the cover, dp */
export const LIST_TILE_PAD = 6

export type ListsSlots = {
    fresh: boolean
    /** inset of the tile around each cover; 0 draws no tile */
    tilePad: number
    /** the chosen status chip filled with the accent instead of its soft tint */
    fillChosen: boolean
}

export function listsSlots(variant: "classic" | "new"): ListsSlots {
    const fresh = variant === "new"
    return { fresh, tilePad: fresh ? LIST_TILE_PAD : 0, fillChosen: fresh }
}

/** The cover's width inside its tile: the grid cell less the tile's inset on both sides */
export function tileCoverWidth(cell: number, slots: ListsSlots) {
    return Math.max(0, cell - slots.tilePad * 2)
}

/*
 * 4.6.0 package 12b, part "discover": the one decision of the Discover tab. Classic keeps its rows as they are. New sets the
 * covers and the spotlight's phone cards on glass tiles (the quiet carrier with glass on, the raised surface without),
 * rounds the spotlight like iOS 27 with a hairline rim, fills today's date in the accent and gives the rows bolder titles.
 */
export type DiscoverLook = {
    /** the New look instead of Classic */
    fresh: boolean
    /** the spotlight card's corner in dp */
    spotlightRadius: number
    /** the spotlight card's least height in dp (tablet, wide cards) */
    spotlightMinHeight: number
    /** the row titles' classes; undefined keeps PhoneSection's own */
    titleClass: string | undefined
}

/** a tile's inset around its cover: the cover's 12dp corner plus this gives the tile's corner */
export const TILE_PAD = 6
export const TILE_RADIUS = 12 + TILE_PAD

export function discoverLook(variant: "classic" | "new"): DiscoverLook {
    if (variant !== "new") return { fresh: false, spotlightRadius: 16, spotlightMinHeight: 216, titleClass: undefined }
    return { fresh: true, spotlightRadius: 24, spotlightMinHeight: 248, titleClass: "text-[22px] leading-[28px] font-bold" }
}

/** the cover's width inside a tile of the row's width */
export const tileInner = (width: number) => Math.max(0, width - TILE_PAD * 2)

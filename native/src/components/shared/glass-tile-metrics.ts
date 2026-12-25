/*
 * The New look's parts (Discover, Downloads): the glass tile's measures. A tile insets its cover by TILE_PAD, so its corner is the
 * cover's 12dp corner plus the inset (concentric, as iOS 27 rounds nested shapes).
 */

/** a tile's inset around its cover */
export const TILE_PAD = 6
/** the tile's corner: the cover's 12dp plus the inset */
export const TILE_RADIUS = 12 + TILE_PAD

/** the cover's width inside a tile of the given width */
export const tileInner = (width: number) => Math.max(0, width - TILE_PAD * 2)

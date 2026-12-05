/*
 * 4.6.0 package 10c, part "cards": the one decision of the anime and manga cards app-wide (PhoneCoverCard, MediaEntryCard,
 * CoverBadges). Classic keeps the corner tabs and the bare card. New (R5a, #17) drops the tile around the cover: the poster
 * itself is the card, rounded 20dp, its title 12dp below (iOS 27), and turns the corner tabs into chips inset from the cover's edges, the card's own
 * mark (new episodes, unread chapters) filled in the accent instead of the accent text on a dark tab.
 */
export type CardLook = {
    /** the New look instead of Classic */
    fresh: boolean
    /** the card brings its own tile (unless it already stands on one, GlassTile); New has none since R5a (#17: the poster is the card) */
    tile: boolean
    /** the cover's corner in dp (New: 20, 16 on a narrow card) */
    coverRadius: (width: number) => number
    /** the space between the cover and the title in dp (New: 12) */
    titleGap: number
    /** the title always keeps room for two lines, so the cards of a row end level (#18) */
    titleTwoLines: boolean
    /** the cover's marks as inset chips instead of tabs out of the corners */
    chips: boolean
    /** a chip's inset from the cover's edges in dp */
    chipInset: number
    /** the chip's ground (dark, as the template's "Dub" chip) and its 1px rim */
    chipGround: string
    chipRim: string
}

export function cardLook(variant: "classic" | "new"): CardLook {
    if (variant !== "new") return { fresh: false, tile: false, coverRadius: CLASSIC_RADIUS, titleGap: 8, titleTwoLines: false, chips: false, chipInset: 0, chipGround: "", chipRim: "" }
    return { fresh: true, tile: false, coverRadius: newCoverRadius, titleGap: 12, titleTwoLines: true, chips: true, chipInset: 6, chipGround: "rgba(10,10,12,0.62)", chipRim: "rgba(255,255,255,0.16)" }
}

const CLASSIC_RADIUS = () => 12

/** iOS 27's poster corner: 20dp, 16dp on a card narrower than 140dp (four across on a phone), where 20 would read as a blob */
export function newCoverRadius(width: number): number {
    return width > 0 && width < 140 ? 16 : 20
}

/** The ink on an accent-filled chip: near-black on a light accent (dark mode's step 300), white on a dark one (light mode) */
export function chipInk(accent: string): string {
    const [r, g, b] = (accent.match(/[\d.]+/g) ?? []).map(Number)
    if ([r, g, b].some(v => v === undefined || Number.isNaN(v))) return "#ffffff"
    const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.4 ? "#141418" : "#ffffff"
}

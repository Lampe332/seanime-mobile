/*
 * 4.6.0 package 10c, part "cards": the one decision of the anime and manga cards app-wide (PhoneCoverCard, MediaEntryCard,
 * CoverBadges). Classic keeps the corner tabs and the bare card. New sets each card on its own tile (iOS 27: cards are
 * content, so the quiet carrier, no blur) and turns the corner tabs into chips inset from the cover's edges, the card's own
 * mark (new episodes, unread chapters) filled in the accent instead of the accent text on a dark tab.
 */
export type CardLook = {
    /** the New look instead of Classic */
    fresh: boolean
    /** the card brings its own tile (unless it already stands on one, GlassTile) */
    tile: boolean
    /** the cover's marks as inset chips instead of tabs out of the corners */
    chips: boolean
    /** a chip's inset from the cover's edges in dp */
    chipInset: number
    /** the chip's ground (dark, as the template's "Dub" chip) and its 1px rim */
    chipGround: string
    chipRim: string
}

export function cardLook(variant: "classic" | "new"): CardLook {
    if (variant !== "new") return { fresh: false, tile: false, chips: false, chipInset: 0, chipGround: "", chipRim: "" }
    return { fresh: true, tile: true, chips: true, chipInset: 6, chipGround: "rgba(10,10,12,0.62)", chipRim: "rgba(255,255,255,0.16)" }
}

/** The ink on an accent-filled chip: near-black on a light accent (dark mode's step 300), white on a dark one (light mode) */
export function chipInk(accent: string): string {
    const [r, g, b] = (accent.match(/[\d.]+/g) ?? []).map(Number)
    if ([r, g, b].some(v => v === undefined || Number.isNaN(v))) return "#ffffff"
    const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.4 ? "#141418" : "#ffffff"
}

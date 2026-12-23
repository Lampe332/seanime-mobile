import { contrastRatio, luminance, type RGB } from "@/lib/theme/palette"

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
    return { fresh: true, tile: false, coverRadius: newCoverRadius, titleGap: 12, titleTwoLines: true, chips: true, chipInset: 6, chipGround: "rgba(10,10,12,0.72)", chipRim: "rgba(255,255,255,0.16)" }
}

const CLASSIC_RADIUS = () => 12

/** iOS 27's poster corner: 20dp, 16dp on a card narrower than 140dp (four across on a phone), where 20 would read as a blob */
export function newCoverRadius(width: number): number {
    return width > 0 && width < 140 ? 16 : 20
}

/** The ink on an accent-filled chip: near-black on a light accent (dark mode's step 300), white on a dark one (light mode) */
export function chipInk(accent: string): string {
    const color = rgbOf(accent)
    return color && luminance(color) > 0.4 ? "#141418" : "#ffffff"
}

/** Classic's corner tab: dark, the cover showing through a little, white text that reads on any picture (4.6.0, Nick) */
export const TAB_GROUND = "rgba(12,12,14,0.72)"
/** the tab's ground over a white cover, the brightest it gets */
const TAB_ON_WHITE: RGB = [80, 80, 82]

/** The accent as text on a dark tab: light mode's accent is a dark ink there, so it is lifted towards white until it reads (4.5:1) */
export function tabInk(accent: string): string {
    const color = rgbOf(accent)
    if (!color) return "#ffffff"
    for (let step = 0; step <= 20; step++) {
        const lifted = color.map(v => Math.round(v + (255 - v) * step / 20)) as unknown as RGB
        if (contrastRatio(lifted, TAB_ON_WHITE) >= 4.5) return step ? `rgb(${lifted.join(", ")})` : accent
    }
    return "#ffffff"
}

function rgbOf(color: string): RGB | null {
    const parts = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
    return parts.length === 3 && !parts.some(Number.isNaN) ? parts as unknown as RGB : null
}

/** A card title's line in dp (13dp text on 18, compact 12dp on 16) and the season/date line's (text-xs on 16), with the 4dp gap */
const TITLE_LINE = { normal: 18, compact: 16 }
const META_LINE = 16
const TEXT_GAP = 4

/**
 * Stresstest 15: the room under a card's cover, fixed so a row's cards end level without measuring a card. New keeps two
 * title lines plus the season line as one box (`box`): the date sits right under a one-line title and the spare room
 * falls below it, also when a card has no date. Classic keeps the same box only where asked (reserveTitle).
 */
export function cardTextRoom(look: Pick<CardLook, "titleTwoLines">, compact: boolean, extra: { reserveTitle?: boolean, note?: boolean, seasonTop?: number } = {}): { box?: number } {
    const title = 2 * (compact ? TITLE_LINE.compact : TITLE_LINE.normal)
    if (look.titleTwoLines) {
        const note = extra.note ? TEXT_GAP + META_LINE : 0
        return { box: title + note + TEXT_GAP + (extra.seasonTop ?? 0) + META_LINE }
    }
    return extra.reserveTitle ? { box: title + TEXT_GAP + META_LINE } : {}
}

/**
 * The fill of a chip not chosen (phone-kit.tsx Choices). V3-5: on the tablet's sheets the chips with hits hardly stood out
 * while the ones without (`quiet`) did; there both are films over whatever ground the sheet has, the stronger one for the
 * chips with hits. The phone keeps its fills.
 */
export function choiceFill({ tablet, quiet, onRaised }: { tablet: boolean, quiet?: boolean, onRaised?: boolean }): string {
    if (tablet && !onRaised) return quiet ? "bg-sm-line active:bg-sm-line-strong" : "bg-sm-line-strong active:bg-sm-surface-control"
    return quiet ? "bg-sm-surface-sunken active:bg-sm-surface-control"
        : onRaised ? "bg-sm-surface-control active:bg-sm-line-strong" : "bg-sm-chip active:bg-sm-surface-control"
}

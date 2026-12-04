import { surfaceClass } from "./glass-rules"
import { glassGradient, rgbaText, type GlassSet, type GlassStop, type Rgba } from "./palette"

/*
 * 4.6.0 package 4c: the glass of the small UI blocks (buttons, segments, chips, switch, slider, search field, rows, cards).
 * Level 3 small parts are only tinted with a 1px hairline and a top line; cards and rows are quiet level 2 carriers; the
 * chosen option is the accent capsule with its glow. The primary button stays filled. With glass off every block keeps its
 * classes: PARTS holds each block's base and the classes it drops while glass is on; partClass adds them back while off.
 */
export const PARTS = {
    buttonSecondary: { base: "", off: "bg-sm-surface-control active:bg-sm-line-strong" },
    buttonIcon: { base: "", off: "active:bg-sm-surface-control" },
    segmentTrack: { base: "flex-row gap-1 rounded-surface-sm p-1", off: "bg-sm-surface-sunken" },
    segmentBubble: { base: "rounded-[8px]", off: "border border-sm-segment-line bg-sm-segment shadow-segment" },
    pillBubble: { base: "rounded-full", off: "bg-sm-accent-soft" },
    pillIdle: { base: "", off: "bg-sm-surface-raised active:bg-sm-surface-control" },
    chipChosen: { base: "", off: "bg-sm-accent-soft active:bg-sm-surface-control" },
    chipIdle: { base: "", off: "bg-sm-surface-raised active:bg-sm-surface-control" },
    searchField: { base: "min-h-12 flex-row items-center rounded-full", off: "bg-sm-surface-raised" },
    card: { base: "gap-1 rounded-surface p-4", off: "bg-sm-surface-raised" },
    empty: { base: "items-center gap-1.5 rounded-surface px-4 py-6", off: "bg-sm-surface-raised" },
    row: { base: "w-full flex-row items-center gap-3.5 py-2.5 pl-4 pr-4", off: "bg-sm-surface-raised" },
    actionRow: { base: "min-h-14 w-full flex-row items-center gap-3.5 px-4 py-2.5", off: "bg-sm-surface-raised active:bg-sm-surface-control" },
    switchRow: { base: "min-h-[52px] w-full flex-row items-center justify-between gap-3 px-4 py-2.5", off: "bg-sm-surface-raised active:bg-sm-surface-control" },
    rowPress: { base: "", off: "active:bg-sm-surface-control" },
    sliderTrack: { base: "mx-[10px] h-1 overflow-hidden rounded-full", off: "bg-sm-line-strong" },
    sliderRange: { base: "h-1 rounded-full", off: "bg-sm-accent-strong" },
} as const

export type GlassPart = keyof typeof PARTS

/** A block's classes: its base alone while glass is on, base and its off-only classes while it is off */
export const partClass = (on: boolean, part: GlassPart) => surfaceClass(on, PARTS[part].base, PARTS[part].off)

export type PartStyle = { backgroundColor?: string, experimental_backgroundImage?: string, boxShadow?: string }

const hair = (c: Rgba, w = 1) => `inset 0px 0px 0px ${w}px ${rgbaText(c)}`
const fade = (c: Rgba | GlassStop, f: number): Rgba => [c[0], c[1], c[2], c[3] * f]

/** The glass styles of the small blocks; blurs picks the level B tints, else the level A ones (no blur behind them) */
export function glassParts(g: GlassSet, blurs: boolean) {
    const s = g.small
    const top = `inset 0px 1px 0px 0px ${rgbaText(s.topLine)}`
    const small: PartStyle = { backgroundColor: rgbaText(blurs ? s.tint : s.tintA), boxShadow: `${top}, ${hair(s.hairline)}` }
    const head: PartStyle = { backgroundColor: rgbaText(blurs ? s.head : s.headA), boxShadow: `${top}, ${hair(s.hairline)}` }
    const c = g.carrier
    const carrier: PartStyle = { experimental_backgroundImage: glassGradient(blurs ? c.tint : c.tintA), boxShadow: `${c.shadow}, ${hair(s.hairline)}` }
    const k = g.capsule
    const capsule: PartStyle = { experimental_backgroundImage: glassGradient(k.tint), boxShadow: `${k.glow}, ${hair(fade(k.rim[0], 0.7), 1.5)}` }
    return {
        small, head, carrier, capsule,
        /** a sunken track (segments, switch off, slider): the small tint without the top line */
        track: { backgroundColor: rgbaText(blurs ? s.tint : s.tintA), boxShadow: hair(s.hairline) } satisfies PartStyle,
        /** the slider's filled part: the capsule's tint with only a small glow */
        range: { experimental_backgroundImage: glassGradient(k.tint, 90), boxShadow: `0px 0px 8px 0px ${rgbaText(k.rimGlow)}` } satisfies PartStyle,
        label: rgbaText(g.label), labelMuted: rgbaText(g.labelMuted), capsuleLabel: rgbaText(k.label),
    }
}

export type GlassParts = ReturnType<typeof glassParts>

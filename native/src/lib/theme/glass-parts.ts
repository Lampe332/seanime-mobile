import { surfaceClass } from "./glass-rules"
import { glassGradient, rgbaText, type GlassSet, type Rgba } from "./palette"

/*
 * 4.6.0 package 4c: the glass of the small UI blocks (buttons, segments, chips, switch, slider, search field, rows, cards).
 * Level 3 small parts are only tinted with a 1px hairline and a top line; cards and rows are quiet level 2 carriers; the
 * chosen option is lightened glass (Kritik 6: no accent tint, no coloured rim, no glow); the one accent stays on the primary
 * button, the switch's on track and the slider's range. The primary button stays filled. With glass off every block keeps its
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

/** iOS 27's chosen segment (Kritik 6): dark a white .22 film with a light 1 px rim, light a near-white plate with a soft shadow */
export const CHOSEN_GLASS = {
    dark: { backgroundColor: "rgba(255,255,255,0.22)", boxShadow: "inset 0px 0px 0px 1px rgba(255,255,255,0.28)" },
    light: { backgroundColor: "rgba(255,255,255,0.94)", boxShadow: "0px 2px 6px 0px rgba(0,0,0,0.12), inset 0px 0px 0px 1px rgba(255,255,255,0.8)" },
} as const satisfies Record<"dark" | "light", PartStyle>

/**
 * The glass styles of the small blocks; blurs picks the level B tints, else the level A ones (no blur behind them).
 * accent is the app's one accent (the strong step): the switch's on track and the slider's range, flat and without glow.
 */
export function glassParts(g: GlassSet, blurs: boolean, { light, accent }: { light: boolean, accent: string }) {
    const s = g.small
    const top = `inset 0px 1px 0px 0px ${rgbaText(s.topLine)}`
    const small: PartStyle = { backgroundColor: rgbaText(blurs ? s.tint : s.tintA), boxShadow: `${top}, ${hair(s.hairline)}` }
    const head: PartStyle = { backgroundColor: rgbaText(blurs ? s.head : s.headA), boxShadow: `${top}, ${hair(s.hairline)}` }
    const c = g.carrier
    const carrier: PartStyle = { experimental_backgroundImage: glassGradient(blurs ? c.tint : c.tintA), boxShadow: `${c.shadow}, ${hair(s.hairline)}` }
    const capsule: PartStyle = CHOSEN_GLASS[light ? "light" : "dark"]
    return {
        small, head, carrier, capsule,
        /** a sunken track (segments, switch off, slider): the small tint without the top line */
        track: { backgroundColor: rgbaText(blurs ? s.tint : s.tintA), boxShadow: hair(s.hairline) } satisfies PartStyle,
        /** the slider's filled part and the switch's on track: the one accent */
        range: { backgroundColor: accent } satisfies PartStyle,
        /** r11: a fact chip in scrolling content (New anime head): the small tint with a plain 1 px border instead of two inset
         *  shadows, so a row of them adds no shadow layers to every scrolled frame */
        fact: { backgroundColor: rgbaText(blurs ? s.tint : s.tintA), borderWidth: 1, borderColor: rgbaText(s.hairline) },
        label: rgbaText(g.label), labelMuted: rgbaText(g.labelMuted), capsuleLabel: rgbaText(g.label),
    }
}

export type GlassParts = ReturnType<typeof glassParts>

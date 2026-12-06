import type { PartVariant } from "@/lib/theme/ui-settings"
import React from "react"

/*
 * Part "navigation-bar" (4.6.0 package 7): Classic is the full-width bar along the bottom edge, New the floating pill of
 * iOS 27 (Seanime_Glas_vs_iOS27.md 2.1 point 6, table "Schrumpfen"). Its one switch point is navBarShape(usePart(...)) in
 * the main layout; the bar and the liquid glass take the shape from there.
 */
export type NavBarShape = "bar" | "pill"

export const navBarShape = (variant: PartVariant): NavBarShape => variant === "new" ? "pill" : "bar"

/** The pill in dp: 12 dp from the sides, 8 dp above the safe bottom, 62 dp high, radius 31; shrunk 48 dp high */
export const NAV_PILL = {
    side: 12,
    gap: 8,
    height: 62,
    radius: 31,
    compactHeight: 48,
    /** scroll down this far (dp) before the pill shrinks, up this far before it grows again */
    shrinkAfter: 40,
    growAfter: 16,
} as const

/** The pill's widest frame (dp): in landscape (S22 about 850 dp) it stays a centred capsule, as iOS 27's tab bar */
export const NAV_PILL_MAX_WIDTH = 480

/** The pill's left edge and width (dp) in a window this wide: 12 dp from the sides, at most 480 dp, centred */
export function navPillFrame(windowWidth: number): { left: number, width: number } {
    const width = Math.max(0, Math.min(windowWidth - 2 * NAV_PILL.side, NAV_PILL_MAX_WIDTH))
    return { left: Math.round((windowWidth - width) / 2), width }
}

/** The labels' room: the pill's 4 dp padding on both sides, 1 dp margin around each entry, 2 dp breathing room */
const PILL_PADDING = 4
const ENTRY_MARGIN = 2
const LABEL_SLACK = 2
/** adjustsFontSizeToFit may shrink a label to 88 % (NavEntry's minimumFontScale) */
const LABEL_MIN_SCALE = 0.88
/** From this many entries the pill shows only the active label (plan, decision 1; the editor allows up to 7) */
export const PILL_LABELS_MAX_ENTRIES = 6

/**
 * A label's width (dp) at the pill's 11 px Inter semibold, estimated per glyph: wide CJK and Hangul glyphs a full em,
 * capitals and digits wider than lower case, the -0.22 px tracking included. Errs wide, so a tight label drops to icons.
 */
export function navLabelWidth(text: string, fontSize = 11): number {
    let em = 0
    for (const ch of text) {
        const code = ch.codePointAt(0) ?? 0
        if (code >= 0x1100 && (code <= 0x115f || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3)
            || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xff60))) em += 1
        else if (ch === " ") em += 0.28
        else if (/[A-Z0-9À-ÞА-Я]/.test(ch)) em += 0.68
        else if (/[ilj.,'!|ı]/.test(ch)) em += 0.3
        else if (/[mwMWшщжмю]/.test(ch)) em += 0.86
        else em += 0.58
    }
    return em * fontSize - 0.22 * Math.max(0, [...text].length - 1)
}

/**
 * The overflow rule (plan, decision 1): with 6 or more entries, or when any label does not fit its entry even shrunk to
 * 88 % (a long language, a narrow screen), only the active entry keeps its label and the others show their icon alone.
 * Returns per entry whether its label shows; `active` is the lit entry's index (-1: none lit).
 */
export function navPillLabels(labels: readonly string[], active: number, pillWidth: number): boolean[] {
    const n = labels.length
    if (!n) return []
    const room = (pillWidth - 2 * PILL_PADDING) / n - ENTRY_MARGIN - LABEL_SLACK
    const fits = n < PILL_LABELS_MAX_ENTRIES && labels.every(label => navLabelWidth(label) * LABEL_MIN_SCALE <= room)
    return labels.map((_, i) => fits || i === active)
}

/** The shrunk pill's scale around its bottom centre: 48 / 62, so it stays a capsule (width about 77 %) */
export const NAV_PILL_COMPACT_SCALE = NAV_PILL.compactHeight / NAV_PILL.height

/** The pill for the liquid glass (modules/liquid-glass): side, gap above the host's bottom, height, radius in dp */
export const navPillGlass = (insetBottom: number, windowWidth: number): [number, number, number, number] =>
    [navPillFrame(windowWidth).left, insetBottom + NAV_PILL.gap, NAV_PILL.height, NAV_PILL.radius]

/** The New layout's rail on the tablet (iOS 27 sidebar, Glas_vs_iOS27 2.8): a floating panel 8 dp in from the edges */
export const NAV_RAIL_FLOAT = { inset: 8, radius: 24, capsuleInset: 6 } as const

export type NavShrink = { compact: boolean, anchor: number }

/**
 * One scroll position (dp from the top) into the shrink state: the anchor is the turning point since the last change
 * (the lowest offset while open, the highest while shrunk); at the top the pill is always open
 */
export function navShrinkStep(state: NavShrink, y: number): NavShrink {
    if (y <= 0) return state.compact || state.anchor !== 0 ? { compact: false, anchor: 0 } : state
    if (!state.compact) {
        if (y - state.anchor >= NAV_PILL.shrinkAfter) return { compact: true, anchor: y }
        return y < state.anchor ? { compact: false, anchor: y } : state
    }
    if (state.anchor - y >= NAV_PILL.growAfter) return { compact: false, anchor: y }
    return y > state.anchor ? { compact: true, anchor: y } : state
}

// the pages' scroll views report here (PhoneScreen, Home); only a change of `compact` wakes the bar
let shrink: NavShrink = { compact: false, anchor: 0 }
const listeners = new Set<() => void>()

/** A page's scroll position (its onScroll); cheap enough for every event */
export function navPillScrolled(y: number) {
    const next = navShrinkStep(shrink, y)
    const changed = next.compact !== shrink.compact
    shrink = next
    if (changed) listeners.forEach(fn => fn())
}

/** A new page opens with the pill open */
export function navPillReset() {
    navPillScrolled(0)
}

const subscribe = (fn: () => void) => {
    listeners.add(fn)
    return () => { listeners.delete(fn) }
}

/** #35: a page's room under its content so it ends 24 dp over the pill (big or shrunk), without the safe bottom */
// (the last card row brings 12 dp under its cards itself, media-card-row.tsx `bottom`)
export const homePillRoom = (compact: boolean) => NAV_PILL.gap + (compact ? NAV_PILL.compactHeight : NAV_PILL.height) + 24 - 12

/** Whether the pill is shrunk right now */
export function useNavPillCompact(): boolean {
    return React.useSyncExternalStore(subscribe, () => shrink.compact)
}

// the main layout (the part's one switch point) tells the pages whether the bar is the floating pill
let pillShown = false
const shownListeners = new Set<() => void>()
export function setNavPillShown(shown: boolean) {
    if (shown === pillShown) return
    pillShown = shown
    shownListeners.forEach(fn => fn())
}
const subscribeShown = (fn: () => void) => {
    shownListeners.add(fn)
    return () => { shownListeners.delete(fn) }
}
/** Whether the bar is the floating pill (part "navigation-bar" New, no rail) */
export function useNavPillShown(): boolean {
    return React.useSyncExternalStore(subscribeShown, () => pillShown)
}

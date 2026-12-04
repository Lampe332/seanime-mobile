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

/** The shrunk pill's scale around its bottom centre: 48 / 62, so it stays a capsule (width about 77 %) */
export const NAV_PILL_COMPACT_SCALE = NAV_PILL.compactHeight / NAV_PILL.height

/** The pill for the liquid glass (modules/liquid-glass): side, gap above the host's bottom, height, radius in dp */
export const navPillGlass = (insetBottom: number): [number, number, number, number] =>
    [NAV_PILL.side, insetBottom + NAV_PILL.gap, NAV_PILL.height, NAV_PILL.radius]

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

/** Whether the pill is shrunk right now */
export function useNavPillCompact(): boolean {
    return React.useSyncExternalStore(subscribe, () => shrink.compact)
}

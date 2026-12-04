import type { Rgba } from "./palette"
import type { GlassLevel } from "./ui-settings"

/*
 * 4.6.0 package 4b: the rules of the floating glass surfaces (GlassSurface), kept free of React so they can be tested.
 * Off (the default) every surface keeps its old classes and the sheet its old black 80 % scrim.
 */

/** Whether the shown level draws glass at all */
export const glassOn = (level: GlassLevel) => level !== "off"

/** Level B (expo-blur) only on the phone bar and the sheet scrim; level C counts as B until package 13a */
export const glassBlurs = (level: GlassLevel) => level === "b" || level === "c"

/** The sheet scrim: off the old bg-black/80; over a blur the glass scrim at 40 % (plan: 35 to 45 %); without a blur the token's own */
export function sheetScrim(level: GlassLevel, scrim: Rgba): { className: string, color?: string } {
    if (!glassOn(level)) return { className: "bg-black/80" }
    const a = glassBlurs(level) ? 0.4 : scrim[3]
    return { className: "", color: `rgba(${scrim[0]},${scrim[1]},${scrim[2]},${a})` }
}

/** A surface's classes: off its own classes unchanged, on without its opaque fill and border (offOnly) */
export const surfaceClass = (on: boolean, base: string, offOnly: string) => on ? base : `${base} ${offOnly}`.trim()

/** The one light of a screen, at this part of the window's width along the top; every sheen sits under it */
export const LIGHT_X = 0.7

/** Where a surface's sheen starts (0 to 1 of its width): under the light, kept inside the surface */
export function sheenLeft(x: number, width: number, windowWidth: number, sheenWidth: number) {
    if (width <= 0) return 0.5 - sheenWidth / 2
    const under = (windowWidth * LIGHT_X - x) / width - sheenWidth / 2
    return Math.min(Math.max(under, 0.04), 0.96 - sheenWidth)
}

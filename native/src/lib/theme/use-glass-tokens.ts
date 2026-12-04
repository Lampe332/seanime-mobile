import { useAtomValue } from "jotai"
import { usePalette } from "./appearance"
import type { GlassFlavor, GlassLevelName, GlassSet } from "./palette"
import { effectiveGlassLevel, glassLevelAtom, type GlassLevel } from "./ui-settings"
import { thisDeviceGlassLevel, usePart } from "./use-ui-settings"

export interface GlassTokens<L extends GlassLevelName> {
    /** The glass level that shows (the setting, capped by the device); "off" means no glass */
    level: GlassLevel
    /** Level A: no blur, the denser fallback tints are the ones to draw */
    fallback: boolean
    flavor: GlassFlavor
    tokens: GlassSet[L]
    set: GlassSet
}

/**
 * The glass tokens of one level for the current colour mode, accent and flavor (the "accent" part: Classic glass with the
 * chosen accent, New with mint). override forces flavor or fallback (building-blocks page). Package 4a: only read by the
 * building-blocks sample; surfaces start reading it in package 4b.
 */
export function useGlassTokens<L extends GlassLevelName>(level: L, override?: { flavor?: GlassFlavor, fallback?: boolean }): GlassTokens<L> {
    const palette = usePalette()
    const part = usePart("accent")
    const chosen = useAtomValue(glassLevelAtom)
    const shown = effectiveGlassLevel(chosen, thisDeviceGlassLevel())
    const flavor = override?.flavor ?? part
    const set = palette.glass[flavor]
    return { level: shown, fallback: override?.fallback ?? shown === "a", flavor, tokens: set[level], set }
}

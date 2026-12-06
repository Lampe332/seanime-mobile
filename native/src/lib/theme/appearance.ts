import { atomWithStorage, readStoredJSON } from "@/lib/storage"
import { colorSchemeOf } from "@/lib/start-intro/start-intro"
import appNightMode from "../../../modules/app-night-mode"
import { useAtomValue } from "jotai"
import { useLayoutEffect, useSyncExternalStore } from "react"
import { Appearance, useColorScheme } from "react-native"
import { Uniwind } from "uniwind"
import {
    type AccentId,
    type ColorScheme,
    buildPalette,
    currentPalette,
    DEFAULT_ACCENT,
    isAccentId,
    setCurrentPalette,
    subscribePalette,
} from "./palette"
import { themeColorsOf } from "./tokens"
import { type ColorMode, colorModeAtom } from "./ui-settings"

/**
 * Accent colour (settings → Appearance), a matter of taste: carried by the account's sync. AMOLED black depends on the
 * screen: only on this device (app-backup-keys.ts SYNC_DEVICE_KEYS).
 */
const ACCENT_KEY = "sea-ui-settings-accent"
const AMOLED_KEY = "sea-ui-settings-amoled"
export const accentColorAtom = atomWithStorage<AccentId>(ACCENT_KEY, DEFAULT_ACCENT)
export const amoledAtom = atomWithStorage<boolean>(AMOLED_KEY, false)

const COLOR_MODE_KEY = "sea-ui-settings-color-mode"

const isColorMode = (value: unknown): value is ColorMode => value === "dark" || value === "light" || value === "system"

/** What Android was told last (modules/app-night-mode): it keeps it across restarts, so only a change goes out */
let toldAndroid: ColorMode | null = null

/**
 * Hands the choice to Android (night mode of the activity: system dialogs, keyboard, status bar icons follow it) and
 * returns the scheme to draw. Android also keeps it for the next cold start's system splash (modules/app-night-mode).
 * Dark and light are forced; System lets the device decide. app.json userInterfaceStyle is
 * "automatic" so the system's own scheme reaches the app at all.
 */
function resolveColorMode(mode: unknown, system?: string | null): ColorScheme {
    const chosen = isColorMode(mode) ? mode : "dark"
    try {
        // first, so a System choice reads the device's scheme below and not the app's old forced one
        if (chosen !== toldAndroid) appNightMode?.setNightMode(chosen)
        toldAndroid = chosen
    } catch {
        // no module (not Android) or no context yet: the next call tries again
        toldAndroid = null
    }
    try {
        Appearance.setColorScheme(chosen === "system" ? "unspecified" : chosen)
    } catch {
        // the widget renders without the activity: the stored choice still decides below
    }
    return colorSchemeOf(chosen, Appearance.getColorScheme() ?? system)
}

/**
 * Swaps the palette: the CSS variables go to uniwind (every class that reads them resolves again, config.native.ts
 * updateCSSVariables notifies the styles), the script colours of tokens.ts follow through their getters and every
 * useThemeColors() renders again. Nothing remounts.
 */
export function applyAppearance(accent: unknown, amoled: unknown, scheme: ColorScheme = "dark") {
    const next = buildPalette(isAccentId(accent) ? accent : DEFAULT_ACCENT, amoled === true, scheme)
    const prev = currentPalette()
    if (prev.mode === next.mode && JSON.stringify(prev.css) === JSON.stringify(next.css)) return
    for (const theme of Uniwind.themes) Uniwind.updateCSSVariables(theme, next.css)
    setCurrentPalette(next)
}

/** Before the first frame (app/_layout.tsx at import): the stored choice, so violet never flashes */
export function applyStoredAppearance() {
    applyAppearance(readStoredJSON<unknown>(ACCENT_KEY, DEFAULT_ACCENT), readStoredJSON<unknown>(AMOLED_KEY, false),
        resolveColorMode(readStoredJSON<unknown>(COLOR_MODE_KEY, "dark")))
}

/** The stored choice as a palette, for renders outside the app (the home screen widget runs without the root layout) */
export function storedPalette() {
    const accent = readStoredJSON<unknown>(ACCENT_KEY, DEFAULT_ACCENT)
    const mode = readStoredJSON<unknown>(COLOR_MODE_KEY, "dark")
    const scheme: ColorScheme = colorSchemeOf(mode, Appearance.getColorScheme())
    return buildPalette(isAccentId(accent) ? accent : DEFAULT_ACCENT, readStoredJSON<unknown>(AMOLED_KEY, false) === true, scheme)
}

/** In the root layout: applies a change from the settings, a sync or the system's scheme before the next frame */
export function useAppearanceSync() {
    const accent = useAtomValue(accentColorAtom)
    const amoled = useAtomValue(amoledAtom)
    const mode = useAtomValue(colorModeAtom)
    const system = useColorScheme()
    useLayoutEffect(() => applyAppearance(accent, amoled, resolveColorMode(mode, system)), [accent, amoled, mode, system])
}

/**
 * Every script colour, for props and styles that take a colour instead of a class: `const colors = useThemeColors()`.
 * The component renders again when the palette changes and gets a new object, so nothing that depends on a colour can
 * be kept from an earlier render (theme-subscription.test.ts holds every file to it).
 */
export function useThemeColors() {
    return themeColorsOf(usePalette())
}

/**
 * The whole current palette (for accentGlow, navHighlight … of palette.ts), rendering again when it changes.
 * The palette has to be the store's snapshot itself: React Compiler keeps a plain `currentPalette()` call for the
 * life of the component (no reactive input), so mounted screens stayed on the colour the app started with.
 */
export function usePalette() {
    return useSyncExternalStore(subscribePalette, currentPalette, currentPalette)
}

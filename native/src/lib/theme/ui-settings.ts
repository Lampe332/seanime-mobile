import { atomWithStorage } from "@/lib/storage"
import { atom } from "jotai"

/*
 * 4.6.0 UI plan, package 1: the settings of the new UI (settings → UI, Appearance → Layout), all only on this device
 * (app-backup-keys.ts SYNC_DEVICE_KEYS). Everything starts at Classic / off / dark, so nobody gets a new look unasked.
 * Glass, color mode and motion are stored real settings whose effect comes in package 2; the parts get their New
 * variants one by one in later packages, each behind exactly one switch point that reads usePart(name)
 * (use-ui-settings.ts, the hooks; this file has no React Native in it so its logic is tested on its own).
 */

/** The 14 parts of the kit, each Classic or New */
export const UI_PARTS = [
    "navigation-bar", "headers", "home-header", "home-rows", "cards", "anime-header", "episode-list",
    "lists", "discover", "downloads", "more", "player-controls", "accent", "cover-color",
] as const
export type UiPart = typeof UI_PARTS[number]
export type PartVariant = "classic" | "new"
export type UiParts = Record<UiPart, PartVariant>
export type LayoutPreset = "classic" | "new" | "custom"

export const LAYOUT_KEY = "sea-ui-settings-layout"
export const partKey = (part: UiPart) => `sea-ui-settings-part-${part}`

/** All parts as a preset sets them */
export function partsForPreset(preset: Exclude<LayoutPreset, "custom">): UiParts {
    return Object.fromEntries(UI_PARTS.map(part => [part, preset])) as UiParts
}

/** Parts that have no New look yet: they stay Classic and are greyed out in Settings → UI */
export const PARTS_WITHOUT_NEW: readonly UiPart[] = ["player-controls"]

/** Whether a part can be New with the others as they are: the cover's color only shows in a New Home or anime page header */
export function isPartAvailable(part: UiPart, parts: UiParts): boolean {
    if (PARTS_WITHOUT_NEW.includes(part)) return false
    if (part === "cover-color") return parts["home-header"] === "new" || parts["anime-header"] === "new"
    return true
}

/** The variant a part shows: a part that is not available stays Classic whatever is stored */
export function effectivePart(part: UiPart, parts: UiParts): PartVariant {
    return isPartAvailable(part, parts) ? parts[part] : "classic"
}

const partAtoms = Object.fromEntries(UI_PARTS.map(part => [part, atomWithStorage<PartVariant>(partKey(part), "classic")])) as
    Record<UiPart, ReturnType<typeof atomWithStorage<PartVariant>>>

/** The stored preset; it only says what was chosen, the parts hold what shows */
export const layoutPresetAtom = atomWithStorage<LayoutPreset>(LAYOUT_KEY, "classic")

/** All parts as stored */
export const uiPartsAtom = atom(get => Object.fromEntries(UI_PARTS.map(part => [part, get(partAtoms[part])])) as UiParts)

/** Choosing Classic or New sets every part; choosing Custom keeps the parts */
export const chooseLayoutPresetAtom = atom(null, (_get, set, preset: LayoutPreset) => {
    if (preset !== "custom") {
        const parts = partsForPreset(preset)
        for (const part of UI_PARTS) set(partAtoms[part], parts[part])
    }
    set(layoutPresetAtom, preset)
})

/** R22b: the preset the parts show; Custom only while they differ (a part that cannot show its New look counts as shown) */
export function presetForParts(parts: UiParts): LayoutPreset {
    for (const preset of ["classic", "new"] as const) {
        const target = partsForPreset(preset)
        if (UI_PARTS.every(part => effectivePart(part, parts) === effectivePart(part, target))) return preset
    }
    return "custom"
}

/** PL5 4: the look the parts follow (the preset; for Custom the one most parts show), so "Changed" marks only the others */
export function partsBaseline(preset: LayoutPreset, parts: UiParts): Exclude<LayoutPreset, "custom"> {
    if (preset !== "custom") return preset
    const shownNew = UI_PARTS.filter(part => effectivePart(part, parts) === "new").length
    return shownNew * 2 > UI_PARTS.length ? "new" : "classic"
}

/** Changing one part makes the preset Custom; back to all alike, it is Classic or New again */
export const setUiPartAtom = atom(null, (get, set, part: UiPart, variant: PartVariant) => {
    set(partAtoms[part], variant)
    set(layoutPresetAtom, presetForParts(get(uiPartsAtom)))
})

/** Liquid Glass: A tint on all devices, B blur from Android 12, C refraction from Android 13. Effect comes in package 2. */
export type GlassLevel = "off" | "a" | "b" | "c"
export const glassLevelAtom = atomWithStorage<GlassLevel>("sea-ui-settings-glass", "off")

/** The best glass level this device can show (plan: B from API 31, C from API 33) */
export function deviceGlassLevel(os: string, version: string | number): Exclude<GlassLevel, "off"> {
    const api = os === "android" ? Number(version) : 0
    return api >= 33 ? "c" : api >= 31 ? "b" : "a"
}

const GLASS_ORDER: GlassLevel[] = ["off", "a", "b", "c"]

/** The chosen level, lowered to what the device can do */
export function effectiveGlassLevel(chosen: GlassLevel, device: Exclude<GlassLevel, "off">): GlassLevel {
    return GLASS_ORDER[Math.min(GLASS_ORDER.indexOf(chosen), GLASS_ORDER.indexOf(device))]
}

/** Dark (default), light or as the system; effect comes in package 2 (palette, tokens, fixed colors) */
export type ColorMode = "dark" | "light" | "system"
export const colorModeAtom = atomWithStorage<ColorMode>("sea-ui-settings-color-mode", "dark")

/** The animation setting; Auto is Liquid with glass on, else Standard */
export type MotionSetting = "auto" | "liquid" | "standard" | "reduced"
export type MotionMode = Exclude<MotionSetting, "auto">
export const motionSettingAtom = atomWithStorage<MotionSetting>("sea-ui-settings-motion", "auto")

/** The system's reduce motion always wins, then the setting; Auto follows the glass */
export function resolveMotionMode(setting: MotionSetting, glass: GlassLevel, systemReduced: boolean): MotionMode {
    if (systemReduced) return "reduced"
    if (setting === "auto") return glass === "off" ? "standard" : "liquid"
    return setting
}

/** R19 (Nick): the banner behind the New anime and manga page's head; off leaves the calm page ground, only on this device */
export const ENTRY_BANNER_KEY = "sea-ui-settings-entry-banner"
export const entryBannerAtom = atomWithStorage<boolean>(ENTRY_BANNER_KEY, true)

/** The banner (and on the wide tablet its veil behind the columns) only with the New head and the switch on */
export function entryBannerShown(freshHead: boolean, bannerOn: boolean): boolean {
    return freshHead && bannerOn
}

/** Layout preset as the Style row shows it: Custom is only a state (parts differ), never a choice */
export function styleChoices(preset: LayoutPreset): { choices: Exclude<LayoutPreset, "custom">[], custom: boolean } {
    return { choices: ["classic", "new"], custom: preset === "custom" }
}

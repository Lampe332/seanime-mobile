import { SAME_EVERYWHERE_KEYS, isSyncDeviceKey } from "@/lib/backup/app-backup-keys"
import {
    chooseLayoutPresetAtom, deviceGlassLevel, ENTRY_BANNER_KEY, entryBannerShown, styleChoices, effectiveGlassLevel, effectivePart, isPartAvailable, LAYOUT_KEY, layoutPresetAtom, partKey,
    PARTS_WITHOUT_NEW, partsForPreset, presetForParts, resolveMotionMode, setUiPartAtom, UI_PARTS, uiPartsAtom,
} from "@/lib/theme/ui-settings"
import { createStore } from "jotai"
import { describe, expect, it } from "vitest"

describe("UI settings (4.6.0 package 1)", () => {
    it("knows the 14 parts, each with its own device-only key, and both presets set every one", () => {
        expect(UI_PARTS).toHaveLength(14)
        expect(new Set(UI_PARTS.map(partKey)).size).toBe(14)
        for (const part of UI_PARTS) {
            expect(partKey(part)).toBe(`sea-ui-settings-part-${part}`)
            expect(isSyncDeviceKey(partKey(part))).toBe(true)
            expect(SAME_EVERYWHERE_KEYS).toContain(partKey(part))
        }
        for (const key of [LAYOUT_KEY, "sea-ui-settings-glass", "sea-ui-settings-color-mode", "sea-ui-settings-motion"]) expect(isSyncDeviceKey(key)).toBe(true)
        expect(Object.values(partsForPreset("classic")).every(v => v === "classic")).toBe(true)
        expect(Object.values(partsForPreset("new")).every(v => v === "new")).toBe(true)
    })

    it("starts Classic, a preset sets all parts and one change makes it Custom", () => {
        const store = createStore()
        expect(store.get(layoutPresetAtom)).toBe("classic")
        expect(store.get(uiPartsAtom)).toEqual(partsForPreset("classic"))
        store.set(chooseLayoutPresetAtom, "new")
        expect(store.get(layoutPresetAtom)).toBe("new")
        expect(store.get(uiPartsAtom)).toEqual(partsForPreset("new"))
        store.set(setUiPartAtom, "discover", "classic")
        expect(store.get(layoutPresetAtom)).toBe("custom")
        expect(store.get(uiPartsAtom).discover).toBe("classic")
        expect(store.get(uiPartsAtom).more).toBe("new")
        store.set(chooseLayoutPresetAtom, "custom")
        expect(store.get(uiPartsAtom).more).toBe("new")
        store.set(chooseLayoutPresetAtom, "classic")
        expect(store.get(uiPartsAtom)).toEqual(partsForPreset("classic"))
    })

    it("R22b: a part set back to the preset's value brings Classic or New back", () => {
        const store = createStore()
        store.set(chooseLayoutPresetAtom, "new")
        store.set(setUiPartAtom, "anime-header", "classic")
        expect(store.get(layoutPresetAtom)).toBe("custom")
        store.set(setUiPartAtom, "anime-header", "new")
        expect(store.get(layoutPresetAtom)).toBe("new")
        store.set(chooseLayoutPresetAtom, "classic")
        store.set(setUiPartAtom, "home-header", "new")
        store.set(setUiPartAtom, "cover-color", "new")
        expect(store.get(layoutPresetAtom)).toBe("custom")
        // the cover's color cannot show with both heads Classic: the parts look Classic again
        store.set(setUiPartAtom, "home-header", "classic")
        expect(store.get(layoutPresetAtom)).toBe("classic")
        expect(presetForParts({ ...partsForPreset("classic"), discover: "new" })).toBe("custom")
    })

    it("keeps the player controls Classic and greyed out: they have no New look yet", () => {
        expect(isPartAvailable("player-controls", partsForPreset("new"))).toBe(false)
        expect(effectivePart("player-controls", partsForPreset("new"))).toBe("classic")
    })

    it("greys out the cover's color without a New Home or anime page header", () => {
        const parts = { ...partsForPreset("classic"), "cover-color": "new" as const }
        expect(isPartAvailable("cover-color", parts)).toBe(false)
        expect(effectivePart("cover-color", parts)).toBe("classic")
        expect(effectivePart("cover-color", { ...parts, "home-header": "new" })).toBe("new")
        expect(effectivePart("cover-color", { ...parts, "anime-header": "new" })).toBe("new")
        for (const part of UI_PARTS.filter(p => p !== "cover-color" && !PARTS_WITHOUT_NEW.includes(p))) expect(isPartAvailable(part, partsForPreset("classic"))).toBe(true)
        expect(effectivePart("cover-color", partsForPreset("new"))).toBe("new")
    })

    it("lowers glass to the device and resolves the motion mode", () => {
        expect(deviceGlassLevel("android", 30)).toBe("a")
        expect(deviceGlassLevel("android", 31)).toBe("b")
        expect(deviceGlassLevel("android", 36)).toBe("c")
        expect(effectiveGlassLevel("c", "b")).toBe("b")
        expect(effectiveGlassLevel("off", "c")).toBe("off")
        expect(resolveMotionMode("auto", "off", false)).toBe("standard")
        expect(resolveMotionMode("auto", "a", false)).toBe("liquid")
        expect(resolveMotionMode("liquid", "off", true)).toBe("reduced")
        expect(resolveMotionMode("standard", "c", false)).toBe("standard")
    })
    it("the system's reduce motion comes before every app setting and glass level", () => {
        for (const setting of ["auto", "liquid", "standard", "reduced"] as const)
            for (const glass of ["off", "a", "b", "c"] as const) expect(resolveMotionMode(setting, glass, true)).toBe("reduced")
    })
    it("Auto is Liquid with any glass and Standard without; Reduced in the app is reduced", () => {
        expect(resolveMotionMode("auto", "b", false)).toBe("liquid")
        expect(resolveMotionMode("auto", "c", false)).toBe("liquid")
        expect(resolveMotionMode("reduced", "c", false)).toBe("reduced")
        expect(resolveMotionMode("reduced", "off", false)).toBe("reduced")
    })
})

describe("entry banner switch (R19)", () => {
    it("is stored per device and starts on", () => {
        expect(ENTRY_BANNER_KEY).toBe("sea-ui-settings-entry-banner")
        expect(isSyncDeviceKey(ENTRY_BANNER_KEY)).toBe(true)
    })
    it("shows the banner only with the New head and the switch on", () => {
        expect(entryBannerShown(true, true)).toBe(true)
        expect(entryBannerShown(true, false)).toBe(false)
        expect(entryBannerShown(false, true)).toBe(false)
    })
})

describe("style choices (R19 V23)", () => {
    it("never offers Custom as a choice, only marks it", () => {
        expect(styleChoices("custom")).toEqual({ choices: ["classic", "new"], custom: true })
        expect(styleChoices("new")).toEqual({ choices: ["classic", "new"], custom: false })
    })
})

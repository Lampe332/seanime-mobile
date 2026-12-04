import { describe, expect, it } from "vitest"
import { colorChannels, glassBlurs, glassOn, glowStops, sheenLeft, sheetScrim, surfaceBlurs, surfaceLiquid, LIQUID_SURFACES, surfaceClass } from "./glass-rules"

const SCRIM = [4, 6, 7, 0.65] as const

describe("glass rules (package 4b)", () => {
    it("keeps the old values while glass is off", () => {
        expect(glassOn("off")).toBe(false)
        expect(glassBlurs("off")).toBe(false)
        expect(sheetScrim("off", SCRIM)).toEqual({ className: "bg-black/80" })
        expect(surfaceClass(false, "rounded-surface-sm p-1.5 shadow-menu", "bg-sm-surface-raised"))
            .toBe("rounded-surface-sm p-1.5 shadow-menu bg-sm-surface-raised")
    })

    it("blurs only from level B, C counting as B", () => {
        expect(glassBlurs("a")).toBe(false)
        expect(glassBlurs("b")).toBe(true)
        expect(glassBlurs("c")).toBe(true)
    })

    it("lightens the scrim over a blur and keeps the token without one", () => {
        expect(sheetScrim("b", SCRIM).color).toBe("rgba(4,6,7,0.4)")
        expect(sheetScrim("a", SCRIM).color).toBe("rgba(4,6,7,0.65)")
        expect(surfaceClass(true, "rounded-surface-sm", "bg-sm-surface-raised")).toBe("rounded-surface-sm")
    })

    it("puts the sheen under the one light and inside the surface", () => {
        expect(sheenLeft(0, 400, 400, 0.44)).toBeCloseTo(0.48)
        expect(sheenLeft(300, 100, 400, 0.44)).toBeCloseTo(0.04)
        expect(sheenLeft(0, 100, 400, 0.44)).toBeCloseTo(0.52)
    })
})

describe("package 5: blur surfaces and the screen light", () => {
    it("blurs only the measured surfaces, and only at level B or C", () => {
        for (const s of ["sheetScrim", "toast"] as const) {
            expect(surfaceBlurs("b", s)).toBe(true)
            expect(surfaceBlurs("c", s)).toBe(true)
            expect(surfaceBlurs("a", s)).toBe(false)
            expect(surfaceBlurs("off", s)).toBe(false)
        }
        for (const s of ["bar", "morePanel", "menu", "rail", "headButton", "miniPlayer"] as const) expect(surfaceBlurs("b", s)).toBe(false)
    })
    it("reads hex and rgb colours", () => {
        expect(colorChannels("#e4a15d")).toEqual([228, 161, 93])
        expect(colorChannels("rgb(199, 194, 255)")).toEqual([199, 194, 255])
        expect(colorChannels("nope")).toBeNull()
        expect(colorChannels(null)).toBeNull()
    })
    it("lights from the cover colour, else the accent, and fades into the page", () => {
        const withCover = glowStops("rgb(230, 180, 85)", "#e4a15d", "#070707", false)
        expect(withCover.image).toContain("rgba(228,161,93,0.26)")
        expect(withCover.image).toContain("rgba(7,7,7,0.82) 100%")
        const accentOnly = glowStops("rgb(230, 180, 85)", undefined, "#070707", false)
        expect(accentOnly.image).toContain("rgba(230,180,85,0.26)")
        const light = glowStops("rgb(230, 180, 85)", undefined, "#f3f3f6", true)
        expect(light.coverOpacity).toBeLessThan(withCover.coverOpacity)
        expect(light.image).toContain("rgba(243,243,246,0.88) 100%")
    })
})

describe("package 13a: liquid glass (level C)", () => {
    it("is liquid on the bar only, at level C on Android 13+ with a compiled shader", () => {
        expect(surfaceLiquid("c", "bar", 33, true)).toBe(LIQUID_SURFACES.bar)
        expect(surfaceLiquid("c", "bar", 36, true)).toBe(LIQUID_SURFACES.bar)
        for (const s of ["sheetScrim", "morePanel", "menu", "toast", "rail", "headButton", "miniPlayer"] as const) expect(surfaceLiquid("c", s, 36, true)).toBe(false)
    })
    it("falls back to level A below Android 13, without the shader and at the other levels", () => {
        expect(surfaceLiquid("c", "bar", 32, true)).toBe(false)
        expect(surfaceLiquid("c", "bar", 24, true)).toBe(false)
        expect(surfaceLiquid("c", "bar", 36, false)).toBe(false)
        for (const l of ["off", "a", "b"] as const) expect(surfaceLiquid(l, "bar", 36, true)).toBe(false)
    })
})

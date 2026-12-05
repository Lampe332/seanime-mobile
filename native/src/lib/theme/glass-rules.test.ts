import { describe, expect, it } from "vitest"
import { colorChannels, glassBlurs, glassOn, glowStops, sheenLeft, sheetScrim, surfaceBlurs, surfaceLiquid, LIQUID_LABEL, LIQUID_READABLE, liquidActiveLabel, liquidCapsuleGround, LIQUID_SURFACES, surfaceClass } from "./glass-rules"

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
        expect(surfaceLiquid("c", "morePanel", 36, true)).toBe(LIQUID_SURFACES.morePanel)
        for (const s of ["sheetScrim", "menu", "toast", "rail", "headButton", "miniPlayer"] as const) expect(surfaceLiquid("c", s, 36, true)).toBe(false)
    })
    it("falls back to level A below Android 13, without the shader and at the other levels", () => {
        expect(surfaceLiquid("c", "bar", 32, true)).toBe(false)
        expect(surfaceLiquid("c", "bar", 24, true)).toBe(false)
        expect(surfaceLiquid("c", "bar", 36, false)).toBe(false)
        for (const l of ["off", "a", "b"] as const) expect(surfaceLiquid(l, "bar", 36, true)).toBe(false)
    })
})

describe("package 13b: the liquid bar stays readable", () => {
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    const enc = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    const lum = (hex: string) => {
        const [r, g, b] = colorChannels(hex)!.map(v => lin(v / 255))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    // the label's contrast to a grey glass at the given luminance, under the glyph's shadow of the given opacity
    const labelOn = (glassLum: number, label: string, shadow = 0, shadowTo = 0) =>
        ratio(lum(label), lin(enc(glassLum) * (1 - shadow) + shadowTo * shadow))

    it("keeps 4.5:1 for the labels at the brightest dark glass and the darkest light glass, without their shadow", () => {
        expect(labelOn(LIQUID_READABLE.dark, LIQUID_LABEL.dark.color)).toBeGreaterThanOrEqual(4.5)
        expect(labelOn(LIQUID_READABLE.light, LIQUID_LABEL.light.color)).toBeGreaterThanOrEqual(4.5)
        // the glyph's shadow only adds to it, and below the bound it only gets better
        expect(labelOn(LIQUID_READABLE.dark, LIQUID_LABEL.dark.color, 0.3, 0)).toBeGreaterThan(labelOn(LIQUID_READABLE.dark, LIQUID_LABEL.dark.color))
        expect(labelOn(LIQUID_READABLE.light, LIQUID_LABEL.light.color, 0.3, 1)).toBeGreaterThan(labelOn(LIQUID_READABLE.light, LIQUID_LABEL.light.color))
        expect(labelOn(LIQUID_READABLE.dark / 2, LIQUID_LABEL.dark.color)).toBeGreaterThan(labelOn(LIQUID_READABLE.dark, LIQUID_LABEL.dark.color))
    })
    it("lets the glass body be grey, not black (iOS 27: a clear glass with the page showing)", () => {
        // sRGB grey of at least ~35 % on dark glass (the bound sits a step lower for the active capsule), light glass clear and bright (Kritik 2: at least ~80 %, no grey)
        expect(enc(LIQUID_READABLE.dark)).toBeGreaterThan(0.35)
        expect(enc(LIQUID_READABLE.light)).toBeGreaterThan(0.8)
    })
})

describe("iOS 27 target: the neutral active capsule keeps its accent label readable", () => {
    const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    const lum = (hex: string) => {
        const [r, g, b] = colorChannels(hex)!.map(v => lin(v / 255))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    // classic gold, the default purple, new-layout mint, a dark blue and white/black as the extremes
    const accents = ["#E6B455", "#c4b5fd", "#8FF7C1", "#1d4ed8", "#ffffff", "#000000", "#6d28d9"]

    it("keeps 4.5:1 for the active label on the capsule over the brightest dark and the darkest light glass", () => {
        for (const accent of accents) {
            expect(ratio(lum(liquidActiveLabel(accent, false)), liquidCapsuleGround(false))).toBeGreaterThanOrEqual(4.5)
            expect(ratio(lum(liquidActiveLabel(accent, true)), liquidCapsuleGround(true))).toBeGreaterThanOrEqual(4.5)
        }
    })
    it("keeps an accent that already reads as it is and only shifts the others as far as needed", () => {
        expect(liquidActiveLabel("#ffffff", false)).toBe("#ffffff")
        expect(liquidActiveLabel("#000000", true)).toBe("#000000")
        expect(liquidActiveLabel("#E6B455", false)).not.toBe("#ffffff")
        expect(liquidActiveLabel("#1d4ed8", true)).not.toBe("#000000")
    })
})

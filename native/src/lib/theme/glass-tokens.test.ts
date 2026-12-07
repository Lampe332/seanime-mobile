import { describe, expect, it } from "vitest"
import { buildPalette, type ColorScheme, contrastRatio, type GlassFlavor, type GlassStop, type RGB, type Rgba } from "./palette"

/* 4.6.0 package 4a: the Liquid Glass tokens of palette.ts (buildGlass) */
const MODES: ColorScheme[] = ["dark", "light"]
const FLAVORS: GlassFlavor[] = ["classic", "new"]
const ACCENTS = ["violet", "mint", "orange", "custom:#e6b455", "custom:#ffffff", "custom:#000000"] as const

const over = (top: Rgba | GlassStop, under: RGB): RGB =>
    [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])) as unknown as RGB
const opaque = (c: Rgba): RGB => [c[0], c[1], c[2]]

describe("glass tokens", () => {
    it("every mode, flavor and accent has all three levels, the capsule and their level A fallbacks", () => {
        for (const accent of ACCENTS) for (const mode of MODES) for (const flavor of FLAVORS) {
            const g = buildPalette(accent, false, mode).glass[flavor]
            for (const stops of [g.float.tint, g.float.tintA, g.float.rim, g.carrier.tint, g.carrier.tintA, g.carrier.rim, g.capsule.tint, g.capsule.tintA, g.capsule.rim])
                expect(stops.length).toBeGreaterThanOrEqual(2)
            expect(g.float.sheen.rainbow.length).toBe(5)
            expect(g.float.bevel).toContain("inset")
            expect(g.float.shadow).not.toContain("inset")
            expect(g.capsule.glow).toContain("inset")
            for (const c of [g.small.tint, g.small.tintA, g.small.head, g.small.headA, g.small.hairline, g.ground, g.scrim]) expect(c).toHaveLength(4)
        }
    })

    it("level A tints follow the plan: floating .97 to .98 (Kritik 1: no text reads through), carriers .46 to .55, small parts .55", () => {
        for (const mode of MODES) for (const flavor of FLAVORS) {
            const g = buildPalette("violet", false, mode).glass[flavor]
            for (const s of g.float.tintA) expect(s[3]).toBeGreaterThanOrEqual(0.97)
            for (const s of g.float.tintA) expect(s[3]).toBeLessThanOrEqual(0.98)
            for (const s of g.carrier.tintA) expect([0.46, 0.55]).toContain(s[3])
            expect(g.small.tintA[3]).toBe(0.55)
        }
    })

    it("the dark glass is the template's own (lg.css)", () => {
        const dark = buildPalette("custom:#e6b455", false).glass
        expect(dark.new.float.tint).toEqual([[40, 48, 54, 0.78, 0], [29, 36, 41, 0.85, 0.42], [22, 28, 32, 0.9, 1]])
        expect(dark.new.float.tintA).toEqual([[34, 34, 37, 0.97, 0], [22, 22, 24, 0.98, 1]])
        expect(dark.new.carrier.tintA).toEqual([[40, 48, 54, 0.46, 0], [24, 30, 34, 0.55, 1]])
        expect(dark.new.small.tintA).toEqual([46, 56, 62, 0.55])
        expect(dark.new.capsule.tint[0]).toEqual([26, 80, 54, 0.96, 0])
        expect(dark.new.capsule.label).toEqual([207, 255, 230, 1])
        expect(dark.classic.capsule.tint[0]).toEqual([90, 64, 16, 0.96, 0])
        expect(dark.classic.capsule.label).toEqual([255, 235, 192, 1])
        // iOS 27 (Kritik 7): a 1 px white rim .25 at the top to .15 at the bottom
        expect(dark.new.float.rim).toEqual([[255, 255, 255, 0.25, 0], [255, 255, 255, 0.15, 1]])
        expect(dark.new.labelMuted).toEqual([186, 196, 202, 1])
        expect(dark.new.labelHead).toEqual([208, 216, 221, 1])
    })

    it("every label holds 4.5:1 on every level A tint over the lightest and the darkest ground", () => {
        for (const accent of ACCENTS) for (const mode of MODES) for (const flavor of FLAVORS) {
            const g = buildPalette(accent, false, mode).glass[flavor]
            for (const extreme of [[255, 255, 255], [0, 0, 0]] as RGB[]) {
                const ground = over(g.ground, extreme)
                const levels: [string, (Rgba | GlassStop)[]][] = [
                    ["float", g.float.tintA], ["carrier", g.carrier.tintA], ["small", [g.small.tintA]], ["head", [g.small.headA]],
                ]
                for (const [name, tints] of levels) for (const tint of tints) for (const label of [g.label, g.labelMuted, g.labelHead]) {
                    const ratio = contrastRatio(opaque(label), over(tint, ground))
                    expect([accent, mode, flavor, name, extreme.join(), ratio >= 4.5]).toEqual([accent, mode, flavor, name, extreme.join(), true])
                }
                // stress 10/17: the light blur film is thinner, the bar's label still holds 4.5:1 over a black page
                if (mode === "light") for (const tint of g.float.tint) {
                    const ratio = contrastRatio(opaque(g.label), over(tint, extreme))
                    expect([accent, flavor, "float blur", extreme.join(), ratio >= 4.5]).toEqual([accent, flavor, "float blur", extreme.join(), true])
                }
                for (const tint of g.capsule.tintA) {
                    const ratio = contrastRatio(opaque(g.capsule.label), over(tint, ground))
                    expect([accent, mode, flavor, "capsule", extreme.join(), ratio >= 4.5]).toEqual([accent, mode, flavor, "capsule", extreme.join(), true])
                }
            }
        }
    })

    it("stress 10/17: the light glass is clear with a bright rim and no dark halo, its levels read apart", () => {
        for (const flavor of FLAVORS) {
            const f = buildPalette("custom:#e6b455", false, "light").glass[flavor].float
            // a fine bright 1 px rim, a faint lift instead of a dark halo
            for (const s of f.rim) expect([s[0], s[1], s[2]]).toEqual([255, 255, 255])
            expect(f.rim[0][3]).toBeGreaterThanOrEqual(0.85)
            expect(f.shadow).toBe("0px 4px 14px 0px rgba(0,0,0,0.06)")
            // blur: a thin film so the page shows soft through it
            for (const s of f.tint) expect(s[3]).toBeLessThanOrEqual(0.62)
            // tinted: .97 and a visible grey step under the white Off pill (luminance clearly below white)
            for (const s of f.tintA) expect(s[3]).toBe(0.97)
            const tinted = over(f.tintA[0], [243, 243, 246])
            expect(contrastRatio([255, 255, 255], tinted)).toBeGreaterThan(1.15)
        }
    })
})

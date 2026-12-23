import { describe, expect, it } from "vitest"
import { ACCENT_IDS, buildPalette, contrastRatio, NEUTRALS, type RGB } from "@/lib/theme/palette"
import { cardLook, cardTextRoom, chipInk, choiceFill, TAB_GROUND, tabInk } from "./card-look"

describe("cardLook (part cards)", () => {
    it("keeps Classic's corner tabs and bare cards", () => {
        const look = cardLook("classic")
        expect(look.fresh).toBe(false)
        expect(look.tile).toBe(false)
        expect(look.chips).toBe(false)
    })
    it("switches tile and chips together for New", () => {
        const look = cardLook("new")
        expect(look).toMatchObject({ fresh: true, tile: false, titleGap: 12, titleTwoLines: true, chips: true })
        expect(look.coverRadius(170)).toBe(20)
        expect(look.coverRadius(117)).toBe(16)
    })
    it("insets the chips inside the 12dp cover corner and keeps them dark and readable", () => {
        const look = cardLook("new")
        expect(look.chipInset).toBeGreaterThan(0)
        expect(look.chipInset).toBeLessThanOrEqual(8)
        const alpha = Number(look.chipGround.match(/,\s*([\d.]+)\)$/)?.[1])
        expect(alpha).toBeGreaterThanOrEqual(0.55)
        expect(look.chipRim).toMatch(/^rgba\(255,255,255,0\.(1\d|20)\)$/)
    })
    it("inks the accent chip dark on a light accent and white on a dark one", () => {
        expect(chipInk("rgb(199, 194, 255)")).toBe("#141418")
        expect(chipInk("rgb(110, 72, 12)")).toBe("#ffffff")
        expect(chipInk("")).toBe("#ffffff")
    })
})

describe("the marks on a white cover", () => {
    const parts = (color: string) => (color.match(/[\d.]+/g) ?? []).map(Number)
    // the ground over white, the worst cover there is
    const onWhite = (ground: string): RGB => { const [r, g, b, a] = parts(ground) as [number, number, number, number]; return [r, g, b].map(v => v * a + 255 * (1 - a)) as unknown as RGB }
    const over = (alpha: number, ground: RGB) => ground.map(v => 255 * alpha + v * (1 - alpha)) as unknown as RGB

    it("keeps the quiet part of a count readable in both looks", () => {
        for (const ground of [TAB_GROUND, cardLook("new").chipGround]) expect(contrastRatio(over(0.72, onWhite(ground)), onWhite(ground))).toBeGreaterThanOrEqual(4.5)
    })
    it("lifts every accent of both modes to a readable ink on the dark tab, and leaves a readable one alone", () => {
        for (const id of ACCENT_IDS)
            for (const mode of ["dark", "light"] as const)
                expect(contrastRatio(parts(tabInk(buildPalette(id, false, mode).js.smAccent)) as unknown as RGB, onWhite(TAB_GROUND))).toBeGreaterThanOrEqual(4.5)
        expect(tabInk("rgb(199, 194, 255)")).toBe("rgb(199, 194, 255)")
        expect(tabInk("")).toBe("#ffffff")
    })
})

describe("cardTextRoom (Stresstest 15)", () => {
    it("New: one fixed box of two title lines and the date line, so the date sits under a one-line title", () => {
        expect(cardTextRoom(cardLook("new"), false)).toEqual({ box: 36 + 4 + 16 })
        expect(cardTextRoom(cardLook("new"), true)).toEqual({ box: 32 + 4 + 16 })
        expect(cardTextRoom(cardLook("new"), false, { note: true, seasonTop: 6 })).toEqual({ box: 36 + 20 + 4 + 6 + 16 })
    })

    it("Classic: the same box only where asked, the date right under a one-line title (VT4)", () => {
        expect(cardTextRoom(cardLook("classic"), false)).toEqual({})
        expect(cardTextRoom(cardLook("classic"), true, { reserveTitle: true })).toEqual({ box: 32 + 4 + 16 })
    })
})

describe("choiceFill (V3-5)", () => {
    it("on the tablet the chips with hits stand out clearly, the ones without stay behind them, dark and light", () => {
        expect(choiceFill({ tablet: true }).split(" ")[0]).toBe("bg-sm-line-strong")
        expect(choiceFill({ tablet: true, quiet: true }).split(" ")[0]).toBe("bg-sm-line")
        const grounds: Record<"dark" | "light", RGB[]> = { dark: [[20, 20, 22], [17, 17, 19]], light: [[255, 255, 255]] }
        for (const mode of ["dark", "light"] as const) {
            for (const ground of grounds[mode]) {
                const on = ([film, alpha]: readonly [RGB, number]) => contrastRatio(film.map((c, i) => c * alpha + ground[i] * (1 - alpha)) as unknown as RGB, ground)
                expect(on(NEUTRALS[mode].smLineStrong)).toBeGreaterThan(1.35)
                expect(on(NEUTRALS[mode].smLineStrong)).toBeGreaterThan(on(NEUTRALS[mode].smLine) + 0.15)
            }
        }
    })
    it("the phone and the settings' raised blocks keep their fills", () => {
        expect(choiceFill({ tablet: false })).toBe("bg-sm-chip active:bg-sm-surface-control")
        expect(choiceFill({ tablet: false, quiet: true })).toBe("bg-sm-surface-sunken active:bg-sm-surface-control")
        for (const tablet of [true, false]) expect(choiceFill({ tablet, onRaised: true })).toBe("bg-sm-surface-control active:bg-sm-line-strong")
    })
})

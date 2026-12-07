import { describe, expect, it } from "vitest"
import { cardLook, cardTextRoom, chipInk } from "./card-look"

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

describe("cardTextRoom (Stresstest 15)", () => {
    it("New: one fixed box of two title lines and the date line, so the date sits under a one-line title", () => {
        expect(cardTextRoom(cardLook("new"), false)).toEqual({ box: 36 + 4 + 16 })
        expect(cardTextRoom(cardLook("new"), true)).toEqual({ box: 32 + 4 + 16 })
        expect(cardTextRoom(cardLook("new"), false, { note: true, seasonTop: 6 })).toEqual({ box: 36 + 20 + 4 + 6 + 16 })
    })

    it("Classic stays as it was: a title box only where asked", () => {
        expect(cardTextRoom(cardLook("classic"), false)).toEqual({})
        expect(cardTextRoom(cardLook("classic"), true, { reserveTitle: true })).toEqual({ title: 32 })
    })
})

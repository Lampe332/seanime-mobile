import { describe, expect, it } from "vitest"
import { AMBIENT_LIGHT_DEFAULT, AMBIENT_LIGHTS, ambientLightOf, pictureRect } from "./player-ambient"

describe("ambient light", () => {
    it("is off unless the user picked a look", () => {
        expect(AMBIENT_LIGHT_DEFAULT).toBe("off")
        expect([undefined, null, "", "on", 1].map(ambientLightOf)).toEqual(Array(5).fill("off"))
    })

    it("keeps every stored choice", () => {
        expect(AMBIENT_LIGHTS.map(ambientLightOf)).toEqual(["off", "soft", "vivid"])
    })
})

describe("picture on the surface", () => {
    const phone = { width: 3088, height: 1440 }
    const tablet = { width: 2560, height: 1600 }
    const wide = { width: 1920, height: 1080 }

    it("16:9 on a phone has bars left and right", () => {
        expect(pictureRect(phone, wide, 0)).toEqual([264, 0, 2824, 1440])
        expect(pictureRect(phone, { width: 1280, height: 720 }, 0)).toEqual([264, 0, 2824, 1440])
    })

    it("4:3 on a phone has wide bars left and right", () => {
        expect(pictureRect(phone, { width: 1440, height: 1080 }, 0)).toEqual([584, 0, 2504, 1440])
    })

    it("21:9 on a phone has bars above and below", () => {
        expect(pictureRect(phone, { width: 2560, height: 1080 }, 0)).toEqual([0, 69, 3088, 1371])
    })

    it("16:9 on a tablet has bars above and below", () => {
        expect(pictureRect(tablet, wide, 0)).toEqual([0, 80, 2560, 1520])
    })

    it("moves up with the alignment", () => {
        expect(pictureRect(tablet, wide, -1)).toEqual([0, 0, 2560, 1440])
        expect(pictureRect(tablet, wide, -0.5)).toEqual([0, 40, 2560, 1480])
        expect(pictureRect(phone, wide, -1)).toEqual([264, 0, 2824, 1440])
    })

    it("leaves no bar on a surface of the picture's shape", () => {
        expect(pictureRect({ width: 2560, height: 1440 }, wide, 0)).toEqual([0, 0, 2560, 1440])
    })
})

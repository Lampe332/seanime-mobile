import { describe, expect, it } from "vitest"
import { glassBlurs, glassOn, sheenLeft, sheetScrim, surfaceClass } from "./glass-rules"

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

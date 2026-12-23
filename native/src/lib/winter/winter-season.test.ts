import { describe, expect, it } from "vitest"
import { isFirstSnow, nextWinterDay, shouldSnow, type SnowGate, snowDepth, snowfallMs, winterSeason, winterTurn } from "./winter-season"

const gate: SnowGate = {
    season: "2026", day: 4, enabled: true, motion: "liquid", seen: null, inFront: true, miniPlayer: false, tour: false, introOver: true,
}

describe("the winter in the app", () => {
    it("runs from December 21 to January 6 and keeps its name over New Year", () => {
        expect(winterSeason("2026-12-20")).toBeNull()
        expect(winterSeason("2026-12-21")).toEqual({ id: "2026", day: 1 })
        expect(winterSeason("2026-12-24")).toEqual({ id: "2026", day: 4 })
        expect(winterSeason("2026-12-31")).toEqual({ id: "2026", day: 11 })
        expect(winterSeason("2027-01-01")).toEqual({ id: "2026", day: 12 })
        expect(winterSeason("2027-01-06")).toEqual({ id: "2026", day: 17 })
        expect(winterSeason("2027-01-07")).toBeNull()
        expect(winterSeason("2026-07-01")).toBeNull()
    })

    it("lets the snow cover grow until January 3 and melt until January 6", () => {
        const depth = Array.from({ length: 17 }, (_, i) => snowDepth(i + 1))
        for (let i = 1; i < 14; i++) expect(depth[i]).toBeGreaterThan(depth[i - 1])
        for (let i = 14; i < 17; i++) expect(depth[i]).toBeLessThan(depth[i - 1])
        expect(depth[0]).toBe(8)
        expect(depth[3]).toBe(9.5)
        expect(depth.slice(13)).toEqual([14.5, 10, 6, 3])
    })
})

describe("when it snows", () => {
    it("snows once a day", () => {
        expect(shouldSnow(gate)).toBe(true)
        expect(shouldSnow({ ...gate, seen: { season: "2026", day: 4 } })).toBe(false)
        expect(shouldSnow({ ...gate, seen: { season: "2026", day: 3 } })).toBe(true)
        expect(shouldSnow({ ...gate, seen: { season: "2025", day: 4 } })).toBe(true)
    })

    it("stays away while it is off, on another page, or while something else has the screen", () => {
        expect(shouldSnow({ ...gate, enabled: false })).toBe(false)
        expect(shouldSnow({ ...gate, inFront: false })).toBe(false)
        expect(shouldSnow({ ...gate, miniPlayer: true })).toBe(false)
        expect(shouldSnow({ ...gate, tour: true })).toBe(false)
        expect(shouldSnow({ ...gate, introOver: false })).toBe(false)
    })

    it("does not fall with reduced motion, but the day still has its turn (the greeting)", () => {
        expect(shouldSnow({ ...gate, motion: "reduced" })).toBe(false)
        expect(winterTurn({ ...gate, motion: "reduced" })).toBe(true)
        expect(winterTurn({ ...gate, motion: "reduced", enabled: false })).toBe(false)
    })

    it("greets once per winter and snows longer that time", () => {
        expect(isFirstSnow("2026", null)).toBe(true)
        expect(isFirstSnow("2026", { season: "2025", day: 17 })).toBe(true)
        expect(isFirstSnow("2026", { season: "2026", day: 1 })).toBe(false)
        expect(snowfallMs(true)).toBeGreaterThan(snowfallMs(false))
    })
})

describe("the day jump of test builds", () => {
    it("goes one day on, and to the next December 21 outside the winter", () => {
        expect(nextWinterDay("2026-12-23")).toBe("2026-12-24")
        expect(nextWinterDay("2026-12-31")).toBe("2027-01-01")
        expect(nextWinterDay("2027-01-06")).toBe("2027-12-21")
        expect(nextWinterDay("2026-08-02")).toBe("2026-12-21")
        expect(nextWinterDay("2026-12-20")).toBe("2026-12-21")
    })
})

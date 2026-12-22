import { describe, expect, it } from "vitest"
import { nextSeason, previousSeason, seasonOfDate } from "./season"

describe("AniList's seasons", () => {
    it("winter is December to February, and December counts to the next year", () => {
        const names = Array.from({ length: 12 }, (_, i) => seasonOfDate(2026, i + 1)).map(s => `${s.season} ${s.year}`)
        expect(names).toEqual(["WINTER 2026", "WINTER 2026", "SPRING 2026", "SPRING 2026", "SPRING 2026", "SUMMER 2026", "SUMMER 2026",
            "SUMMER 2026", "FALL 2026", "FALL 2026", "FALL 2026", "WINTER 2027"])
    })
    it("steps over the year's end", () => {
        expect(previousSeason({ season: "WINTER", year: 2027 })).toEqual({ season: "FALL", year: 2026 })
        expect(nextSeason({ season: "FALL", year: 2026 })).toEqual({ season: "WINTER", year: 2027 })
        expect(nextSeason({ season: "WINTER", year: 2027 })).toEqual({ season: "SPRING", year: 2027 })
    })
})

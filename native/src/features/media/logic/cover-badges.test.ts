import { describe, expect, it } from "vitest"
import { coverScore, coverSeason, parseDubList } from "./cover-badges"

describe("coverScore", () => {
    it("turns AniList's 0-100 into 0-10 with one decimal", () => {
        expect(coverScore(87, false)).toBe("8.7")
        expect(coverScore(87, true)).toBe("8,7")
        expect(coverScore(90, true)).toBe("9,0")
    })
    it("shows nothing without a score", () => {
        expect(coverScore(0, false)).toBeNull()
        expect(coverScore(undefined, false)).toBeNull()
    })
})

describe("coverSeason", () => {
    it("reads the season a title names", () => {
        expect(coverSeason(["That Time I Got Reincarnated as a Slime Season 4"])).toBe(4)
        expect(coverSeason(["Tensei Shitara Slime Datta Ken 3rd Season"])).toBe(3)
        expect(coverSeason(["Mushoku Tensei II"])).toBe(2)
        expect(coverSeason(["A Wild Last Boss Appeared! Season 2"])).toBe(2)
    })
    it("marks no first season and no part", () => {
        expect(coverSeason(["One Piece"])).toBeNull()
        expect(coverSeason(["Some Show Season 1"])).toBeNull()
        expect(coverSeason(["Attack on Titan Final Season Part II"])).toBeNull()
    })
    it("takes the first title that names one", () => {
        expect(coverSeason([null, "Kusuriya no Hitorigoto 3rd Season", "The Apothecary Diaries Season 3"])).toBe(3)
    })
})

describe("parseDubList", () => {
    it("keeps the dubbed MAL ids", () => {
        expect(parseDubList({ dubbed: [1, 5, "x", -2, 7.5], incomplete: [8] })).toEqual([1, 5])
        expect(parseDubList({})).toBeNull()
        expect(parseDubList(null)).toBeNull()
    })
})

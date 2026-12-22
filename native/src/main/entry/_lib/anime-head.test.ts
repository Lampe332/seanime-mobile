import { describe, expect, it } from "vitest"
import { FLOATING_HEAD_ROW } from "@/components/shared/page-head"
import { animeHeadSlots, continuesWatching, hexToRgb, scoreRankParts } from "./anime-head"

describe("animeHeadSlots (part anime-header)", () => {
    it("keeps the Classic head unchanged", () => {
        expect(animeHeadSlots("classic")).toEqual({ fresh: false, floating: false, topRoom: 0 })
    })
    it("New shows its own head with the floating buttons and room for their row", () => {
        expect(animeHeadSlots("new")).toEqual({ fresh: true, floating: true, topRoom: FLOATING_HEAD_ROW })
    })
})

describe("scoreRankParts", () => {
    it("puts score, rated and popular into one line, rated before popular", () => {
        expect(scoreRankParts(84, [{ type: "POPULAR", rank: 45 }, { type: "RATED", rank: 12 }]))
            .toEqual([{ kind: "score", value: "8.4" }, { kind: "RATED", value: "#12" }, { kind: "POPULAR", value: "#45" }])
    })
    it("shows the score as 0-10, never as a percent", () => {
        expect(scoreRankParts(79, [])).toEqual([{ kind: "score", value: "7.9" }])
        expect(scoreRankParts(79, [], true)).toEqual([{ kind: "score", value: "7,9" }])
    })
    it("leaves out what is missing", () => {
        expect(scoreRankParts(null, [])).toEqual([])
        expect(scoreRankParts(0, [{ type: "POPULAR", rank: 3 }])).toEqual([{ kind: "POPULAR", value: "#3" }])
    })
})

describe("hexToRgb", () => {
    it("reads AniList's cover colour", () => {
        expect(hexToRgb("#e4a15d")).toBe("228,161,93")
        expect(hexToRgb(null)).toBeNull()
        expect(hexToRgb("red")).toBeNull()
    })
})

describe("continuesWatching", () => {
    it("continues with an episode after the watched ones", () => {
        expect(continuesWatching(4, 5)).toBe(true)
    })
    it("plays the first episode, and the last one of a finished anime again", () => {
        expect(continuesWatching(0, 1)).toBe(false)
        expect(continuesWatching(12, 12)).toBe(false)
    })
})

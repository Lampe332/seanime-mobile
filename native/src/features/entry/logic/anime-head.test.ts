import { describe, expect, it } from "vitest"
import { FLOATING_HEAD_ROW } from "@/components/shared/page-head"
import { animeHeadSlots, continuesWatching, headProgressTotal, hexToRgb, scoreRankParts, primaryAction } from "./anime-head"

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

describe("primaryAction (CA6, CA17, VT2): the big button says and does one thing", () => {
    const base = { fileProgress: null, progress: 0, total: 12, airingEpisode: null, canStream: true }
    it("plays the next unseen file of the library", () => {
        expect(primaryAction({ ...base, progress: 3, fileProgress: 4 })).toEqual({ kind: "library", continues: true })
        expect(primaryAction({ ...base, fileProgress: 1 })).toEqual({ kind: "library", continues: false })
    })
    it("CA17: never offers a seen file while newer episodes are out", () => {
        expect(primaryAction({ ...base, progress: 8, fileProgress: 8 })).toEqual({ kind: "stream", number: 9 })
        expect(primaryAction({ ...base, progress: 8, fileProgress: 5, canStream: false })).toEqual({ kind: "episodes" })
    })
    it("lets a finished anime play again from the library", () => {
        expect(primaryAction({ ...base, progress: 12, fileProgress: 1 })).toEqual({ kind: "library", continues: false })
    })
    it("VT2: an episode that is not out yet is announced, not offered", () => {
        expect(primaryAction({ ...base, progress: 8, airingEpisode: 9 })).toEqual({ kind: "wait", number: 9 })
        expect(primaryAction({ ...base, progress: 7, airingEpisode: 9 })).toEqual({ kind: "stream", number: 8 })
    })
    it("leads to the episodes when nothing was watched or nothing can stream", () => {
        expect(primaryAction(base)).toEqual({ kind: "episodes" })
        expect(primaryAction({ ...base, progress: 12 })).toEqual({ kind: "episodes" })
        expect(primaryAction({ ...base, progress: 3, canStream: false })).toEqual({ kind: "episodes" })
    })
})

describe("headProgressTotal", () => {
    it("counts a running anime without a known length against the episodes out so far, like the cards", () => {
        expect(headProgressTotal(null, 9, 6)).toBe(8)
        expect(headProgressTotal(undefined, 9, 9)).toBe(9)
    })
    it("keeps the anime's own length, and names no total when nothing is known", () => {
        expect(headProgressTotal(12, 9, 6)).toBe(12)
        expect(headProgressTotal(null, null, 6)).toBeNull()
        expect(headProgressTotal(0, 1, 0)).toBeNull()
    })
})

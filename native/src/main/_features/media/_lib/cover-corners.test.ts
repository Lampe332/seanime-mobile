import { describe, expect, it } from "vitest"
import { type CoverMark, type CoverMarks, coverCorners, metadataSeason } from "./cover-badges"
import { cardProgressLabel } from "./media-card"

const MARKS: CoverMark[] = ["library", "score", "season", "badge", "episode", "progress", "status", "audio", "userScore"]

/** every combination of the marks a card can have */
function allCombos(): CoverMarks[] {
    const combos: CoverMarks[] = []
    for (let bits = 0; bits < 1 << MARKS.length; bits++) {
        combos.push(Object.fromEntries(MARKS.map((mark, i) => [mark, !!(bits & (1 << i))])))
    }
    return combos
}

/** what a tab of a corner shows: the score's tab carries the library mark, the lower left one the badge before its tag */
const ONE_TAB: Record<string, CoverMark[][]> = {
    topLeft: [["score"], ["library"], ["library", "score"]],
    topRight: [["season"]],
    bottomLeft: [["episode"], ["progress"], ["status"], ["badge"], ["badge", "episode"], ["badge", "progress"], ["badge", "status"]],
    bottomRight: [["audio"]],
}

describe("coverCorners", () => {
    it("puts at most one tab in each corner for all 512 combinations", () => {
        const combos = allCombos()
        expect(combos).toHaveLength(512)
        for (const marks of combos) {
            const { corners, below, dropped } = coverCorners(marks)
            const placed = [...Object.values(corners).flat(), ...below, ...dropped]
            // every mark that is on lands somewhere, exactly once
            expect(placed.sort()).toEqual(MARKS.filter(mark => marks[mark]).sort())
            for (const [corner, inCorner] of Object.entries(corners)) {
                if (!inCorner?.length) continue
                expect(ONE_TAB[corner]).toContainEqual(inCorner)
            }
            // the own score never sits on the cover
            expect(below).toEqual(marks.userScore ? ["userScore"] : [])
        }
    })

    it("shows the progress before the aired episode and Releasing, Releasing only without progress", () => {
        expect(coverCorners({ progress: true, status: true }).corners.bottomLeft).toEqual(["progress"])
        expect(coverCorners({ progress: true, status: true }).dropped).toEqual(["status"])
        expect(coverCorners({ status: true }).corners.bottomLeft).toEqual(["status"])
        expect(coverCorners({ episode: true, progress: true }).corners.bottomLeft).toEqual(["episode"])
    })

    it("keeps the library mark in the score's tab, not a corner of its own", () => {
        expect(coverCorners({ library: true, score: true, season: true, audio: true }).corners)
            .toEqual({ topLeft: ["library", "score"], topRight: ["season"], bottomRight: ["audio"] })
    })
})

describe("metadataSeason", () => {
    const episodes = (season: number, count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [String(i + 1), { seasonNumber: season }]))

    it("names the season when every regular episode is in the same one", () => {
        expect(metadataSeason({ episodes: { ...episodes(4, 12), S1: { seasonNumber: 0 } } }, "TV")).toBe(4)
    })
    it("names none when the episodes span seasons or sit in season 0", () => {
        expect(metadataSeason({ episodes: { "1": { seasonNumber: 1 }, "2": { seasonNumber: 2 } } }, "TV")).toBeNull()
        expect(metadataSeason({ episodes: episodes(0, 3) }, "TV")).toBeNull()
        expect(metadataSeason({ episodes: { "1": {} } }, "TV")).toBeNull()
    })
    it("names none for a movie or a single OVA / special", () => {
        expect(metadataSeason({ episodes: episodes(2, 1) }, "MOVIE")).toBeNull()
        expect(metadataSeason({ episodes: episodes(2, 1) }, "OVA")).toBeNull()
        expect(metadataSeason({ episodes: episodes(2, 1) }, "SPECIAL")).toBeNull()
        expect(metadataSeason({ episodes: episodes(2, 3) }, "OVA")).toBe(2)
    })
    it("names none without metadata", () => {
        expect(metadataSeason(null, "TV")).toBeNull()
        expect(metadataSeason({}, "TV")).toBeNull()
    })
})

describe("cardProgressLabel of a running series", () => {
    it("counts against the episodes out so far", () => {
        expect(cardProgressLabel("anime", 8, 24, 11)).toBe("8/10")
    })
    it("falls back to the episodes, then the progress alone", () => {
        expect(cardProgressLabel("anime", 8, 12, null)).toBe("8/12")
        expect(cardProgressLabel("anime", 8, null, null)).toBe("8")
        expect(cardProgressLabel("anime", 0, 12, 5)).toBeNull()
    })
})

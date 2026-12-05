import { describe, expect, it } from "vitest"
import { airingToday, clockTime, countdownParts, homeRowKind, PLAY_KNOB } from "./home-rows"

describe("homeRowKind (part home-rows)", () => {
    it("leaves every section as it was on Classic", () => {
        for (const type of ["anime-continue-watching", "library-upcoming-episodes", "anime-carousel"]) {
            expect(homeRowKind("classic", { type, options: { sorting: "TRENDING_DESC" } })).toBeNull()
        }
    })

    it("turns the three sections into their New rows", () => {
        expect(homeRowKind("new", { type: "anime-continue-watching" })).toBe("resume")
        expect(homeRowKind("new", { type: "library-upcoming-episodes" })).toBe("airing-today")
        expect(homeRowKind("new", { type: "anime-carousel", options: { sorting: "TRENDING_DESC" } })).toBe("top-ten")
    })

    it("keeps other carousels and sections as they were", () => {
        expect(homeRowKind("new", { type: "anime-carousel", options: { sorting: "SCORE_DESC" } })).toBeNull()
        expect(homeRowKind("new", { type: "anime-carousel" })).toBeNull()
        expect(homeRowKind("new", { type: "manga-carousel", options: { sorting: "TRENDING_DESC" } })).toBeNull()
        expect(homeRowKind("new", { type: "anime-library" })).toBeNull()
        expect(homeRowKind("new", { type: "my-lists" })).toBeNull()
    })
})

describe("airing today", () => {
    const now = new Date(2026, 11, 5, 14, 10).getTime()
    const at = (h: number, m = 0, day = 5) => new Date(2026, 11, day, h, m).getTime() / 1000

    it("keeps only what is still to air today, soonest first", () => {
        const list = [{ airingAt: at(21) }, { airingAt: at(12) }, { airingAt: at(18, 30) }, { airingAt: at(1, 0, 6) }]
        expect(airingToday(list, now).map(e => clockTime(e.airingAt))).toEqual(["18:30", "21:00"])
        expect(airingToday([], now)).toEqual([])
    })

    it("counts down in hours and minutes, never zero", () => {
        expect(countdownParts(at(18, 30), now)).toEqual({ hours: 4, minutes: 20 })
        expect(countdownParts(now / 1000 + 5, now)).toEqual({ hours: 0, minutes: 1 })
    })
})

describe("play knob", () => {
    it("is the plan's quiet knob: black 0.35, white 0.30 rim, white glyph", () => {
        expect(PLAY_KNOB).toMatchObject({ ground: "rgba(0,0,0,0.35)", rim: "rgba(255,255,255,0.30)", glyph: "#ffffff" })
    })
})

import { describe, expect, it } from "vitest"
import {
    airingToday, carouselVariables, clockTime, countdownParts, freshEpisode, homeBones, homeRowKind, pairShortLists, PLAY_KNOB, RESUME_TILE_MAX, resumeTileWidth,
} from "./home-rows"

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

describe("carouselVariables", () => {
    it("asks only for orders AniList knows: from A to Z has no ending there", () => {
        expect(carouselVariables({ sorting: "TITLE_ROMAJI_ASC" }, "anime").sort).toEqual(["TITLE_ROMAJI"])
        expect(carouselVariables({ sorting: "TITLE_ENGLISH_ASC" }, "manga").sort).toEqual(["TITLE_ENGLISH"])
        expect(carouselVariables({ sorting: "TITLE_ENGLISH_DESC" }, "anime").sort).toEqual(["TITLE_ENGLISH_DESC"])
        expect(carouselVariables({ sorting: "SCORE" }, "anime").sort).toEqual(["SCORE"])
        expect(carouselVariables(undefined, "anime").sort).toEqual(["SCORE_DESC"])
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

describe("freshEpisode", () => {
    const now = new Date(2026, 11, 22, 18, 0).getTime()
    const at = (day: number, h = 16) => new Date(2026, 11, day, h).getTime() / 1000
    const ep = (episodeNumber: number, airDate?: string, next?: { airingAt: number, episode: number }) =>
        ({ episodeNumber, episodeMetadata: { airDate }, baseAnime: { nextAiringEpisode: next } })

    it("reads the day from the next episode's time", () => {
        expect(freshEpisode(ep(5, undefined, { episode: 6, airingAt: at(29) }), now)).toBe("today")
        expect(freshEpisode(ep(5, undefined, { episode: 6, airingAt: at(27) }), now)).toBe("new")
        // out later today: not yet
        expect(freshEpisode(ep(5, undefined, { episode: 6, airingAt: at(29, 20) }), now)).toBeNull()
    })
    it("says nothing about an older episode while the show is on", () => {
        expect(freshEpisode(ep(3, "2026-12-01", { episode: 6, airingAt: at(29) }), now)).toBeNull()
        expect(freshEpisode(ep(3, undefined, { episode: 6, airingAt: at(29) }), now)).toBeNull()
    })
    it("goes by the air date for a last episode and after a break", () => {
        expect(freshEpisode(ep(12, "2026-12-22"), now)).toBe("today")
        expect(freshEpisode(ep(12, "2026-12-18"), now)).toBe("new")
        expect(freshEpisode(ep(12, "2026-12-15"), now)).toBeNull()
        expect(freshEpisode(ep(5, "2026-12-01", { episode: 6, airingAt: at(29) }), now)).toBeNull()
    })
    it("is quiet about the future and unknown days", () => {
        expect(freshEpisode(ep(1, "2026-12-24"), now)).toBeNull()
        expect(freshEpisode(ep(1), now)).toBeNull()
        expect(freshEpisode({ episodeNumber: 1 }, now)).toBeNull()
    })
})

describe("tablet: short rows fill their line", () => {
    it("widens one or two episodes and leaves three as they are", () => {
        expect(resumeTileWidth(352, 1, 1120, 16)).toBe(RESUME_TILE_MAX)
        expect(resumeTileWidth(352, 2, 1120, 16)).toBe(552)
        expect(resumeTileWidth(352, 3, 1120, 16)).toBe(352)
        expect(resumeTileWidth(352, 0, 1120, 16)).toBe(352)
    })
    it("never gets narrower than the usual tile", () => {
        expect(resumeTileWidth(352, 2, 600, 16)).toBe(352)
    })
    it("puts two short lists side by side, in their order", () => {
        expect(pairShortLists([2, 1, 3], 3)).toEqual([[0, 1], [2]])
        expect(pairShortLists([9, 1, 2, 1], 3)).toEqual([[0], [1, 2], [3]])
        expect(pairShortLists([1, 9, 1], 3)).toEqual([[0], [1], [2]])
        expect(pairShortLists([1, 1], 0)).toEqual([[0], [1]])
        expect(pairShortLists([], 3)).toEqual([])
    })
})

describe("homeBones", () => {
    it("stands in for the first three sections in their shape", () => {
        expect(homeBones([{ type: "anime-continue-watching" }, { type: "anime-library" }])).toEqual(["resume", "covers"])
        expect(homeBones([{ type: "discover-header" }, { type: "centered-title" }, { type: "anime-carousel" }, { type: "my-lists" }, { type: "anime-library" }]))
            .toEqual(["banner", "covers", "covers"])
    })
})

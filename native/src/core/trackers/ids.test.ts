import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mdblistItemOf, simklItemOf, trackerItemKey } from "./ids"

describe("tracker ids", () => {
    beforeEach(() => {
        vi.spyOn(console, "log").mockImplementation(() => undefined)
    })
    afterEach(() => vi.restoreAllMocks())

    it("gives SIMKL the AniList and MAL ids, a movie by MAL or AniDB", () => {
        expect(simklItemOf({ anilistId: 21, malId: 34 }, { number: 3 })).toEqual({ kind: "show", ids: { anilist: 21, mal: 34 }, episode: { number: 3 } })
        expect(simklItemOf({ anilistId: 21, malId: null }, { number: 1 })).toEqual({ kind: "show", ids: { anilist: 21 }, episode: { number: 1 } })
        expect(simklItemOf({ anilistId: 5, anidbId: 9, movie: true }, null)).toEqual({ kind: "movie", ids: { anidb: 9 } })
        expect(trackerItemKey({ anilistId: 21 }, { number: 3 })).toBe("21:3")
    })

    it("gives MDBList TMDB, else IMDb, else TVDB", () => {
        expect(mdblistItemOf({ anilistId: 1, themoviedbId: 7, imdbId: "tt1", thetvdbId: 8 }, { number: 2 })).toEqual({ kind: "show", ids: { tmdb: 7 }, episode: { number: 2 } })
        expect(mdblistItemOf({ anilistId: 1, imdbId: "tt0123", thetvdbId: 8, movie: true }, null)).toEqual({ kind: "movie", ids: { imdb: "tt0123" } })
        expect(mdblistItemOf({ anilistId: 1, thetvdbId: 8 }, { number: 2 })?.ids).toEqual({ tvdb: 8 })
    })

    it("sends nothing when it is not clear what was watched", () => {
        const log = vi.mocked(console.log)
        expect(simklItemOf({ anilistId: 21 }, { number: 0 })).toBeNull()
        expect(simklItemOf({ anilistId: 21 }, { number: 1.5 })).toBeNull()
        expect(simklItemOf({ anilistId: 21 }, { number: 4, recap: true })).toBeNull()
        expect(simklItemOf({ anilistId: 21 }, null)).toBeNull()
        expect(simklItemOf({ anilistId: 5, movie: true }, null)).toBeNull()
        expect(mdblistItemOf({ anilistId: 21, imdbId: "nope" }, { number: 1 })).toBeNull()
        expect(mdblistItemOf({ anilistId: 21, themoviedbId: 7 }, { number: -1 })).toBeNull()
        expect(log).toHaveBeenCalledWith("[Core] info tracker: not mapped 21 ep 0")
        expect(log).toHaveBeenCalledTimes(7)
    })
})

import { describe, expect, it } from "vitest"
import { EPISODE_WINDOW, episodeWindow, episodeWindowBy } from "./episode-window"

const list = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 1 }))

describe("episode window (V1)", () => {
    it("starts at the next unwatched episode", () => {
        expect(episodeWindow(list(170), 4).map(e => e.number)).toEqual([5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
    })
    it("starts at the first without progress or with everything watched", () => {
        expect(episodeWindow(list(170), 0)[0].number).toBe(1)
        expect(episodeWindow(list(170), 170)[0].number).toBe(1)
    })
    it("keeps a full window near the end and short lists whole", () => {
        expect(episodeWindow(list(170), 168).map(e => e.number)).toEqual(list(170).slice(160).map(e => e.number))
        expect(episodeWindow(list(EPISODE_WINDOW + 2), 3)).toHaveLength(EPISODE_WINDOW + 2)
    })

    it("windows a list by its own number (R18: the library and torrent lists)", () => {
        const files = Array.from({ length: 24 }, (_, i) => ({ progressNumber: i + 1 }))
        expect(episodeWindowBy(files, e => e.progressNumber, 5).map(e => e.progressNumber)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
        expect(episodeWindowBy(files, e => e.progressNumber, 0)[0].progressNumber).toBe(1)
        expect(episodeWindowBy(files, e => e.progressNumber, 20).map(e => e.progressNumber)).toEqual(files.slice(14).map(e => e.progressNumber))
    })
})

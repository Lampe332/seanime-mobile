import { describe, expect, it } from "vitest"
import { EPISODE_WINDOW, episodeWindow } from "./episode-window"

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
})

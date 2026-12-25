import { episodesToWatch, episodeToStart } from "@/features/entry/logic/episodes-to-watch"
import { describe, expect, it } from "vitest"

const list = (...numbers: number[]) => numbers.map(n => ({ episodeNumber: n, progressNumber: n }))
const numbers = (episodes: { episodeNumber: number }[]) => episodes.map(e => e.episodeNumber)

describe("the episodes of the torrent and debrid sources", () => {
    it("go on after the progress by number, also with a gap in the list", () => {
        expect(numbers(episodesToWatch(list(1, 2, 3, 4, 5, 6), 3, 12))).toEqual([4, 5, 6])
        // episode 2 is missing: by place, 3 watched episodes led to episode 5
        expect(numbers(episodesToWatch(list(1, 3, 4, 5, 6), 3, 12))).toEqual([4, 5, 6])
    })
    it("show all without progress and backwards once done", () => {
        expect(numbers(episodesToWatch(list(0, 1, 2), 0, 2))).toEqual([0, 1, 2])
        expect(numbers(episodesToWatch(list(1, 2, 3), 3, 3))).toEqual([3, 2, 1])
        expect(numbers(episodesToWatch(list(1, 2, 3), 3, undefined))).toEqual([])
    })
    it("start the link's episode, else the next one", () => {
        const all = list(1, 2, 3, 5, 6)
        const next = episodesToWatch(all, 3, 12)
        expect(episodeToStart(all, next, 6)?.episodeNumber).toBe(6)
        expect(episodeToStart(all, next, undefined)?.episodeNumber).toBe(5)
        expect(episodeToStart(all, next, 4)?.episodeNumber).toBe(5)
        expect(episodeToStart(all, next, NaN)?.episodeNumber).toBe(5)
        expect(episodeToStart([], [], 1)).toBeUndefined()
    })
})

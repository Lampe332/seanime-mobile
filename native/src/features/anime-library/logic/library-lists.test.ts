import { describe, expect, it } from "vitest"
import { arrangeLibraryLists, withStreamedAnime } from "./library-lists"

const entry = (mediaId: number) => ({ mediaId, media: { id: mediaId } }) as never

describe("arrangeLibraryLists", () => {
    it("orders the lists, keeps emptied ones and leaves other kinds out", () => {
        const lists = [
            { type: "DROPPED" as const, status: "DROPPED" as const, entries: [entry(1)] },
            { type: "REPEATING" as const, status: "REPEATING" as const, entries: [entry(2)] },
            { type: "CURRENT" as const, status: "CURRENT" as const, entries: [entry(3)] },
        ]
        expect(arrangeLibraryLists(lists, () => []).map(list => [list.type, list.entries])).toEqual([["CURRENT", []], ["DROPPED", []]])
        expect(arrangeLibraryLists(undefined, () => [])).toEqual([])
    })
})

describe("withStreamedAnime", () => {
    it("returns the same object without a stream", () => {
        const collection = { lists: [] }
        expect(withStreamedAnime(collection)).toBe(collection)
        expect(withStreamedAnime(undefined)).toBeUndefined()
    })
    it("adds what is not listed yet and puts the list first", () => {
        const stream = { anime: [{ id: 1 }, { id: 2 }], listData: { 2: { progress: 4 } } } as never
        const merged = withStreamedAnime({ stream, lists: [{ type: "PLANNING", entries: [] }, { type: "CURRENT", entries: [entry(1)] }] })!
        expect(merged.lists!.map(list => list.type)).toEqual(["CURRENT", "PLANNING"])
        expect(merged.lists![0].entries!.map(e => e.mediaId)).toEqual([1, 2])
        expect(merged.lists![0].entries![1].listData).toEqual({ progress: 4 })
        expect(withStreamedAnime({ stream })!.lists!.map(list => list.type)).toEqual(["CURRENT"])
    })
})

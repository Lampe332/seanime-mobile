import { describe, expect, it } from "vitest"
import { getBatchSelectionParams } from "./batches"

const files = {
    current: 2,
    currentEpisodeNumber: 3,
    currentAniDBEpisode: "3",
    files: [
        { index: 1, name: "a", path: "a", episodeNumber: 2 },
        { index: 2, name: "b", path: "b", episodeNumber: 3 },
        { index: 3, name: "c", path: "c", episodeNumber: 4 },
    ],
} as never

describe("getBatchSelectionParams", () => {
    it("keeps the same file for the same episode", () => {
        expect(getBatchSelectionParams(files, 3, "3").fileIndex).toBe(2)
    })
    it("moves as many episodes on as the episode number does", () => {
        const next = getBatchSelectionParams(files, 4, "4")
        expect(next.fileIndex).toBe(3)
        expect(next.batchEpisodeFiles).toMatchObject({ current: 3, currentEpisodeNumber: 4, currentAniDBEpisode: "4" })
    })
    it("goes by the file's episode number, not its place (samples, extras and other sorting between the episodes)", () => {
        const mixed = {
            current: 7, currentEpisodeNumber: 3, currentAniDBEpisode: "3",
            files: [
                { index: 0, name: "e4", path: "e4", episodeNumber: 4 },
                { index: 7, name: "e3", path: "e3", episodeNumber: 3 },
                { index: 8, name: "NCOP", path: "NCOP", episodeNumber: 0 },
                { index: 9, name: "e2", path: "e2", episodeNumber: 2 },
            ],
        } as never
        expect(getBatchSelectionParams(mixed, 4, "4").fileIndex).toBe(0)
        expect(getBatchSelectionParams(mixed, 2, "2").fileIndex).toBe(9)
    })
    it("gives no file when the batch does not hold the episode", () => {
        expect(getBatchSelectionParams(files, 9, "9").fileIndex).toBeUndefined()
        expect(getBatchSelectionParams(undefined, 1, "1")).toEqual({ fileIndex: undefined, batchEpisodeFiles: undefined })
    })
})

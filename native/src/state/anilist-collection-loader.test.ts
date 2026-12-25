import { expect, it } from "vitest"
import { readAnimeCollection } from "./anilist-collection-loader"

it("reads the entries of all lists, skipping gaps", () => {
    const { media, listData } = readAnimeCollection({
        MediaListCollection: {
            lists: [
                { entries: [{ id: 1, media: { id: 7 }, status: "CURRENT", progress: 3, startedAt: { year: 2024, month: 2 }, completedAt: { year: 2024 } }] },
                null,
                { entries: [null, { id: 2 }] },
            ],
        },
    } as never)
    expect(media).toEqual([{ id: 7 }])
    expect(listData).toEqual({
        7: { status: "CURRENT", progress: 3, score: 0, startedAt: new Date(2024, 1, 1).toISOString(), completedAt: undefined },
    })
    expect(readAnimeCollection({})).toEqual({ media: [], listData: {} })
})

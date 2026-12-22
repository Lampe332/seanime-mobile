import { describe, expect, it } from "vitest"
import { DEFAULT_ANIME_COLLECTION_PARAMS, DEFAULT_COLLECTION_PARAMS, filterAnimeCollectionEntries, filterCollectionEntries } from "./filtering"

const entry = (id: number, title: string, startDate?: { year?: number, month?: number }) =>
    ({ mediaId: id, media: { id, title: { userPreferred: title }, startDate }, listData: {} }) as any

describe("filterCollectionEntries", () => {
    const entries = [entry(1, "Beta", { year: 2020, month: 4 }), entry(2, "Alpha", { year: 2024, month: 1 }), entry(3, "Gamma", { year: 2018 })]
    const titles = (sorting: string) =>
        filterCollectionEntries("anime", entries, { ...DEFAULT_COLLECTION_PARAMS, sorting: sorting as any }, true).map(n => n.media.title.userPreferred)

    it("sorts by title both ways", () => {
        expect(titles("TITLE")).toEqual(["Alpha", "Beta", "Gamma"])
        expect(titles("TITLE_DESC")).toEqual(["Gamma", "Beta", "Alpha"])
    })

    it("sorts by release date and leaves out entries without a start month", () => {
        expect(titles("RELEASE_DATE")).toEqual(["Beta", "Alpha"])
        expect(titles("RELEASE_DATE_DESC")).toEqual(["Alpha", "Beta"])
    })

    it("sorts by audience score both ways, titles without a score last", () => {
        const scored = [["None", null], ["Low", 40], ["High", 90], ["Middle", 70]].map(([title, meanScore], index) => {
            const made = entry(index + 1, title as string)
            return { ...made, media: { ...made.media, meanScore } }
        })
        const byScore = (sorting: string) =>
            filterCollectionEntries("anime", scored, { ...DEFAULT_COLLECTION_PARAMS, sorting: sorting as any }, true).map(n => n.media.title.userPreferred)
        expect(byScore("AUDIENCE_SCORE_DESC")).toEqual(["High", "Middle", "Low", "None"])
        expect(byScore("AUDIENCE_SCORE")).toEqual(["Low", "Middle", "High", "None"])
    })
})

describe("filterAnimeCollectionEntries", () => {
    it("sorts by unwatched episodes, titles seen to the end last both ways", () => {
        const watched = [["Done", 12], ["Two left", 10], ["Ten left", 2]].map(([title, progress], index) => {
            const made = entry(index + 1, title as string)
            return { ...made, media: { ...made.media, status: "FINISHED", episodes: 12 }, listData: { progress } }
        })
        const titles = (sorting: string) =>
            filterAnimeCollectionEntries(watched, { ...DEFAULT_ANIME_COLLECTION_PARAMS, sorting: sorting as any }, true, undefined, null)
                .map(n => n.media!.title!.userPreferred)
        expect(titles("UNWATCHED_EPISODES_DESC")).toEqual(["Ten left", "Two left", "Done"])
        expect(titles("UNWATCHED_EPISODES")).toEqual(["Two left", "Ten left", "Done"])
    })
})

import { describe, expect, it } from "vitest"
import {
    DEFAULT_ANIME_COLLECTION_PARAMS,
    filterAnimeCollectionEntries,
    filterEntriesByTitle,
    filterMangaCollectionEntries,
    sortContinueWatchingEntries,
} from "./filtering"

const entry = (id: number, title: string, startDate?: { year?: number, month?: number }) =>
    ({ mediaId: id, media: { id, title: { userPreferred: title }, startDate }, listData: {} }) as any

const names = (entries: any[]) => entries.map(n => n.media.title.userPreferred)

const sortedLibrary = (entries: any[], sorting: string) =>
    names(filterAnimeCollectionEntries(entries, { ...DEFAULT_ANIME_COLLECTION_PARAMS, sorting: sorting as any }, true, undefined, null))

describe("filterAnimeCollectionEntries", () => {
    const dated = [entry(1, "Beta", { year: 2020, month: 4 }), entry(2, "Alpha", { year: 2024, month: 1 }), entry(3, "Gamma", { year: 2018 })]

    it("sorts by title", () => {
        expect(sortedLibrary(dated, "TITLE")).toEqual(["Alpha", "Beta", "Gamma"])
        expect(sortedLibrary(dated, "TITLE_DESC")).toEqual(["Gamma", "Beta", "Alpha"])
    })

    it("drops titles without a start month when sorting by release", () => {
        expect(sortedLibrary(dated, "RELEASE_DATE")).toEqual(["Beta", "Alpha"])
        expect(sortedLibrary(dated, "RELEASE_DATE_DESC")).toEqual(["Alpha", "Beta"])
    })

    it("puts missing audience scores last both ways", () => {
        const scores: Record<string, number | null> = { None: null, Low: 40, High: 90, Middle: 70 }
        const scored = Object.entries(scores).map(([title, meanScore], id) => ({ ...entry(id, title), media: { ...entry(id, title).media, meanScore } }))
        expect(sortedLibrary(scored, "AUDIENCE_SCORE_DESC")).toEqual(["High", "Middle", "Low", "None"])
        expect(sortedLibrary(scored, "AUDIENCE_SCORE")).toEqual(["Low", "Middle", "High", "None"])
    })

    it("orders ties Z-A ascending and A-Z descending", () => {
        expect(sortedLibrary(dated, "SCORE")).toEqual(["Gamma", "Beta", "Alpha"])
        expect(sortedLibrary(dated, "SCORE_DESC")).toEqual(["Alpha", "Beta", "Gamma"])
    })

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

describe("filterMangaCollectionEntries", () => {
    const params = { ...DEFAULT_ANIME_COLLECTION_PARAMS, unreadOnly: false }
    const entries = [entry(1, "Unknown"), entry(2, "Read"), entry(3, "Unread")]
    const chapter = (number: number) => [{ provider: "a", scanlator: "", language: "", number }]
    const run = (change: object, latest: any) => names(filterMangaCollectionEntries(entries, { ...params, ...change } as any, true, { 1: "a", 2: "a", 3: "a" }, {}, latest))

    it("sorts by unread chapters, unknown last both ways", () => {
        const latest = { 2: chapter(0), 3: chapter(5) }
        expect(run({ sorting: "UNREAD_CHAPTERS" }, latest)).toEqual(["Read", "Unread", "Unknown"])
        expect(run({ sorting: "UNREAD_CHAPTERS_DESC" }, latest)).toEqual(["Unread", "Read", "Unknown"])
        expect(run({ unreadOnly: true }, latest)).toEqual(["Unread"])
    })

    it("has nothing unread while the numbers are missing", () => {
        expect(run({ unreadOnly: true }, undefined)).toEqual([])
        expect(run({}, undefined)).toHaveLength(3)
    })
})

describe("sortContinueWatchingEntries", () => {
    it("starts from A-Z and counts an episode without a date as the newest", () => {
        const episodes = [["C", "2024-02-01"], ["B", undefined], ["A", "2024-01-01"]]
            .map(([displayTitle, airDate], id) => ({ displayTitle, episodeNumber: 1, baseAnime: { id }, episodeMetadata: { airDate } })) as any[]
        const order = (sorting: string) => sortContinueWatchingEntries(episodes, sorting as any, [], null).map(n => n.displayTitle)
        expect(order("AIRDATE")).toEqual(["A", "C", "B"])
        expect(order("AIRDATE_DESC")).toEqual(["B", "C", "A"])
        expect(order("EPISODE_NUMBER")).toEqual(["A", "B", "C"])
        expect(order("EPISODE_NUMBER_DESC")).toEqual(["C", "B", "A"])
    })
})

describe("filterEntriesByTitle", () => {
    it("looks for a part of any title", () => {
        const entries = [entry(1, "One Piece"), entry(2, "Bleach")]
        expect(names(filterEntriesByTitle(entries, "  ONE   pi "))).toEqual(["One Piece"])
        expect(filterEntriesByTitle(entries, " ")).toBe(entries)
        expect(filterEntriesByTitle(undefined, "x")).toEqual([])
    })
})

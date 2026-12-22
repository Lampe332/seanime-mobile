// geschrieben nach: history.ts; erfundene Werte

import { describe, expect, it } from "vitest"
import { animeHistory, entryLine, groupByDay, historyCover, historyEntries, historyTitle, mangaHistory, titledEntries, withoutManga } from "./history"

const at = (day: number, hour: number) => new Date(2026, 10, day, hour, 0).getTime()
const NOW = at(15, 20)

const anime = animeHistory({
    1: { kind: "onlinestream", filepath: "", mediaId: 1, episodeNumber: 3, currentTime: 600, duration: 1440, timeAdded: new Date(at(10, 9)).toISOString(), timeUpdated: new Date(at(15, 19)).toISOString() },
    2: { kind: "mediastream", filepath: "", mediaId: 2, episodeNumber: 12, currentTime: 1400, duration: 1440, timeAdded: "", timeUpdated: new Date(at(13, 9)).toISOString() },
    3: { kind: "mediastream", filepath: "", mediaId: 3, episodeNumber: 1, currentTime: 0, duration: 0, timeAdded: "", timeUpdated: "not a time" },
} as never)
const locations = {
    10: { chapterId: "c", provider: "p", pageIndex: 4, updatedAt: at(14, 22), chapterNumber: "12" },
    11: { chapterId: "d", provider: "p", pageIndex: 0, updatedAt: at(15, 8) },
}
const manga = mangaHistory(locations)

describe("history", () => {
    it("takes the watch history and the reader's pages, newest first, without broken rows", () => {
        expect(historyEntries(anime, manga).map(entry => `${entry.kind} ${entry.mediaId}`)).toEqual(["anime 1", "manga 11", "manga 10", "anime 2"])
    })

    it("groups in days: Today, Yesterday, then a date", () => {
        const days = groupByDay(historyEntries(anime, manga), NOW, "en")
        expect(days.map(day => [day.label, day.entries.length])).toEqual([["Today", 2], ["Yesterday", 1], [new Date(at(13, 9)).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" }), 1]])
        expect(groupByDay(historyEntries(anime, manga), NOW, "de").slice(0, 2).map(day => day.label)).toEqual(["Heute", "Gestern"])
    })

    it("says episode, time left, chapter and page", () => {
        expect(entryLine(anime[0], "en")).toBe("Episode 3 · 14 min left")
        expect(entryLine(anime[1], "de")).toBe("Folge 12")
        expect(entryLine(manga[0], "en")).toBe("Chapter 12 · Page 5")
        expect(entryLine(manga[1], "de")).toBe("Seite 1")
    })

    it("leaves out an episode number the player did not note instead of saying undefined", () => {
        const [entry] = animeHistory({ 7: { mediaId: 7, timeUpdated: "2026-11-24T10:00:00Z" } } as never)
        expect(entry.number).toBe("")
        expect(entryLine(entry, "de")).toBe("Geschaut")
        expect(entryLine({ ...entry, currentTime: 60, duration: 1440 }, "en")).toBe("23 min left")
        // the other app languages come from their catalogs, numbers kept
        expect(entryLine({ ...entry, number: "3", currentTime: 60, duration: 1440 }, "ko")).toBe("3화 · 23분 남음")
        expect(entryLine({ ...entry, currentTime: 60, duration: 1440 }, "ja")).toBe("残り23分")
    })

    it("removes one manga's page only", () => {
        expect(Object.keys(withoutManga(locations, 10))).toEqual(["11"])
    })
})

describe("history titles (V14)", () => {
    it("names a kept title by any of AniList's names, preferred first", () => {
        expect(historyTitle({ title: { userPreferred: "Frieren", romaji: "Sousou no Frieren" } })).toBe("Frieren")
        expect(historyTitle({ title: { userPreferred: null, romaji: "Sousou no Frieren" } })).toBe("Sousou no Frieren")
        expect(historyTitle({ title: { english: "", native: "葬送のフリーレン" } })).toBe("葬送のフリーレン")
        expect(historyTitle(undefined)).toBe("")
    })

    it("takes the cover the row needs first", () => {
        expect(historyCover({ coverImage: { extraLarge: "xl", large: "l", medium: "m" } })).toBe("l")
        expect(historyCover({ coverImage: { extraLarge: "xl" } })).toBe("xl")
        expect(historyCover(null)).toBe("")
    })

    it("leaves out entries without a kept title once the titles loaded, keeps all while they load", () => {
        const entries = [
            { kind: "anime" as const, mediaId: 1, number: "2", at: 3 },
            { kind: "manga" as const, mediaId: 2, number: "5", at: 2 },
            { kind: "anime" as const, mediaId: 3, number: "1", at: 1 },
        ]
        const media = { "1": { title: { romaji: "Fool Night" } }, "2": { title: {} } }
        expect(titledEntries(entries, media, false)).toEqual({ shown: [entries[0]], hidden: 0 })
        expect(titledEntries(entries, media, true)).toEqual({ shown: [entries[0]], hidden: 2 })
        expect(titledEntries(entries, undefined, true)).toEqual({ shown: [], hidden: 3 })
    })
})

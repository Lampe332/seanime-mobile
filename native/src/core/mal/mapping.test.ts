// geschrieben nach: Bauplan MAL Teil A (Stück S2, Abschnitt 4 „Abbildungsregeln") und den aufgezeichneten AniList-Antworten (anilist.recorded.json); kein Server-Quelltext

import { describe, expect, it } from "vitest"
import recorded from "../anilist/anilist.recorded.json"
import invented from "./lists.invented.json"
import {
    dateToMal,
    entryFromMal,
    fieldsToMal,
    fuzzyFromMal,
    groupIntoLists,
    idMalOf,
    listNameOf,
    type MalListItem,
    NOT_ON_MAL,
    scoreFromMal,
    scoreToMal,
    secondsFromMal,
    statusFromMal,
    statusToMal,
} from "./mapping"

/* The pure rules between MyAnimeList's list entries and AniList's, against invented MAL answers (no request reaches MAL). */

type Json = Record<string, unknown>
const anime = invented.animelist.data as MalListItem[]
const manga = invented.mangalist.data as MalListItem[]

describe("status", () => {
    it.each([
        ["CURRENT", "watching", "reading"],
        ["PLANNING", "plan_to_watch", "plan_to_read"],
        ["COMPLETED", "completed", "completed"],
        ["PAUSED", "on_hold", "on_hold"],
        ["DROPPED", "dropped", "dropped"],
    ])("%s is %s / %s", (anilist, malAnime, malManga) => {
        expect(statusFromMal({ status: malAnime, is_rewatching: false }, "ANIME")).toBe(anilist)
        expect(statusFromMal({ status: malManga, is_rereading: false }, "MANGA")).toBe(anilist)
        expect(statusToMal(anilist, "ANIME")).toEqual({ status: malAnime, isRepeating: false })
        expect(statusToMal(anilist, "MANGA")).toEqual({ status: malManga, isRepeating: false })
    })

    it("reads the repeating flag as REPEATING whatever status stands beside it", () => {
        for (const status of ["completed", "watching", "on_hold", "dropped", "plan_to_watch"]) {
            expect(statusFromMal({ status, is_rewatching: true }, "ANIME")).toBe("REPEATING")
        }
        expect(statusFromMal({ status: "reading", is_rereading: true }, "MANGA")).toBe("REPEATING")
        // the flag of the other kind does not count
        expect(statusFromMal({ status: "reading", is_rewatching: true }, "MANGA")).toBe("CURRENT")
    })

    it("writes REPEATING as completed with the flag set", () => {
        expect(statusToMal("REPEATING", "ANIME")).toEqual({ status: "completed", isRepeating: true })
        expect(statusToMal("REPEATING", "MANGA")).toEqual({ status: "completed", isRepeating: true })
    })

    it("goes there and back: statusToMal(statusFromMal(x)) is x", () => {
        const cases: [Json, "ANIME" | "MANGA"][] = [
            ...["watching", "plan_to_watch", "completed", "on_hold", "dropped"].map(status => [{ status, is_rewatching: false }, "ANIME"] as [Json, "ANIME"]),
            ...["reading", "plan_to_read", "completed", "on_hold", "dropped"].map(status => [{ status, is_rereading: false }, "MANGA"] as [Json, "MANGA"]),
            [{ status: "completed", is_rewatching: true }, "ANIME"],
            [{ status: "completed", is_rereading: true }, "MANGA"],
        ]
        for (const [listStatus, kind] of cases) {
            const back = statusToMal(statusFromMal(listStatus, kind)!, kind)!
            const flag = kind === "ANIME" ? "is_rewatching" : "is_rereading"
            expect({ status: back.status, [flag]: back.isRepeating }).toEqual(listStatus)
        }
    })

    it("knows no undocumented status", () => {
        expect(statusFromMal({ status: "rewatching" }, "ANIME")).toBeNull()
        expect(statusFromMal({ status: "reading" }, "ANIME")).toBeNull()
        expect(statusFromMal({ status: "watching" }, "MANGA")).toBeNull()
        expect(statusFromMal(undefined, "ANIME")).toBeNull()
        expect(statusToMal("SOMETHING", "ANIME")).toBeNull()
    })
})

describe("score", () => {
    it("reads MAL times 10", () => {
        expect([0, 1, 5, 9, 10].map(scoreFromMal)).toEqual([0, 10, 50, 90, 100])
        expect([undefined, null, -3, Number.NaN].map(scoreFromMal)).toEqual([0, 0, 0, 0])
        expect(scoreFromMal(11)).toBe(100)
    })

    it.each([[0, 0], [1, 1], [4, 1], [5, 1], [14, 1], [15, 2], [85, 9], [95, 10], [100, 10]])("writes %i as %i", (points, mal) => {
        expect(scoreToMal(points)).toBe(mal)
    })

    it("keeps out of range and broken scores inside 0 to 10", () => {
        expect(scoreToMal(-5)).toBe(0)
        expect(scoreToMal(Number.NaN)).toBe(0)
        expect(scoreToMal(250)).toBe(10)
    })

    it("shows the score MAL keeps after sending (85 is 9, the app then shows 90)", () => {
        expect(scoreFromMal(scoreToMal(85))).toBe(90)
    })
})

describe("dates", () => {
    it.each([
        ["2024-05-03", { year: 2024, month: 5, day: 3 }],
        ["2024-05", { year: 2024, month: 5 }],
        ["2024", { year: 2024 }],
        ["", {}],
        [undefined, {}],
        [null, {}],
        ["0000-00-00", {}],
        ["2024-13-01", { year: 2024 }],
        ["2024-02-00", { year: 2024, month: 2 }],
        ["03.05.2024", {}],
    ])("reads %s", (text, date) => {
        expect(fuzzyFromMal(text)).toEqual(date)
    })

    it.each([
        [{ year: 2024, month: 5, day: 3 }, "2024-05-03"],
        [{ year: 2024, month: 5 }, "2024-05"],
        [{ year: 2024, month: 5, day: null }, "2024-05"],
        [{ year: 2024 }, "2024"],
        [{ year: 2024, day: 7 }, "2024"],
        [{}, ""],
        [{ year: null, month: null, day: null }, ""],
        [null, ""],
    ])("writes %j as %s", (date, text) => {
        expect(dateToMal(date)).toBe(text)
    })

    it("goes there and back", () => {
        for (const text of ["2024-05-03", "2024-05", "2024", ""]) expect(dateToMal(fuzzyFromMal(text))).toBe(text)
    })

    it("reads updated_at (ISO) in seconds", () => {
        expect(secondsFromMal("2024-03-20T18:30:00+00:00")).toBe(1710959400)
        expect(secondsFromMal("2024-04-02T10:15:30+02:00")).toBe(Date.UTC(2024, 3, 2, 8, 15, 30) / 1000)
        expect(secondsFromMal("2024-05-01T08:00:00Z")).toBe(Date.UTC(2024, 4, 1, 8) / 1000)
        expect(secondsFromMal("not a date")).toBeNull()
        expect(secondsFromMal(undefined)).toBeNull()
    })
})

describe("entryFromMal", () => {
    const keysOfRecorded = (() => {
        const lists = (recorded as unknown as { animeCollection: { MediaListCollection: { lists: { entries: Json[] }[] } } }).animeCollection.MediaListCollection.lists
        const { media: _media, ...entry } = lists[0].entries[0]
        return Object.keys(entry).sort()
    })()

    it("has the keys of a recorded AniList entry", () => {
        for (const item of anime) expect(Object.keys(entryFromMal(item, "ANIME")!).sort()).toEqual(keysOfRecorded)
        for (const item of manga) expect(Object.keys(entryFromMal(item, "MANGA")!).sort()).toEqual(keysOfRecorded)
    })

    it("maps a completed anime field by field, numbered by MAL's title", () => {
        expect(entryFromMal(anime[0], "ANIME")).toEqual({
            id: 5114, status: "COMPLETED", score: 90, progress: 64, repeat: 1, private: false,
            startedAt: { year: 2024, month: 1, day: 5 }, completedAt: { year: 2024, month: 3, day: 20 },
            updatedAt: 1710959400, createdAt: 1710959400,
        })
    })

    it("leaves the progress as MAL has it when the total is unknown (0)", () => {
        const entry = entryFromMal(anime[1], "ANIME")!
        expect(entry.progress).toBe(1100)
        expect(entry.status).toBe("CURRENT")
        expect(entry.startedAt).toEqual({ year: 2023, month: 7 })
        expect(entry.completedAt).toEqual({})
        expect(entry.repeat).toBe(0)
    })

    it("reads a rewatched anime as REPEATING", () => {
        expect(entryFromMal(anime[2], "ANIME")).toMatchObject({ status: "REPEATING", repeat: 2, progress: 12, score: 100, startedAt: { year: 2019 } })
    })

    it("reads a list_status without score, dates or updated_at", () => {
        expect(entryFromMal({ node: { id: 7 }, list_status: { status: "plan_to_watch" } }, "ANIME")).toEqual({
            id: 7, status: "PLANNING", score: 0, progress: 0, repeat: 0, private: false, startedAt: {}, completedAt: {},
        })
    })

    it("reads chapters as the progress of a manga and REPEATING from is_rereading", () => {
        expect(entryFromMal(manga[0], "MANGA")).toMatchObject({ id: 2, status: "CURRENT", progress: 370, score: 80 })
        expect(entryFromMal(manga[1], "MANGA")).toMatchObject({ status: "REPEATING", repeat: 1, progress: 90, startedAt: { year: 2015, month: 4 } })
    })

    it("gives no entry without a list_status or with a status MAL does not document", () => {
        expect(entryFromMal({ node: { id: 1 } }, "ANIME")).toBeNull()
        expect(entryFromMal({ node: { id: 1 }, list_status: { status: "unknown" } }, "ANIME")).toBeNull()
        expect(entryFromMal({ node: { id: 0 }, list_status: { status: "watching" } }, "ANIME")).toBeNull()
    })
})

describe("fieldsToMal", () => {
    const ALLOWED = new Set(["status", "is_rewatching", "is_rereading", "score", "num_watched_episodes", "num_chapters_read",
        "num_volumes_read", "num_times_rewatched", "num_times_reread", "start_date", "finish_date"])

    it("sends only the fields the change has", () => {
        expect(fieldsToMal({}, "ANIME", {})).toEqual({})
        expect(fieldsToMal({ progress: 3 }, "ANIME", { total: 12 })).toEqual({ num_watched_episodes: "3" })
        expect(fieldsToMal({ score: 85 }, "MANGA", {})).toEqual({ score: "9" })
    })

    it("writes a whole anime change with the name MAL wants for the episodes", () => {
        expect(fieldsToMal({ status: "COMPLETED", score: 100, progress: 12, repeat: 1, startedAt: { year: 2024, month: 1, day: 2 }, completedAt: { year: 2024, month: 3 } }, "ANIME", { total: 12 })).toEqual({
            status: "completed", is_rewatching: "false", score: "10", num_watched_episodes: "12", num_times_rewatched: "1", start_date: "2024-01-02", finish_date: "2024-03",
        })
    })

    it("writes REPEATING as completed with the flag, every other status clears it", () => {
        expect(fieldsToMal({ status: "REPEATING" }, "ANIME", {})).toEqual({ status: "completed", is_rewatching: "true" })
        expect(fieldsToMal({ status: "REPEATING" }, "MANGA", {})).toEqual({ status: "completed", is_rereading: "true" })
        expect(fieldsToMal({ status: "CURRENT" }, "MANGA", {})).toEqual({ status: "reading", is_rereading: "false" })
        expect(fieldsToMal({ status: "SOMETHING" }, "ANIME", {})).toEqual({})
    })

    it("cuts the progress to MAL's total, but not when the total is unknown", () => {
        expect(fieldsToMal({ progress: 30 }, "ANIME", { total: 24 })).toEqual({ num_watched_episodes: "24" })
        expect(fieldsToMal({ progress: 30 }, "ANIME", { total: 0 })).toEqual({ num_watched_episodes: "30" })
        expect(fieldsToMal({ progress: 30 }, "ANIME", { total: null })).toEqual({ num_watched_episodes: "30" })
        expect(fieldsToMal({ progress: -2 }, "ANIME", { total: 24 })).toEqual({ num_watched_episodes: "0" })
    })

    it("sends chapters for a manga and volumes only when the change has them", () => {
        expect(fieldsToMal({ progress: 120 }, "MANGA", { total: 100, totalVolumes: 10 })).toEqual({ num_chapters_read: "100" })
        expect(fieldsToMal({ progressVolumes: 12 }, "MANGA", { totalVolumes: 10 })).toEqual({ num_volumes_read: "10" })
        expect(fieldsToMal({ progressVolumes: 12 }, "MANGA", { totalVolumes: 0 })).toEqual({ num_volumes_read: "12" })
        expect(fieldsToMal({ progressVolumes: 12 }, "ANIME", {})).toEqual({})
        expect(fieldsToMal({ repeat: 2 }, "MANGA", {})).toEqual({ num_times_reread: "2" })
    })

    it("clears a date with an empty field, and leaves a date out that the change does not touch", () => {
        expect(fieldsToMal({ startedAt: null }, "ANIME", {})).toEqual({ start_date: "" })
        expect(fieldsToMal({ completedAt: {} }, "ANIME", {})).toEqual({ finish_date: "" })
        expect(fieldsToMal({ score: 0 }, "ANIME", {})).toEqual({ score: "0" })
    })

    it("never sends comments, tags, priority, rewatch_value or AniList's own fields", () => {
        const change = { status: "CURRENT", score: 50, progress: 1, repeat: 0, startedAt: null, completedAt: null, private: true, notes: "x", comments: "y", tags: "z", priority: 2 }
        for (const kind of ["ANIME", "MANGA"] as const) {
            for (const key of Object.keys(fieldsToMal(change, kind, {}))) expect(ALLOWED.has(key)).toBe(true)
        }
    })
})

describe("lists", () => {
    it.each([
        ["CURRENT", "Watching", "Reading"], ["PLANNING", "Planning", "Planning"], ["COMPLETED", "Completed", "Completed"],
        ["PAUSED", "Paused", "Paused"], ["DROPPED", "Dropped", "Dropped"], ["REPEATING", "Rewatching", "Rereading"],
    ])("names the list of %s", (status, animeName, mangaName) => {
        expect(listNameOf(status, "ANIME")).toBe(animeName)
        expect(listNameOf(status, "MANGA")).toBe(mangaName)
    })

    it("groups by status in the recorded order with the recorded heads", () => {
        const entries = anime.map(item => entryFromMal(item, "ANIME")!)
        const lists = groupIntoLists(entries, "ANIME").MediaListCollection.lists
        expect(lists.map(list => list.name)).toEqual(["Completed", "Dropped", "Planning", "Paused", "Watching", "Rewatching"])
        const recordedLists = (recorded as unknown as { animeCollection: { MediaListCollection: { lists: Json[] } } }).animeCollection.MediaListCollection.lists
        const { entries: _entries, ...recordedHead } = recordedLists[0]
        const { entries: firstEntries, ...head } = lists[0]
        expect(Object.keys(head).sort()).toEqual(Object.keys(recordedHead).sort())
        expect(head).toMatchObject({ status: "COMPLETED", isCustomList: false })
        expect(firstEntries).toEqual([entries[0]])
    })

    it("follows the recorded order for a manga collection (Planning before Reading)", () => {
        const entries = manga.map(item => entryFromMal(item, "MANGA")!)
        expect(groupIntoLists(entries, "MANGA").MediaListCollection.lists.map(list => list.name)).toEqual(["Planning", "Reading", "Rereading"])
    })

    it("keeps the order of the entries inside a list and leaves out unknown statuses", () => {
        const lists = groupIntoLists([{ id: 1, status: "CURRENT" }, { id: 2, status: "NOPE" }, { id: 3, status: "CURRENT" }], "ANIME").MediaListCollection.lists
        expect(lists).toEqual([{ status: "CURRENT", name: "Watching", isCustomList: false, entries: [{ id: 1, status: "CURRENT" }, { id: 3, status: "CURRENT" }] }])
    })

    it("makes an empty list an empty collection in the kept form", () => {
        expect(groupIntoLists([], "ANIME")).toEqual({ MediaListCollection: { lists: [] } })
        const entries = (invented.emptyList.data as MalListItem[]).map(item => entryFromMal(item, "MANGA")!)
        expect(groupIntoLists(entries, "MANGA")).toEqual({ MediaListCollection: { lists: [] } })
    })
})

describe("titles without a counterpart", () => {
    it("knows MAL's number of an AniList title, or that it has none", () => {
        expect(idMalOf({ id: 1, idMal: 5114 })).toBe(5114)
        expect(idMalOf({ id: 1, idMal: null })).toBeNull()
        expect(idMalOf({ id: 1 })).toBeNull()
        expect(idMalOf(null)).toBeNull()
        expect(NOT_ON_MAL).toBe("This title is not on MyAnimeList")
    })

    it("keeps anime and manga with the same MAL number apart by kind", () => {
        const item = { node: { id: 2 }, list_status: { status: "reading", is_rereading: false, num_chapters_read: 5, num_episodes_watched: 9 } }
        expect(entryFromMal(item, "MANGA")).toMatchObject({ id: 2, status: "CURRENT", progress: 5 })
        expect(entryFromMal(item, "ANIME")).toBeNull()
    })
})

// geschrieben nach: Bauplan MAL Teil A (S6: echte Antworten statt erfundener), aufgezeichnet in mal.recorded.json

import { describe, expect, it } from "vitest"
import recorded from "./mal.recorded.json"
import invented from "./lists.invented.json"
import { entryFromMal, groupIntoLists, idMalOf } from "./mapping"

type Item = Parameters<typeof entryFromMal>[0]
const itemsOf = (answer: { data: unknown[] }) => answer.data as Item[]
const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000)

describe("real MyAnimeList answers", () => {
    it("have the outer form of the invented ones (data and paging)", () => {
        for (const answer of [recorded.afterAdd, recorded.afterPlusOne, recorded.afterMinusOne, recorded.emptyList]) {
            expect(Object.keys(answer).sort()).toEqual(Object.keys(invented.animelist).sort())
        }
        expect(recorded.emptyList.data).toEqual([])
    })

    it("maps the entry added in the app (no dates, no created_at in MAL's answer)", () => {
        const [item] = itemsOf(recorded.afterAdd)
        expect(entryFromMal(item, "ANIME")).toMatchObject({
            id: 52991, status: "PLANNING", score: 0, progress: 0, repeat: 0, private: false,
            startedAt: {}, completedAt: {}, updatedAt: seconds("2026-12-03T01:27:08+00:00"),
        })
        expect(idMalOf({ idMal: item.node.id })).toBe(52991)
    })

    it("shows progress +1 and its undo as MAL stored them", () => {
        expect(entryFromMal(itemsOf(recorded.afterPlusOne)[0], "ANIME")).toMatchObject({ status: "PLANNING", progress: 1 })
        expect(entryFromMal(itemsOf(recorded.afterMinusOne)[0], "ANIME")).toMatchObject({ status: "PLANNING", progress: 0 })
    })

    it("groups the real list into one planning list", () => {
        const entry = entryFromMal(itemsOf(recorded.afterAdd)[0], "ANIME")!
        const lists = groupIntoLists([{ ...entry, media: { id: 154587 } }], "ANIME").MediaListCollection.lists
        expect(lists.map(list => [list.status, list.entries?.length])).toEqual([["PLANNING", 1]])
    })
})

import { describe, expect, it } from "vitest"
import type { CheckAnswer, CheckOutcome } from "@/core/extensions/manage/check"
import { type ListedMedia, checkKindOf, checkListVariables, checkQueriesOf, checkStateOf, isChecking } from "./source-check"

function listed(id: number, origin: string | undefined, more: Partial<ListedMedia> = {}): ListedMedia {
    return { id, title: { romaji: `Test Show ${id}`, english: null }, synonyms: [], startDate: { year: 2010 }, format: "TV", episodes: 12, isAdult: false, status: "FINISHED", countryOfOrigin: origin, ...more }
}

const ids = (list: { id: number }[]) => list.map(item => item.id)

describe("the kind of a source", () => {
    it("takes anime for streaming and torrents, manga for readers, nothing for the rest", () => {
        expect(["onlinestream-provider", "anime-torrent-provider", "manga-provider", "plugin", "custom-source", "", undefined].map(type => checkKindOf(type))).toEqual(["anime", "anime", "manga", null, null, null, null])
    })

    it("asks AniList for the most popular finished titles without adult ones", () => {
        const anime = checkListVariables("anime")
        expect(anime.main).toMatchObject({ sort: ["POPULARITY_DESC"], status: ["FINISHED"], isAdult: false, format: "TV" })
        expect(anime.other).toMatchObject({ countryOfOrigin: "CN" })
        expect(checkListVariables("manga").main).not.toHaveProperty("format")
        expect(checkListVariables("manga").other).toMatchObject({ countryOfOrigin: "KR" })
    })
})

describe("the test titles", () => {
    it("takes two Japanese titles and one of another origin, in the list's order", () => {
        const list = [listed(1, "JP"), listed(2, "JP"), listed(3, "JP"), listed(4, "CN"), listed(5, "CN")]
        expect(ids(checkQueriesOf(list, "anime"))).toEqual([1, 2, 4])
    })

    it("takes Korean comics first for manga, else Chinese", () => {
        expect(ids(checkQueriesOf([listed(1, "JP"), listed(2, "CN"), listed(3, "KR"), listed(4, "JP")], "manga"))).toEqual([1, 4, 3])
        expect(ids(checkQueriesOf([listed(1, "JP"), listed(2, "CN"), listed(3, "JP")], "manga"))).toEqual([1, 3, 2])
    })

    it("fills with Japanese titles when there is no other origin, and counts a missing origin as Japanese", () => {
        expect(ids(checkQueriesOf([listed(1, "JP"), listed(2, undefined), listed(3, "JP"), listed(4, "JP")], "anime"))).toEqual([1, 2, 3])
        expect(ids(checkQueriesOf([listed(1, "KR"), listed(2, "JP")], "anime"))).toEqual([2])
    })

    it("never takes more than 3, adult titles, doubles or titles without a name", () => {
        const list = [listed(1, "JP", { isAdult: true }), listed(2, "JP"), listed(2, "JP"), listed(3, "JP", { title: { romaji: " ", english: null } }), listed(4, "JP", { title: { romaji: null, english: "Test English" } }), listed(5, "JP"), listed(6, "JP")]
        expect(ids(checkQueriesOf(list, "anime"))).toEqual([2, 4, 5])
        expect(checkQueriesOf(list, "anime").every(media => media.isAdult === false)).toBe(true)
    })

    it("gives nothing for an empty list", () => {
        expect(checkQueriesOf([], "anime")).toEqual([])
        expect(checkQueriesOf(undefined, "manga")).toEqual([])
        expect(checkQueriesOf([null, { id: null }], "manga")).toEqual([])
    })

    it("keeps what the check reads", () => {
        expect(checkQueriesOf([listed(7, "JP", { synonyms: ["Alias", null] })], "anime")[0]).toEqual({
            id: 7, title: { romaji: "Test Show 7", english: null }, synonyms: ["Alias"], startDate: { year: 2010 }, format: "TV", episodes: 12, isAdult: false, status: "FINISHED",
        })
    })
})

describe("the state", () => {
    const answer = (outcome: CheckOutcome): CheckAnswer => ({ outcome, ms: 5 })

    it("has a state and a tone for each of the 8 outcomes", () => {
        const tones: Record<CheckOutcome, string> = {
            "works": "accent", "partial": "warning", "no-results": "warning", "failed": "danger", "timeout": "warning",
            "needs-setup": "warning", "not-checkable": "muted", "human-check": "warning",
        }
        for (const [outcome, tone] of Object.entries(tones)) {
            expect(checkStateOf({ answer: answer(outcome as CheckOutcome) })).toEqual({ state: outcome, tone, answer: answer(outcome as CheckOutcome), reason: null })
        }
    })

    it("has idle, checking and offline too", () => {
        expect(checkStateOf({ phase: "idle" })).toMatchObject({ state: "idle", tone: "muted", answer: null })
        expect(checkStateOf({ phase: "checking" })).toMatchObject({ state: "checking", tone: "muted" })
        expect(checkStateOf({ offline: true })).toMatchObject({ state: "offline", tone: "warning" })
    })

    it("calls an error and a missing test title failed, the second with its reason", () => {
        expect(checkStateOf({ error: new Error("x") })).toMatchObject({ state: "failed", tone: "danger", reason: null })
        expect(checkStateOf({ noTestTitle: true })).toMatchObject({ state: "failed", tone: "danger", reason: "no-test-title" })
    })

    it("keeps the answer's details for the screen", () => {
        const full: CheckAnswer = { outcome: "works", query: "Test Show", found: "Test Show", count: 3, ms: 900 }
        expect(checkStateOf({ answer: full }).answer).toBe(full)
    })

    it("locks the other buttons only while checking", () => {
        expect(isChecking(checkStateOf({ phase: "checking" }))).toBe(true)
        expect(isChecking(checkStateOf({ phase: "idle" }))).toBe(false)
        expect(isChecking(checkStateOf({ answer: answer("works") }))).toBe(false)
    })
})

// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk"); alle Titel und Listen erfunden

import { describe, expect, it } from "vitest"
import {
    canExchange, favoritePool, type Gift, giftDismissed, giftExchanged, giftHints, giftLanded, type GiftList, type GiftMedia, giftOpened, giftPool, giftSeason,
    type GiftState, giftView, giftWaiting, isSequelTitle, nextGift, popularPool, winterGiftAtom,
} from "./winter-gift"
import { createStore } from "jotai"

type Entry = NonNullable<GiftList["entries"]>[number]

const seconds = (day: string) => Date.parse(`${day}T12:00:00Z`) / 1000
const media = (id: number, more: Partial<GiftMedia> = {}): GiftMedia => ({
    id, status: "FINISHED", title: { romaji: `Hoshi no Tabi ${id}x` }, coverImage: { large: `https://example.org/${id}.jpg` }, genres: ["Drama"], ...more,
})
const entry = (id: number, more: Partial<Entry> = {}, about: Partial<GiftMedia> = {}): Entry =>
    ({ id: id + 9000, status: "PLANNING", progress: 0, createdAt: seconds("2024-03-10"), media: media(id, about), ...more })
const planned = (...entries: Entry[]): GiftList[] => [{ status: "PLANNING", entries }]
const ids = (pool: Gift[]) => pool.map(gift => gift.mediaId)
const many = (count: number) => planned(...Array.from({ length: count }, (_, i) => entry(i + 1)))
const wrapped = (anime: GiftList[], state: GiftState | null = null, manga: GiftList[] = []) => {
    const view = giftView({ seasonId: "2026", state, anime, manga })
    if (view.phase !== "wrapped") throw new Error(`expected a wrapped gift, got ${view.phase}`)
    return view
}

describe("when the gift is there", () => {
    it("runs from December 24 to January 6, one winter over New Year", () => {
        expect(giftSeason("2026-12-23")).toBeNull()
        expect(giftSeason("2026-12-24")).toBe("2026")
        expect(giftSeason("2026-12-31")).toBe("2026")
        expect(giftSeason("2027-01-01")).toBe("2026")
        expect(giftSeason("2027-01-06")).toBe("2026")
        expect(giftSeason("2027-01-07")).toBeNull()
        expect(giftSeason("2027-12-24")).toBe("2027")
    })

    it("is never there with the emergency brake pulled", () => {
        for (const day of ["2026-12-24", "2026-12-31", "2027-01-06"]) {
            expect(giftSeason(day, false)).toBeNull()
            expect(giftSeason(day, true)).toBe("2026")
        }
    })
})

describe("what may be in it", () => {
    it("only planned titles that were never started, are out and have a cover", () => {
        const pool = giftPool(planned(
            entry(1),
            entry(2, {}, { status: "RELEASING" }),
            entry(3, { progress: 1 }),
            entry(4, { status: "CURRENT" }),
            entry(5, {}, { status: "NOT_YET_RELEASED" }),
            entry(6, {}, { status: "CANCELLED" }),
            entry(7, {}, { coverImage: {} }),
            entry(8, {}, { coverImage: { large: "https://example.org/cover/medium/default.jpg" } }),
            entry(9, { repeat: 1 }),
            entry(10, { startedAt: { year: 2020 } }),
            entry(11, { completedAt: { year: 2020 } }),
            entry(12, { media: undefined }),
            entry(13, { progress: undefined }),
        ), "2026")
        expect(ids(pool).sort((a, b) => a - b)).toEqual([1, 2, 13])
    })

    it("never anything embarrassing: 18+, private, Ecchi, Hentai", () => {
        const lists = planned(
            entry(1, {}, { isAdult: true }),
            entry(2, { private: true }),
            entry(3, {}, { genres: ["Comedy", "Ecchi"] }),
            entry(4, {}, { genres: ["hentai"] }),
        )
        expect(giftPool(lists, "2026")).toEqual([])
        expect(favoritePool([{ status: "COMPLETED", entries: lists[0].entries!.map(one => ({ ...one, status: "COMPLETED", score: 100 })) }], "2026")).toEqual([])
        expect(popularPool(lists[0].entries!.filter(one => !one.private).map(one => one.media!), [], [])).toEqual([])
    })

    it("a title that stands in a custom list too counts once, and private in one of them is private", () => {
        const custom: GiftList = { isCustomList: true, entries: [entry(1), entry(2, { private: true })] }
        expect(ids(giftPool([...planned(entry(1), entry(2)), custom], "2026"))).toEqual([1])
        expect(ids(giftPool([{ status: "PLANNING", entries: [entry(3, { status: undefined })] }], "2026"))).toEqual([3])
    })

    it("knows sequels by their titles", () => {
        const sequels = ["Hoshi Season 2", "Hoshi 2nd Season", "Hoshi 3rd Season", "Hoshi Second Season", "Hoshi Part 2", "Hoshi Part II", "Hoshi: The Final Season",
            "Hoshi II", "Hoshi III: Umi", "Hoshi IV", "Hoshi V", "Hoshi Ⅱ", "Hoshi 2nd Cour", "Hoshi Cour 2", "Hoshi! 2", "Hoshi Season 12", "Hoshi Season 1 Part 2",
            "星の旅 第2期", "星の旅 第二期", "星の旅 2期", "星の旅 第２期", "星の旅 シーズン2", "星の旅Ⅱ", "星之旅 第二季", "별 2기"]
        const first = ["Hoshi", "Hoshi Season 1", "Hoshi 1st Season", "Hoshi Part 1", "Kaiju No. 8", "Mob 100", "Four Seasons", "Party 5000", "Hoshi 1/2", "Vivid", "X", "思春期", "第1期の星", "Hawaii", "Hoshi 86", "Area 11"]
        expect(sequels.filter(title => !isSequelTitle({ romaji: title }))).toEqual([])
        expect(first.filter(title => isSequelTitle({ romaji: title }))).toEqual([])
    })

    it("looks at the English, the romanized and the native title", () => {
        for (const key of ["english", "romaji", "native", "userPreferred"] as const) {
            expect(giftPool(planned(entry(1, {}, { title: { romaji: "Hoshi", [key]: "Hoshi Season 2" } })), "2026")).toEqual([])
        }
    })
})

describe("the draw", () => {
    it("is the same in one winter and another in the next", () => {
        const lists = many(40)
        expect(ids(giftPool(lists, "2026"))).toEqual(ids(giftPool(lists, "2026")))
        expect(ids(giftPool(lists, "2026"))).not.toEqual(ids(giftPool(lists, "2027")))
        expect(ids(giftPool(lists, "2026")).sort((a, b) => a - b)).toEqual(ids(giftPool(many(40), "2027")).sort((a, b) => a - b))
    })

    it("does not depend on the order or the neighbors in the list", () => {
        const lists = many(40)
        const order = ids(giftPool(lists, "2026"))
        expect(ids(giftPool(planned(...[...lists[0].entries!].reverse()), "2026"))).toEqual(order)
        expect(ids(giftPool(planned(...lists[0].entries!.filter(one => one.media!.id !== order[3])), "2026"))).toEqual(order.filter(id => id !== order[3]))
    })

    it("draws older entries first more often, without shutting the new ones out", () => {
        const lists = planned(...Array.from({ length: 20 }, (_, i) => entry(i + 1, { createdAt: seconds(i < 10 ? "2018-01-01" : "2026-12-01") })))
        const winters = Array.from({ length: 200 }, (_, i) => String(2026 + i))
        // the ages are the same in every winter here: only the draw changes
        const old = winters.filter(winter => giftPool(planned(...lists[0].entries!.map(one => ({ ...one, createdAt: one.createdAt! + (Number(winter) - 2026) * 31_557_600 }))), winter)[0].mediaId <= 10).length
        expect(old).toBeGreaterThan(140)
        expect(old).toBeLessThan(200)
    })

    it("takes entries without a date along", () => {
        expect(ids(giftPool(planned(entry(1, { createdAt: 0 }), entry(2, { createdAt: undefined })), "2026"))).toHaveLength(2)
    })

    it("chooses from 500 entries in under 20 ms", () => {
        const lists = many(500)
        const from = performance.now()
        const view = giftView({ seasonId: "2026", state: null, anime: lists, manga: [] })
        const took = performance.now() - from
        expect(view.phase).toBe("wrapped")
        expect(took).toBeLessThan(20)
    })
})

describe("the package from landing to opening", () => {
    it("stays the same title while the list around it changes", () => {
        const first = wrapped(many(10))
        expect(first.landed).toBe(false)
        const state = giftLanded(null, "2026", first.gift)
        const later = wrapped(many(300), state)
        expect(later.gift.mediaId).toBe(first.gift.mediaId)
        expect(later.landed).toBe(true)
    })

    it("stays a manga when a planned anime comes along before it was opened", () => {
        const manga = planned(entry(501))
        const first = wrapped([], null, manga)
        expect(first.gift.kind).toBe("MANGA")
        const state = giftLanded(null, "2026", first.gift)
        expect(wrapped(planned(entry(1)), state, manga).gift.mediaId).toBe(501)
    })

    it("moves the next one up when the title leaves the list, without landing again", () => {
        const first = wrapped(many(5))
        const state = giftLanded(null, "2026", first.gift)
        const rest = planned(...many(5)[0].entries!.filter(one => one.media!.id !== first.gift.mediaId))
        const next = wrapped(rest, state)
        expect(next.gift.mediaId).toBe(ids(giftPool(rest, "2026"))[0])
        expect(next.landed).toBe(true)
        expect(giftLanded(state, "2026", next.gift).mediaId).toBe(next.gift.mediaId)
    })

    it("landing twice changes nothing", () => {
        const { gift } = wrapped(many(5))
        const state = giftLanded(null, "2026", gift)
        expect(giftLanded(state, "2026", gift)).toBe(state)
        expect(state).toEqual({ season: "2026", landed: true, dismissed: false, mediaId: gift.mediaId, kind: "ANIME", popular: false, openedAt: null, shown: [] })
    })

    it("stays open after the title was started, finished or taken off the list", () => {
        const { gift } = wrapped(many(5))
        const state = giftOpened(giftLanded(null, "2026", gift), "2026", gift, 1000)
        expect(state.openedAt).toBe(1000)
        const started = [{ status: "CURRENT" as const, entries: [entry(gift.mediaId, { status: "CURRENT", progress: 3 })] }]
        expect(giftView({ seasonId: "2026", state, anime: started, manga: undefined })).toMatchObject({ phase: "open", gift: { mediaId: gift.mediaId, media: { id: gift.mediaId } }, pool: null })
        expect(giftView({ seasonId: "2026", state, anime: [], manga: [] })).toMatchObject({ phase: "open", gift: { mediaId: gift.mediaId, media: null }, pool: [] })
    })

    it("does not show an opened title that was marked private since", () => {
        const { gift } = wrapped(many(5))
        const state = giftOpened(null, "2026", gift, 1000)
        expect(giftView({ seasonId: "2026", state, anime: planned(entry(gift.mediaId, { private: true })), manga: [] }).phase).toBe("none")
    })

    it("opening twice keeps the first time", () => {
        const { gift } = wrapped(many(5))
        const state = giftOpened(null, "2026", gift, 1000)
        expect(giftOpened(state, "2026", gift, 2000)).toBe(state)
    })

    it("swiped away it stays away this winter and comes back in the next", () => {
        const { gift } = wrapped(many(5))
        const state = giftDismissed(giftLanded(null, "2026", gift), "2026")
        expect(giftView({ seasonId: "2026", state, anime: many(5), manga: [] }).phase).toBe("none")
        expect(giftView({ seasonId: "2027", state, anime: many(5), manga: [] })).toMatchObject({ phase: "wrapped", landed: false })
        expect(giftDismissed(null, "2026").dismissed).toBe(true)
    })

    it("an old winter counts as empty, also in every step", () => {
        const { gift } = wrapped(many(5))
        const old: GiftState = { ...giftOpened(null, "2025", gift, 1), shown: [1, 2, 3], dismissed: true }
        expect(giftLanded(old, "2026", gift)).toEqual(giftLanded(null, "2026", gift))
        expect(giftOpened(old, "2026", gift, 5)).toEqual(giftOpened(null, "2026", gift, 5))
        expect(giftDismissed(old, "2026")).toEqual(giftDismissed(null, "2026"))
    })

    it("survives a broken stored value", () => {
        const broken = { season: "2026" } as GiftState
        expect(wrapped(many(5), broken).landed).toBe(false)
    })
})

describe("exchanging", () => {
    /** Opens and exchanges `times` times; the titles in the order they came */
    function run(lists: GiftList[], times: number): number[] {
        let state: GiftState | null = null
        const seen: number[] = []
        for (let i = 0; i < times; i++) {
            const view = wrapped(lists, state)
            seen.push(view.gift.mediaId)
            state = giftOpened(state, "2026", view.gift, i + 1)
            const next = nextGift(view.pool, state, "2026")
            if (next) state = giftExchanged(state, "2026", next)
        }
        return seen
    }

    it("never brings a title twice before all had their turn, then starts over without a repeat in a row", () => {
        const seen = run(many(6), 18)
        expect(new Set(seen.slice(0, 6)).size).toBe(6)
        expect(new Set(seen.slice(6, 12)).size).toBe(6)
        for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1])
    })

    it("is not possible with a single title", () => {
        const { gift, pool } = wrapped(many(1))
        const state = giftOpened(null, "2026", gift, 1)
        expect(nextGift(pool, state, "2026")).toBeNull()
        expect(canExchange(pool, state, "2026")).toBe(false)
        expect(canExchange(giftPool(many(2), "2026"), state, "2026")).toBe(true)
    })

    it("puts the new package there closed", () => {
        const lists = many(3)
        const { gift, pool } = wrapped(lists)
        const opened = giftOpened(null, "2026", gift, 1)
        const next = nextGift(pool, opened, "2026")!
        const state = giftExchanged(opened, "2026", next)
        expect(state).toMatchObject({ mediaId: next.mediaId, openedAt: null, landed: true, shown: [gift.mediaId] })
        expect(wrapped(lists, state).gift.mediaId).toBe(next.mediaId)
    })
})

describe("empty lists", () => {
    it("falls back to manga, waits for lists that are not loaded, and asks for a popular title when both are empty", () => {
        expect(giftView({ seasonId: "2026", state: null, anime: undefined, manga: undefined }).phase).toBe("loading")
        expect(giftView({ seasonId: "2026", state: null, anime: [], manga: undefined }).phase).toBe("loading")
        expect(giftView({ seasonId: "2026", state: null, anime: many(1), manga: undefined }).phase).toBe("wrapped")
        expect(wrapped([], null, many(1)).gift.kind).toBe("MANGA")
        expect(giftView({ seasonId: "2026", state: null, anime: [], manga: [] }).phase).toBe("popular")
        expect(giftView({ seasonId: "2026", state: null, anime: planned(entry(1, { progress: 2 })), manga: [{}] }).phase).toBe("popular")
    })

    it("a popular title is not on the lists, keeps the given order and stays until it is opened", () => {
        const lists: GiftList[] = [{ status: "COMPLETED", entries: [entry(1, { status: "COMPLETED" })] }]
        const pool = popularPool([media(1), media(2, { title: { english: "Hoshi Season 2" } }), media(7), media(3)], lists, [])
        expect(ids(pool)).toEqual([7, 3])
        expect(pool[0]).toMatchObject({ popular: true, createdAt: null, kind: "ANIME" })
        const state = giftLanded(null, "2026", pool[0])
        const view = wrapped(many(5).map(list => ({ ...list, entries: list.entries!.filter(one => one.media!.id !== 7) })), state)
        expect(view.gift).toMatchObject({ mediaId: 7, popular: true, media: null })
        expect(giftView({ seasonId: "2026", state: giftOpened(state, "2026", pool[0], 5), anime: [], manga: [] })).toMatchObject({ phase: "open", gift: { mediaId: 7, popular: true } })
    })

    it("a popular title the user added to the list since comes from the list", () => {
        const state = giftLanded(null, "2026", popularPool([media(1)], [], [])[0])
        expect(wrapped(many(1), state).gift).toMatchObject({ mediaId: 1, popular: false })
    })
})

describe("the notes that fall out", () => {
    it("are genre, year and episodes", () => {
        expect(giftHints(media(1, { genres: ["Drama", "Music"], seasonYear: 2019, episodes: 1 }))).toEqual([
            { type: "genre", genre: "Drama" }, { type: "year", year: 2019 }, { type: "episodes", count: 1 },
        ])
    })

    it("skip what is missing", () => {
        expect(giftHints(media(1, { genres: [], startDate: { year: 2001 } }))).toEqual([{ type: "year", year: 2001 }])
        expect(giftHints(media(1, { genres: undefined, seasonYear: 0, episodes: 0 }))).toEqual([])
        expect(giftHints(null)).toEqual([])
    })
})

describe("how long it waited", () => {
    it("counts days from 30 on and says nothing before", () => {
        const created = (day: string) => new Date(`${day}T23:30:00`).getTime() / 1000
        expect(giftWaiting(created("2024-03-17"), "2026-12-25")).toEqual({ since: created("2024-03-17") * 1000, days: 1013 })
        expect(giftWaiting(created("2026-11-24"), "2026-12-24").days).toBe(30)
        expect(giftWaiting(created("2026-11-25"), "2026-12-24")).toEqual({ since: created("2026-11-25") * 1000, days: null })
        expect(giftWaiting(created("2027-05-01"), "2026-12-24")).toEqual({ since: null, days: null })
        for (const none of [0, null, undefined, NaN]) expect(giftWaiting(none, "2026-12-24")).toEqual({ since: null, days: null })
    })
})

describe("favorites to pass on", () => {
    const rated = (...scores: number[]): GiftList[] => [{ status: "COMPLETED", entries: scores.map((score, i) => entry(i + 1, { status: "COMPLETED", progress: 12, score })) }]

    it("are the top quarter of the scores, and at least 8 of 10 (the lists count 0 to 100 in every format)", () => {
        expect(ids(favoritePool(rated(100, 95, 90, 85, 80, 70, 60, 50), "2026")).sort()).toEqual([1, 2])
        expect(favoritePool(rated(79, 70, 60, 50), "2026")).toEqual([])
        expect(ids(favoritePool(rated(80), "2026"))).toEqual([1])
        expect(ids(favoritePool(rated(90, 90, 90, 50), "2026")).sort()).toEqual([1, 2, 3])
    })

    it("need a score", () => {
        expect(favoritePool(rated(0, 0), "2026")).toEqual([])
        expect(ids(favoritePool(rated(90, 0, 0, 0), "2026"))).toEqual([1])
    })
})

describe("the stored state", () => {
    it("is empty at first and keeps what is set", () => {
        const store = createStore()
        expect(store.get(winterGiftAtom)).toBeNull()
        const state = giftDismissed(null, "2026")
        store.set(winterGiftAtom, state)
        expect(store.get(winterGiftAtom)).toEqual(state)
    })
})

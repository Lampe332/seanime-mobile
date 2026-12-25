import { describe, expect, it } from "vitest"
import { groupAverage, groupProgress, groupSeries, RELATIONS_PER_REQUEST, type SeriesEntry, type SeriesGroup, seriesLinks, seriesToAsk, settledRelations } from "./series-groups"

type Part = SeriesEntry & { media: NonNullable<SeriesEntry["media"]> }

function part(id: number, status: string, extra: { format?: string, year?: number, month?: number, score?: number, progress?: number, episodes?: number | null, next?: number } = {}): Part {
    return {
        status,
        score: extra.score ?? 0,
        progress: extra.progress ?? 0,
        media: {
            id,
            format: extra.format ?? "TV",
            episodes: extra.episodes === undefined ? 12 : extra.episodes,
            startDate: extra.year ? { year: extra.year, month: extra.month ?? 1, day: 1 } : null,
            nextAiringEpisode: extra.next ? { episode: extra.next } : null,
        },
    }
}

const rel = (pairs: Record<number, number[]>) => new Map(Object.entries(pairs).map(([id, links]) => [Number(id), links]))
const groups = <E extends SeriesEntry>(items: ReturnType<typeof groupSeries<E>>) => items.filter((item): item is SeriesGroup<E> => item.kind === "group")

describe("seriesLinks", () => {
    it("keeps sequel, prequel, parent and side story; drops spin-off, alternative, character and other", () => {
        expect(seriesLinks([
            { relationType: "SEQUEL", node: { id: 2 } },
            { relationType: "PREQUEL", node: { id: 3 } },
            { relationType: "PARENT", node: { id: 4 } },
            { relationType: "SIDE_STORY", node: { id: 5 } },
            { relationType: "SPIN_OFF", node: { id: 6 } },
            { relationType: "ALTERNATIVE", node: { id: 7 } },
            { relationType: "CHARACTER", node: { id: 8 } },
            { relationType: "OTHER", node: { id: 9 } },
            { relationType: "SEQUEL", node: { id: 2 } },
            null,
        ])).toEqual([2, 3, 4, 5])
        expect(seriesLinks(null)).toEqual([])
    })
})

describe("groupSeries", () => {
    it("joins a chain S1-S2-S3, parts by start date, named by the first TV part", () => {
        const s3 = part(3, "COMPLETED", { year: 2022 }), s1 = part(1, "COMPLETED", { year: 2018 }), s2 = part(2, "COMPLETED", { year: 2020 })
        // each season names only its sequel: the chain still joins
        const items = groupSeries([s3, s1, s2], rel({ 1: [2], 2: [3] }))
        expect(items).toHaveLength(1)
        const group = items[0] as SeriesGroup<Part>
        expect(group.parts.map(p => p.media.id)).toEqual([1, 2, 3])
        expect(group.head.media.id).toBe(1)
        expect(group.key).toBe("series-1")
        expect(group.status).toBe("COMPLETED")
    })

    it("joins a film as side story; the head stays the TV part even when the film came first", () => {
        const film = part(10, "COMPLETED", { format: "MOVIE", year: 2015 }), tv = part(11, "COMPLETED", { year: 2017 })
        const [group] = groups(groupSeries([film, tv], rel({ 10: [], 11: [10] })))
        expect(group.parts.map(p => p.media.id)).toEqual([10, 11])
        expect(group.head.media.id).toBe(11)
    })

    it("a series without a TV part is named by its earliest part", () => {
        const [group] = groups(groupSeries([part(21, "COMPLETED", { format: "OVA", year: 2012 }), part(20, "COMPLETED", { format: "MOVIE", year: 2010 })], rel({ 20: [21] })))
        expect(group.head.media.id).toBe(20)
    })

    it("keeps a spin-off apart (its relation never reaches the map)", () => {
        const main = part(30, "COMPLETED"), spin = part(31, "COMPLETED")
        const relations = rel({ 30: seriesLinks([{ relationType: "SPIN_OFF", node: { id: 31 } }]), 31: seriesLinks([{ relationType: "SPIN_OFF", node: { id: 30 } }]) })
        expect(groupSeries([main, spin], relations).map(item => item.kind)).toEqual(["single", "single"])
    })

    it("a title not in the lists does not bridge: S1 and S3 without S2 stay apart, unless AniList relates them directly", () => {
        const s1 = part(1, "COMPLETED", { year: 2018 }), s3 = part(3, "COMPLETED", { year: 2022 })
        expect(groupSeries([s1, s3], rel({ 1: [2], 3: [2] })).map(item => item.kind)).toEqual(["single", "single"])
        expect(groups(groupSeries([s1, s3], rel({ 1: [2, 3] })))).toHaveLength(1)
    })

    const frieren = rel({ 1: [2], 2: [1, 3], 3: [2] })
    const shape = (items: ReturnType<typeof groupSeries<Part>>) =>
        items.map(item => [item.status, item.kind === "group" ? item.parts.map(p => p.media.id) : item.entry.media.id])

    it("groups only within a status: S1 and S2 completed share a card there, S3 stands alone in its own list", () => {
        for (const status of ["PLANNING", "CURRENT", "REPEATING", "PAUSED", "DROPPED"]) {
            const items = groupSeries([part(3, status, { year: 2026 }), part(1, "COMPLETED", { year: 2023 }), part(2, "COMPLETED", { year: 2025 })], frieren)
            expect(shape(items)).toEqual([[status, 3], ["COMPLETED", [1, 2]]])
        }
    })

    it("keeps watching and rewatching apart, they are two lists", () => {
        expect(shape(groupSeries([part(1, "REPEATING"), part(2, "CURRENT")], rel({ 1: [2] })))).toEqual([["REPEATING", 1], ["CURRENT", 2]])
    })

    it("parts joined only through a part of another status stay one group", () => {
        const items = groupSeries([part(1, "COMPLETED", { year: 2018 }), part(2, "DROPPED", { year: 2020 }), part(3, "COMPLETED", { year: 2022 })], frieren)
        expect(shape(items)).toEqual([["COMPLETED", [1, 3]], ["DROPPED", 2]])
    })

    it("a listed part hidden by a search or filter still joins the others, but is no part itself", () => {
        const s1 = part(1, "COMPLETED", { year: 2018 }), s2 = part(2, "DROPPED", { year: 2020 }), s3 = part(3, "COMPLETED", { year: 2022 })
        expect(shape(groupSeries([s1, s3], frieren, [s1, s2, s3]))).toEqual([["COMPLETED", [1, 3]]])
        expect(shape(groupSeries([s3], frieren, [s1, s2, s3]))).toEqual([["COMPLETED", 3]])
    })

    it("a series with groups in two lists has a head, a key, an average and a progress per group", () => {
        const items = groups(groupSeries([
            part(1, "COMPLETED", { year: 2018, score: 80, progress: 12 }), part(2, "COMPLETED", { year: 2019, score: 60, progress: 12 }),
            part(3, "PLANNING", { year: 2020, score: 10 }), part(4, "PLANNING", { year: 2021 }),
        ], rel({ 1: [2], 2: [3], 3: [4] })))
        expect(items.map(item => [item.key, item.head.media.id, item.status])).toEqual([["series-1", 1, "COMPLETED"], ["series-3", 3, "PLANNING"]])
        expect(groupAverage(items[0].parts)).toBe(70)
        expect(groupProgress(items[0].parts)).toEqual({ watched: 24, released: 24, total: 24 })
        expect(groupProgress(items[1].parts).watched).toBe(0)
    })

    it("places a group where its first part stood and keeps the other entries in order", () => {
        const a = part(1, "COMPLETED"), b = part(2, "CURRENT"), lone = part(9, "CURRENT"), c = part(3, "CURRENT")
        const items = groupSeries([a, lone, c, b], rel({ 1: [3], 3: [2] }))
        expect(items.map(item => item.key)).toEqual(["entry-1", "entry-9", "series-2"])
    })

    it("leaves single entries single and counts a title in two lists once", () => {
        const entries = [part(1, "CURRENT"), part(2, "CURRENT"), part(1, "CURRENT")]
        expect(groupSeries(entries, rel({})).map(item => item.key)).toEqual(["entry-1", "entry-2"])
        expect(groups(groupSeries(entries, rel({ 1: [2] })))[0].parts).toHaveLength(2)
    })
})

describe("groupAverage", () => {
    const parts = [part(1, "COMPLETED", { score: 80 }), part(2, "COMPLETED", { score: 60 }), part(3, "COMPLETED", { score: 90 })]

    it("averages the scored parts", () => {
        expect(groupAverage(parts)).toBeCloseTo(76.667, 2)
    })

    it("leaves out the parts the user took out", () => {
        expect(groupAverage(parts, new Set([3]))).toBe(70)
        expect(groupAverage(parts, [2, 3])).toBe(80)
        expect(groupAverage(parts, [1, 2, 3])).toBeNull()
    })

    it("ignores parts without a score", () => {
        expect(groupAverage([...parts, part(4, "PLANNING"), { ...part(5, "CURRENT"), score: null }])).toBeCloseTo(76.667, 2)
        expect(groupAverage([part(4, "PLANNING"), part(5, "CURRENT")])).toBeNull()
    })
})

describe("groupProgress", () => {
    it("sums seen, released and total episodes", () => {
        expect(groupProgress([part(1, "COMPLETED", { progress: 12 }), part(2, "CURRENT", { progress: 5, episodes: 24, next: 8 })]))
            .toEqual({ watched: 17, released: 19, total: 36 })
    })

    it("has no total while a part's count is unknown and counts what was seen as out", () => {
        expect(groupProgress([part(1, "COMPLETED", { progress: 12 }), part(2, "CURRENT", { progress: 30, episodes: null })]))
            .toEqual({ watched: 42, released: 42, total: null })
    })
})

describe("settledRelations", () => {
    const listed = [part(1, "COMPLETED", { year: 2020 }), part(2, "COMPLETED", { year: 2021 }), part(3, "COMPLETED", { year: 2022 })]
    const answered = (links: Record<number, number[]>) => (id: number) => links[id]

    it("keeps the known groups while a new title's relations are asked, and leaves that title on its own", () => {
        // 2 already names the new title 3
        const waiting = settledRelations([1, 2, 3], answered({ 1: [2], 2: [1, 3] }))
        const items = groupSeries(listed, waiting!)
        expect(items.map(item => item.key)).toEqual(["series-1", "entry-3"])
        expect(groups(items)[0].parts.map(entry => entry.media.id)).toEqual([1, 2])
    })

    it("joins the new title once it is answered", () => {
        const items = groupSeries(listed, settledRelations([1, 2, 3], answered({ 1: [2], 2: [1, 3], 3: [2] }))!)
        expect(groups(items)[0].parts.map(entry => entry.media.id)).toEqual([1, 2, 3])
    })

    it("waits with the groups while more than one request is open (the first fill)", () => {
        const ids = Array.from({ length: RELATIONS_PER_REQUEST + 2 }, (_, at) => at + 1)
        expect(settledRelations(ids, answered({ 1: [2] }))).toBeNull()
        expect(settledRelations(ids, answered({ 1: [2], 2: [1] }))).not.toBeNull()
    })
})

describe("seriesToAsk", () => {
    const at = 1_000_000
    const state = (tries: number) => ({ known: new Set([1]), asking: new Set([2]), failed: new Map([[3, { at, tries }]]) })

    it("asks new titles only: not the known, the ones being asked or the ones that just failed", () => {
        expect(seriesToAsk([1, 2, 3, 4], state(1), at + 1000)).toEqual([4])
    })

    it("asks a failed title again after a wait that grows with each try, up to half an hour", () => {
        expect(seriesToAsk([3], state(1), at + 30_000)).toEqual([3])
        expect(seriesToAsk([3], state(3), at + 119_000)).toEqual([])
        expect(seriesToAsk([3], state(3), at + 120_000)).toEqual([3])
        expect(seriesToAsk([3], state(50), at + 29 * 60_000)).toEqual([])
        expect(seriesToAsk([3], state(50), at + 30 * 60_000)).toEqual([3])
    })

    it("asks failed titles at once when the phone is back online", () => {
        expect(seriesToAsk([1, 2, 3], state(5), at + 1000, true)).toEqual([3])
    })
})

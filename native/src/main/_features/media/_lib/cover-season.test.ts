import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { BadgeMedia } from "./cover-badges"

const { anilist, app } = vi.hoisted(() => ({ anilist: vi.fn(), app: { change: (_state: string) => undefined as void } }))
vi.mock("@/lib/airing/anilist-public", () => ({ anilist }))
vi.mock("react-native", () => ({ AppState: { addEventListener: (_event: string, listener: (state: string) => void) => { app.change = listener } } }))

const KEY = "sea-cover-chain"

function anime(id: number, prequel: number | null, title = `Title ${id}`): BadgeMedia {
    return { id, format: "TV", episodes: 12, title: { romaji: title, english: title },
        relations: { edges: prequel === null ? [] : [{ relationType: "PREQUEL", node: { id: prequel, type: "ANIME", format: "TV" } }] } } as BadgeMedia
}

/** AniList with these anime; what it does not have is left out of the answer */
function serve(...all: BadgeMedia[]) {
    anilist.mockImplementation((_query: string, { ids }: { ids: number[] }) => Promise.resolve({ Page: { media: all.filter(one => ids.includes(one.id)) } }))
}

async function load() {
    vi.resetModules()
    const { localStore } = await import("@/lib/storage")
    localStore.removeItem(KEY)
    return { ...await import("./cover-season"), localStore }
}

const asked = () => anilist.mock.calls.map(call => (call[1] as { ids: number[] }).ids)

beforeEach(() => {
    vi.useFakeTimers()
    anilist.mockReset()
})
afterEach(() => vi.useRealTimers())

describe("the season tab of the covers", () => {
    it("follows a chain link by link and ends at the season", async () => {
        serve(anime(2, 1), anime(1, null))
        const { coverSource } = await load()
        const source = coverSource(anime(3, 2), true)
        const changed = vi.fn()
        source.subscribe(changed)
        await vi.advanceTimersByTimeAsync(4500)
        expect(asked()).toEqual([[2], [1]])
        expect(source.read()).toBe("S3")
        expect(changed).toHaveBeenCalledTimes(2)
    })

    it("keeps the tab of a card another card's answer does not concern", async () => {
        serve(anime(11, null))
        const { coverSource } = await load()
        const bystander = coverSource(anime(5, null), true)
        const before = bystander.read()
        bystander.subscribe(() => undefined)
        const other = coverSource(anime(12, 11), true)
        other.subscribe(() => undefined)
        await vi.advanceTimersByTimeAsync(3000)
        expect(other.read()).toBe("S2")
        expect(bystander.read()).toBe(before)
    })

    it("asks nothing and shows nothing when it is off", async () => {
        const { coverSource } = await load()
        const source = coverSource(anime(3, 2), false)
        source.subscribe(() => undefined)
        await vi.advanceTimersByTimeAsync(3000)
        expect(source.read()).toBeNull()
        expect(anilist).not.toHaveBeenCalled()
    })

    it("tells the cards nothing after a failed request, and does not ask again", async () => {
        anilist.mockRejectedValue(new Error("offline"))
        const { coverSource, localStore } = await load()
        const source = coverSource(anime(3, 2), true)
        const before = source.read(), changed = vi.fn()
        source.subscribe(changed)
        await vi.advanceTimersByTimeAsync(20000)
        expect(anilist).toHaveBeenCalledTimes(1)
        expect(changed).not.toHaveBeenCalled()
        expect(source.read()).toBe(before)
        expect(localStore.getItem(KEY)).toBeNull()
    })

    it("asks again some minutes after a failed request (started without network)", async () => {
        anilist.mockRejectedValue(new Error("offline"))
        const { coverSource } = await load()
        coverSource(anime(3, 2), true).subscribe(() => undefined)
        await vi.advanceTimersByTimeAsync(6 * 60_000)
        serve(anime(2, 1), anime(1, null))
        const later = coverSource(anime(3, 2), true)
        later.subscribe(() => undefined)
        await vi.advanceTimersByTimeAsync(4500)
        expect(later.read()).toBe("S3")
    })

    it("writes the chain once the answers pause", async () => {
        serve(anime(2, 1), anime(1, null))
        const { coverSource, localStore } = await load()
        const write = vi.spyOn(localStore, "setItem")
        coverSource(anime(3, 2), true).subscribe(() => undefined)
        await vi.advanceTimersByTimeAsync(4500)
        expect(write).not.toHaveBeenCalled()
        await vi.advanceTimersByTimeAsync(5000)
        expect(write).toHaveBeenCalledTimes(1)
        expect((JSON.parse(localStore.getItem(KEY)!) as { media: { id: number } }[]).map(one => one.media.id)).toEqual([2, 1])
        write.mockRestore()
    })

    it("writes at once when the app leaves the screen", async () => {
        serve(anime(2, null))
        const { coverSource, localStore } = await load()
        coverSource(anime(3, 2), true).subscribe(() => undefined)
        await vi.advanceTimersByTimeAsync(1000)
        expect(localStore.getItem(KEY)).toBeNull()
        app.change("background")
        expect(localStore.getItem(KEY)).toContain("\"id\":2")
    })

    it("keeps the newest 2000 anime on the device", async () => {
        serve(anime(9001, null))
        const { coverSource, localStore } = await load()
        localStore.setItem(KEY, JSON.stringify(Array.from({ length: 2000 }, (_, i) => ({ media: anime(i + 1, null), at: Date.now() }))))
        coverSource(anime(9002, 9001), true).subscribe(() => undefined)
        await vi.advanceTimersByTimeAsync(1000)
        app.change("background")
        const ids = (JSON.parse(localStore.getItem(KEY)!) as { media: { id: number } }[]).map(one => one.media.id)
        expect(ids).toHaveLength(2000)
        expect([ids[0], ids.at(-1)]).toEqual([2, 9001])
    })
})

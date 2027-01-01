import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createStartOrder, LONGEST_START_WAIT_MS } from "./start-order"

const LIBRARY = "GET /api/v1/library/collection"
const PLAYLISTS = "GET /api/v1/playlists"
const LISTS = "GET /api/v1/anilist/collection"

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

function started(inFront = () => true) {
    const order = createStartOrder(inFront)
    const ran: string[] = []
    const ask = (what: string) => {
        const turn = order.turnOf(what)
        if (turn) void turn.then(() => ran.push(what))
        else ran.push(what)
    }
    return { order, ran, ask }
}

describe("order of the requests at the start", () => {
    it("lets what Home shows run and the rest wait until the library is answered", async () => {
        const { order, ran, ask } = started()
        for (const what of [PLAYLISTS, "GET /api/v1/status", LISTS, LIBRARY, "GET /api/v1/status/home-items"]) ask(what)
        expect(ran).toEqual(["GET /api/v1/status", LIBRARY, "GET /api/v1/status/home-items"])
        order.ended("GET /api/v1/status")
        await vi.advanceTimersByTimeAsync(100)
        expect(ran).toHaveLength(3)
        order.ended(LIBRARY)
        await vi.advanceTimersByTimeAsync(0)
        expect(ran.slice(3)).toEqual([PLAYLISTS, LISTS])
        expect(order.turnOf(PLAYLISTS)).toBeNull()
        expect(vi.getTimerCount()).toBe(0)
    })

    it("only reading waits, a change never", () => {
        expect(started().order.turnOf("POST /api/v1/anilist/collection")).toBeNull()
    })

    it("ends the wait after its longest time without the library", async () => {
        const { ran, ask } = started()
        ask(PLAYLISTS)
        await vi.advanceTimersByTimeAsync(LONGEST_START_WAIT_MS - 1)
        expect(ran).toEqual([])
        await vi.advanceTimersByTimeAsync(1)
        expect(ran).toEqual([PLAYLISTS])
    })

    it("a title's page ends the wait: it needs its sources", async () => {
        const { ran, ask } = started()
        ask("GET /api/v1/extensions/list/onlinestream-provider")
        ask("GET /api/v1/library/anime-entry/21")
        await vi.advanceTimersByTimeAsync(0)
        expect(ran).toHaveLength(2)
    })

    it("nothing waits while the app is behind, its timers stand still", () => {
        expect(started(() => false).order.turnOf(PLAYLISTS)).toBeNull()
    })
})

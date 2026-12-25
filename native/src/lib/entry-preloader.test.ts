import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const request = vi.hoisted(() => vi.fn())
vi.mock("@/api/client/requests", () => ({ buildSeaQuery: request }))

let preloader: typeof import("./entry-preloader")
let enabled = true
beforeEach(async () => {
    vi.useFakeTimers({ now: 1_000_000 })
    vi.resetModules()
    request.mockReset().mockResolvedValue({})
    enabled = true
    preloader = await import("./entry-preloader")
})
afterEach(() => { vi.useRealTimers() })
const start = () => preloader.initEntryPreloader(new QueryClient(), () => "secret", () => enabled)

it("reads the entry out of a link", () => {
    const { entryOfHref } = preloader
    expect(entryOfHref("/entry?id=1#x")).toEqual({ type: "anime", id: "1" })
    expect(entryOfHref("/manga/entry/?a=b&id=2")).toEqual({ type: "manga", id: "2" })
    for (const href of ["https://x.y/entry?id=1", "/entry", "/search?id=1", "", null]) expect(entryOfHref(href)).toBeNull()
})

it("loads once and reports how long the data stays fresh", async () => {
    preloader.preloadMediaEntry("/entry?id=1")
    start()
    preloader.preloadMediaEntry("/entry?id=1")
    preloader.preloadMediaEntry("/entry?id=1")
    await vi.advanceTimersByTimeAsync(4_000)
    preloader.preloadMediaEntry("/entry?id=1")
    await vi.advanceTimersByTimeAsync(0)
    expect(request).toHaveBeenCalledOnce()
    expect(request.mock.calls[0][0]).toMatchObject({ endpoint: expect.stringMatching(/anime-entry\/1$/), method: "GET", password: "secret" })
    expect(preloader.getEntryPreloadStaleTime("anime", 1)).toBeGreaterThan(5_900)
    expect(preloader.getEntryPreloadStaleTime("manga", 1)).toBe(0)
    expect(preloader.getEntryPreloadStaleTime("anime", 0)).toBe(0)
})

it("keeps to the budget: ten at once, one more every 6 s, the oldest beyond 24 dropped", async () => {
    start()
    for (let id = 1; id <= 30; id++) preloader.preloadMediaEntry(`/entry?id=${id}`)
    await vi.advanceTimersByTimeAsync(100)
    expect(request).toHaveBeenCalledTimes(10)
    expect(request.mock.calls[0][0].endpoint).toMatch(/\/7$/)
    await vi.advanceTimersByTimeAsync(6_000)
    expect(request).toHaveBeenCalledTimes(11)
    enabled = false
    await vi.advanceTimersByTimeAsync(60_000)
    expect(request).toHaveBeenCalledTimes(11)
})

it("a failure is not warm and does not stop the others", async () => {
    start()
    request.mockRejectedValueOnce(new Error("no"))
    preloader.preloadMediaEntry("/entry?id=1")
    preloader.preloadMediaEntry("/entry?id=2")
    await vi.advanceTimersByTimeAsync(100)
    expect(preloader.getEntryPreloadStaleTime("anime", 1)).toBe(0)
    expect(preloader.getEntryPreloadStaleTime("anime", 2)).toBeGreaterThan(0)
})

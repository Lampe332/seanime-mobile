import { describe, expect, it } from "vitest"
import {
    EMPTY_BROWSE,
    appendPage,
    browseHref,
    browseParams,
    browseTabs,
    canLoadMore,
    entryHref,
    failPage,
    hitsOf,
    nearEnd,
    startPage,
    tabForProvider,
    withMappedSource,
} from "./source-browse"

const hit = (id: string) => ({ id, title: `Title ${id}` })

describe("browse tabs per source kind", () => {
    it("gives APK sources popular, latest and search", () => {
        expect(browseTabs({ apk: true, latestUnsupported: false })).toEqual(["popular", "latest", "search"])
    })
    it("drops latest once the source answers unsupported", () => {
        expect(browseTabs({ apk: true, latestUnsupported: true })).toEqual(["popular", "search"])
    })
    it("gives Seanime extensions only search", () => {
        expect(browseTabs({ apk: false, latestUnsupported: false })).toEqual(["search"])
    })
})

describe("a source without a latest list", () => {
    it("keeps the open tab on a source that may have one", () => {
        expect(tabForProvider("latest", "b", ["a"])).toBe("latest")
        expect(tabForProvider("popular", "a", ["a"])).toBe("popular")
        expect(tabForProvider("search", "a", ["a"])).toBe("search")
    })
    it("opens popular when the chosen source has none", () => {
        expect(tabForProvider("latest", "a", ["a"])).toBe("popular")
    })
})

describe("page loading", () => {
    it("replaces on page 1 and appends later pages without duplicates", () => {
        const first = appendPage(startPage(EMPTY_BROWSE), 1, [hit("a"), hit("b")], true)
        expect(first.hits.map(h => h.id)).toEqual(["a", "b"])
        expect(canLoadMore(first)).toBe(true)
        const second = appendPage(startPage(first), 2, [hit("b"), hit("c")], true)
        expect(second.hits.map(h => h.id)).toEqual(["a", "b", "c"])
        expect(second.page).toBe(2)
        const again = appendPage(second, 1, [hit("z")], false)
        expect(again.hits.map(h => h.id)).toEqual(["z"])
        expect(canLoadMore(again)).toBe(false)
    })
    it("stops when a later page brings nothing new", () => {
        const first = appendPage(EMPTY_BROWSE, 1, [hit("a")], true)
        expect(appendPage(first, 2, [hit("a")], true).hasNext).toBe(false)
    })
    it("does not load while loading or after an error", () => {
        expect(canLoadMore(startPage(EMPTY_BROWSE))).toBe(false)
        const failed = failPage(EMPTY_BROWSE, "boom")
        expect(failed.error).toBe("boom")
        expect(canLoadMore(failed)).toBe(false)
        expect(canLoadMore(EMPTY_BROWSE)).toBe(true)
    })
    it("asks for the next page near the end of the grid", () => {
        expect(nearEnd(0, 800, 3000)).toBe(false)
        expect(nearEnd(1700, 800, 3000)).toBe(true)
        expect(nearEnd(0, 800, 0)).toBe(false)
    })
    it("normalizes search answers, anime ones without image", () => {
        expect(hitsOf([{ id: "1", title: "A", image: "" }, { id: "1", title: "A" }, { id: "", title: "x" }, { id: "2", title: "B", image: "u", year: 2020 }]))
            .toEqual([{ id: "1", title: "A", image: undefined, imageHeaders: undefined, year: undefined }, { id: "2", title: "B", image: "u", imageHeaders: undefined, year: 2020 }])
    })
})

describe("mapping is remembered and used", () => {
    it("stores the source for the media so the entry page opens on it", () => {
        expect(withMappedSource("manga", { "5": "other" }, 7, "apk-manga-1")).toEqual({ "5": "other", "7": "apk-manga-1" })
        const anime = withMappedSource("anime", {}, 21, "apk-123")
        expect(anime["21"]).toBe("apk-123")
    })
    it("opens the anime page on the stream tab and the manga page directly", () => {
        expect(entryHref("anime", 21)).toBe("/entry?id=21&tab=onlinestream")
        expect(entryHref("manga", 30)).toBe("/manga/entry?id=30")
    })
    it("round-trips the route params", () => {
        const href = browseHref({ provider: "apk-1", kind: "anime", apk: true, name: "Src & Co", options: [{ provider: "apk-1", name: "EN" }, { provider: "apk-2", name: "DE" }] })
        const query = Object.fromEntries(new URLSearchParams(href.split("?")[1]))
        const params = browseParams(query)
        expect(params).toEqual({ provider: "apk-1", kind: "anime", apk: true, name: "Src & Co", options: [{ provider: "apk-1", name: "EN" }, { provider: "apk-2", name: "DE" }] })
        expect(browseParams({ provider: "x", options: "{bad" })).toMatchObject({ kind: "anime", apk: false, name: "x", options: [] })
    })
})

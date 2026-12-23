import { describe, expect, it } from "vitest"
import { listRowState, mediaPage } from "./media-page"

const idle = { isError: false, isFetching: false }

describe("mediaPage", () => {
    it("gives the titles without null entries", () => {
        expect(mediaPage({ Page: { media: [{ id: 1 }, null, { id: 2 }] } })).toEqual([{ id: 1 }, { id: 2 }])
    })

    it("gives no titles for a whole answer without media (the core leaves empty lists out)", () => {
        expect(mediaPage({ Page: {} })).toEqual([])
        expect(mediaPage({ Page: { media: null } })).toEqual([])
    })

    it("calls a null answer or one without a Page broken", () => {
        expect(mediaPage(null)).toBeUndefined()
        expect(mediaPage(undefined)).toBeUndefined()
        expect(mediaPage({})).toBeUndefined()
        expect(mediaPage({ Page: null })).toBeUndefined()
    })
})

describe("listRowState", () => {
    it("loads until the first answer", () => {
        expect(listRowState({ data: undefined, ...idle }, undefined)).toBe("loading")
        expect(listRowState({ data: undefined, isError: true, isFetching: true }, undefined)).toBe("loading")
    })

    it("shows an error, not an empty row, when the request failed", () => {
        expect(listRowState({ data: undefined, isError: true, isFetching: false }, undefined)).toBe("error")
    })

    it("shows an error, not an empty row, when the answer is broken", () => {
        const data = null
        expect(listRowState({ data, ...idle }, mediaPage(data))).toBe("error")
        expect(listRowState({ data: {}, ...idle }, mediaPage({}))).toBe("error")
        // Reload asked again: bones while it loads
        expect(listRowState({ data, isError: false, isFetching: true }, mediaPage(data))).toBe("loading")
    })

    it("is empty only for a whole answer without titles", () => {
        const data = { Page: {} }
        expect(listRowState({ data, ...idle }, mediaPage(data))).toBe("empty")
    })

    it("shows the titles", () => {
        const data = { Page: { media: [{ id: 1 }] } }
        expect(listRowState({ data, ...idle }, mediaPage(data))).toBe("items")
    })
})

describe("mediaPage", () => {
    it("puts titles without a cover last, else AniList's order", () => {
        const cover = (large?: string) => ({ coverImage: { large } })
        const none = "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/default.jpg"
        const media = [{ id: 1, ...cover(none) }, { id: 2, ...cover("https://x/bx2.jpg") }, { id: 3 }, { id: 4, ...cover(none) }, { id: 5, ...cover("https://x/default-hero.jpg") }]
        expect(mediaPage<{ id: number }>({ Page: { media } } as never)?.map(m => m.id)).toEqual([2, 3, 5, 1, 4])
    })
})

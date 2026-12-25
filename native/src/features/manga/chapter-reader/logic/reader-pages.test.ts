import { buildPaginationMap, mapIndexForPage } from "@/features/manga/logic/chapter-reader"
import { MangaReadingMode } from "@/features/manga/logic/manga-chapter-reader.atoms"
import { describe, expect, it } from "vitest"
import { mountedPages, sharpFactor } from "./reader-pages"

const pages = (count: number) => Array.from({ length: count }, (_, index) => ({ index }))

describe("mountedPages", () => {
    it("keeps the current page and only the next one", () => {
        const map = buildPaginationMap(pages(5), null, MangaReadingMode.PAGED, 0)
        expect(mountedPages(map, 1)).toEqual({ current: [1], ahead: [2] })
    })

    it("has nothing ahead on the last page and before the map is built", () => {
        const map = buildPaginationMap(pages(3), null, MangaReadingMode.PAGED, 0)
        expect(mountedPages(map, 2)).toEqual({ current: [2], ahead: [] })
        expect(mountedPages({}, 0)).toEqual({ current: [], ahead: [] })
    })

    it("keeps the next pair in double page mode, and what was ahead is what turning shows", () => {
        const map = buildPaginationMap(pages(6), null, MangaReadingMode.DOUBLE_PAGE, 0)
        expect(mountedPages(map, 0)).toEqual({ current: [0, 1], ahead: [2, 3] })
        expect(mountedPages(map, 1).current).toEqual(mountedPages(map, 0).ahead)
    })

    it("a spread found while still ahead leaves the current step as it is", () => {
        const before = buildPaginationMap(pages(6), null, MangaReadingMode.DOUBLE_PAGE, 0)
        const after = buildPaginationMap(pages(6), null, MangaReadingMode.DOUBLE_PAGE, 0, { 3: { width: 2000, height: 1400 } })
        const step = mapIndexForPage(before, 0)
        expect(mapIndexForPage(after, 0)).toBe(step)
        expect(mountedPages(after, step)).toEqual({ current: [0, 1], ahead: [2] })
    })
})

describe("sharpFactor", () => {
    it("doubles a page on a phone", () => {
        expect(sharpFactor(328, 466, 3)).toBe(2)
    })

    it("stays within the memory limit on a large page", () => {
        const factor = sharpFactor(1200, 1704, 2)
        expect(factor).toBeLessThan(2)
        expect(1200 * 1704 * 4 * factor * factor).toBeLessThanOrEqual(16_000_001)
    })

    it("leaves a page alone that is too large already or has no size", () => {
        expect(sharpFactor(1200, 12000, 2)).toBe(1)
        expect(sharpFactor(0, 0, 3)).toBe(1)
    })
})

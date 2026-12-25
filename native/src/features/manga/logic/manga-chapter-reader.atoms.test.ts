import { describe, expect, it } from "vitest"
import { cleanupMangaResumeLocations, MANGA_READER_RESUME_MAX_AGE_MS } from "./manga-chapter-reader.atoms"

const place = (updatedAt: number, change: object = {}) => ({ chapterId: "c", provider: "p", pageIndex: 0, updatedAt, ...change })

describe("cleanupMangaResumeLocations", () => {
    it("returns the same object when nothing has to go", () => {
        const places = { 1: place(Date.now()) }
        expect(cleanupMangaResumeLocations(places)).toBe(places)
    })

    it("drops old and broken places", () => {
        const now = Date.now()
        const places = {
            1: place(now),
            2: place(now - MANGA_READER_RESUME_MAX_AGE_MS - 1000),
            3: place(now, { pageIndex: -1 }),
            4: place(now, { chapterId: "" }),
        }
        expect(Object.keys(cleanupMangaResumeLocations(places))).toEqual(["1"])
    })

    it("keeps the 250 newest", () => {
        const now = Date.now()
        const kept = cleanupMangaResumeLocations(Object.fromEntries(Array.from({ length: 260 }, (_, i) => [`m${i}`, place(now - i * 1000)])))
        expect(Object.keys(kept)).toHaveLength(250)
        expect(kept.m249).toBeDefined()
        expect(kept.m250).toBeUndefined()
    })
})

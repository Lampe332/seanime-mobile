import { beforeEach, describe, expect, it, vi } from "vitest"

import { storage } from "@/lib/storage"
import { checkNewChapters, readChapterFeed } from "./chapter-check"

const phone = vi.hoisted(() => ({ posted: [] as string[], fail: null as (() => void) | null }))
const manga = vi.hoisted(() => ({ provider: "a", chapters: {} as Record<string, number[]> }))
vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("expo-notifications", () => ({
    AndroidImportance: { DEFAULT: 3 },
    getPermissionsAsync: async () => ({ granted: true }),
    setNotificationChannelAsync: async () => null,
    scheduleNotificationAsync: async ({ content }: { content: { title: string } }) => {
        phone.fail?.()
        phone.posted.push(content.title)
    },
}))
vi.mock("@/api/client/requests", () => ({
    buildSeaQuery: async ({ endpoint, data }: { endpoint: string, data?: { provider: string } }) => {
        if (endpoint.endsWith("/collection")) return { lists: [{ status: "CURRENT", entries: [{ mediaId: 5, media: { status: "RELEASING", title: { userPreferred: "Test" } } }] }] }
        if (endpoint.endsWith("/preferences")) return { entries: { 5: { provider: manga.provider } } }
        if (endpoint.endsWith("/manga-provider")) return [{ id: "a" }, { id: "b" }]
        if (endpoint.endsWith("/chapters")) return { chapters: manga.chapters[data!.provider].map(chapter => ({ chapter: String(chapter) })) }
        return {}
    },
}))

const KNOWN_KEY = "seanime-mobile-chapter-known"
const check = () => checkNewChapters({ max: 5, minAgeMs: 0, notify: true })

describe("new chapters", () => {
    beforeEach(() => {
        storage.clearAll()
        phone.posted = []
        phone.fail = null
        manga.provider = "a"
        manga.chapters = { a: [9, 10], b: [50, 60] }
    })

    it("are announced once", async () => {
        await check()
        manga.chapters.a.push(11)
        expect(await check()).toBe(1)
        expect(await check()).toBe(0)
        expect(phone.posted).toHaveLength(1)
        expect(readChapterFeed().map(item => item.number)).toEqual([11])
    })

    it("are not made up by another source that counts higher, and are found there afterwards", async () => {
        await check()
        manga.provider = "b"
        expect(await check()).toBe(0)
        expect(phone.posted).toEqual([])
        manga.chapters.b.push(61)
        expect(await check()).toBe(1)
        // back to the one that counts lower
        manga.provider = "a"
        expect(await check()).toBe(0)
        manga.chapters.a.push(11)
        expect(await check()).toBe(1)
        expect(phone.posted).toHaveLength(2)
    })

    it("keep the number known before the source was kept", async () => {
        storage.set(KNOWN_KEY, JSON.stringify({ 5: 9 }))
        expect(await check()).toBe(1)
        expect(phone.posted).toHaveLength(1)
    })

    it("are in the feed before they are announced and count as known only after it", async () => {
        await check()
        manga.chapters.a.push(11)
        let feed: number[] = []
        phone.fail = () => {
            feed = readChapterFeed().map(item => item.number)
            throw new Error("stopped")
        }
        await check()
        expect(feed).toEqual([11])
        phone.fail = null
        await check()
        await check()
        expect(phone.posted).toHaveLength(1)
        expect(readChapterFeed().map(item => item.number)).toEqual([11])
    })
})

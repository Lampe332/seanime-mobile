import type { AL_BaseManga } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { chapterDownloadState, groupMangaDownloads, mangaDownloadChapterItems, mangaDownloadRows, mangaNextDelay, mangaQueueCounts, readyChapters } from "./manga-downloads"

const manga = (id: number, title: string) => ({ id, title: { userPreferred: title } }) as AL_BaseManga

describe("manga chapter downloads", () => {
    it("shows a failed chapter as failed, not as queued", () => {
        const data = { downloaded: { src: [{ chapterId: "a", chapterNumber: "1" }] }, queued: { src: [{ chapterId: "b", chapterNumber: "2" }, { chapterId: "c", chapterNumber: "3" }] },
            errored: { src: [{ chapterId: "b", chapterNumber: "2" }] } }
        expect(chapterDownloadState(data, "src", "a")).toBe("downloaded")
        expect(chapterDownloadState(data, "src", "b")).toBe("errored")
        expect(chapterDownloadState(data, "src", "c")).toBe("queued")
        expect(chapterDownloadState(data, "src", "d")).toBe("none")
        expect(chapterDownloadState(data, "other", "b")).toBe("none")
        // a Go server sends no `errored`: queued stays queued
        expect(chapterDownloadState({ downloaded: {}, queued: { src: [{ chapterId: "b", chapterNumber: "2" }] } }, "src", "b")).toBe("queued")
        expect(chapterDownloadState(undefined, "src", "b")).toBe("none")
    })

    it("counts failed chapters apart from loading and pending ones", () => {
        expect(mangaQueueCounts([{ status: "errored" }])).toEqual({ total: 1, loading: 0, failed: 1, pending: 0 })
        expect(mangaQueueCounts([{ status: "downloading" }, { status: "not_started" }, { status: "errored" }])).toEqual({ total: 3, loading: 1, failed: 1, pending: 2 })
        expect(mangaQueueCounts([])).toEqual({ total: 0, loading: 0, failed: 0, pending: 0 })
    })

    it("lists saved and queued chapters of a manga", () => {
        expect(mangaDownloadChapterItems({ downloaded: { src: [{ chapterId: "a", chapterNumber: "1" }] }, queued: { src: [{ chapterId: "b", chapterNumber: "2" }] } }))
            .toEqual([
                { provider: "src", chapterId: "a", chapterNumber: "1", queued: false, downloaded: true },
                { provider: "src", chapterId: "b", chapterNumber: "2", queued: true, downloaded: false },
            ])
        expect(mangaDownloadChapterItems(undefined)).toEqual([])
    })

    it("marks a failed chapter in the manga page's list", () => {
        const queued = { src: [{ chapterId: "b", chapterNumber: "2" }, { chapterId: "c", chapterNumber: "3" }] }
        expect(mangaDownloadChapterItems({ downloaded: {}, queued, errored: { src: [{ chapterId: "b", chapterNumber: "2" }] } }).map(ch => !!ch.errored)).toEqual([true, false])
    })

    it("sorts chapter labels that are not plain numbers", () => {
        const at = (chapterNumber: string) => ({ chapterId: chapterNumber, chapterNumber })
        const rows = mangaDownloadRows({ mediaId: 1, downloads: { src: [at("10"), at("12v2"), at("3"), at("Chapter 5")] }, queued: [] })
        expect(rows.map(r => r.chapterNumber)).toEqual(["3", "Chapter 5", "10", "12v2"])
    })

    it("groups by manga with queued ones, by title, and fills in a known title", () => {
        const groups = groupMangaDownloads(
            [{ mediaId: 2, media: manga(2, "Zeta"), downloadData: { src: [{ chapterId: "a", chapterNumber: "1" }] } }],
            [{ mediaId: 1, provider: "src", chapterId: "x", chapterNumber: "3", status: "queued" }],
            { 1: manga(1, "Alpha") },
        )
        expect(groups.map(g => g.mediaId)).toEqual([1, 2])
        expect(groups[0].queued).toHaveLength(1)
    })

    it("keeps a chapter that is still in the queue out of the ready ones and sorts the rows", () => {
        const [group] = groupMangaDownloads(
            [{ mediaId: 1, downloadData: { src: [{ chapterId: "a", chapterNumber: "10" }, { chapterId: "b", chapterNumber: "2" }] } }],
            [{ mediaId: 1, provider: "src", chapterId: "a", chapterNumber: "10", status: "downloading" }],
        )
        expect(readyChapters(group).map(c => c.chapterId)).toEqual(["b"])
        expect(mangaDownloadRows(group).map(r => [r.chapterNumber, r.status])).toEqual([["2", "ready"], ["10", "downloading"]])
    })

    it("polls quickly while one loads, once more after the queue empties, then idles", () => {
        expect(mangaNextDelay([{ status: "downloading" }], false)).toBe(2000)
        expect(mangaNextDelay([{ status: "queued" }], false)).toBe(5000)
        expect(mangaNextDelay([{ status: "errored" }], false)).toBeNull()
        expect(mangaNextDelay([], true)).toBe(2000)
        expect(mangaNextDelay([], false)).toBeNull()
    })
})

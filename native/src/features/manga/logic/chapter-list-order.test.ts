import { describe, expect, it } from "vitest"
import { CHAPTER_ORDER_STORAGE, chapterLabelNumber, findChapterIndex, isChapterUnread, orderChapters, jumpRows, parseChapterQuery, visibleCountFor } from "./chapter-list-order"

const chapters = ["1", "2", "2.5", "3", "10"].map(chapter => ({ chapter }))

describe("stored orders", () => {
    it("Unread starts oldest first under its own key, All newest first", () => {
        expect(CHAPTER_ORDER_STORAGE.unread).toEqual({ key: "sea-manga-unread-chapter-list-order", initial: "oldest" })
        expect(CHAPTER_ORDER_STORAGE.all).toEqual({ key: "sea-manga-chapter-list-order", initial: "newest" })
        expect(orderChapters(chapters, CHAPTER_ORDER_STORAGE.unread.initial)[0].chapter).toBe("1")
    })
    it("counts chapters after the progress as unread, all without progress", () => {
        expect(isChapterUnread(12, 11)).toBe(true)
        expect(isChapterUnread(11, 11)).toBe(false)
        expect(isChapterUnread(3, 0)).toBe(true)
        expect(isChapterUnread(undefined, 5)).toBe(true)
        expect(isChapterUnread(0, 5)).toBe(false)
    })
})

describe("orderChapters", () => {
    it("newest first reverses, oldest first keeps the provider order", () => {
        expect(orderChapters(chapters, "newest").map(c => c.chapter)).toEqual(["10", "3", "2.5", "2", "1"])
        expect(orderChapters(chapters, "oldest").map(c => c.chapter)).toEqual(["1", "2", "2.5", "3", "10"])
    })
    it("does not change the input", () => {
        const input = [1, 2, 3]
        orderChapters(input, "newest")
        orderChapters(input, "oldest").push(4)
        expect(input).toEqual([1, 2, 3])
    })
})

describe("parseChapterQuery", () => {
    it("reads plain, decimal and prefixed numbers", () => {
        expect(parseChapterQuery("12")).toBe(12)
        expect(parseChapterQuery(" 12,5 ")).toBe(12.5)
        expect(parseChapterQuery("Ch. 7")).toBe(7)
    })
    it("returns null without a number", () => {
        expect(parseChapterQuery("")).toBeNull()
        expect(parseChapterQuery("abc")).toBeNull()
    })
    it("labels of chapters parse the same way", () => {
        expect(chapterLabelNumber("2.5")).toBe(2.5)
        expect(chapterLabelNumber("Extra")).toBeNull()
    })
})

describe("findChapterIndex", () => {
    it("finds the exact number in either order", () => {
        expect(findChapterIndex(orderChapters(chapters, "oldest"), 3)).toBe(3)
        expect(findChapterIndex(orderChapters(chapters, "newest"), 3)).toBe(1)
        expect(findChapterIndex(chapters, 2.5)).toBe(2)
    })
    it("returns -1 for a missing chapter", () => {
        expect(findChapterIndex(chapters, 4)).toBe(-1)
    })
})

describe("jumpRows", () => {
    it("leaves the list alone for a row it shows", () => {
        expect(jumpRows(12, { first: 0, visible: 30, pageSize: 30 })).toEqual({ first: 0, visible: 30 })
        expect(jumpRows(110, { first: 100, visible: 30, pageSize: 30 })).toEqual({ first: 100, visible: 30 })
    })
    it("grows to a row on the next pages", () => {
        expect(jumpRows(70, { first: 0, visible: 30, pageSize: 30 })).toEqual({ first: 0, visible: 90 })
    })
    it("starts shortly before a row far down or above", () => {
        expect(jumpRows(1197, { first: 0, visible: 30, pageSize: 30 })).toEqual({ first: 1194, visible: 30 })
        expect(jumpRows(50, { first: 1194, visible: 30, pageSize: 30 })).toEqual({ first: 47, visible: 30 })
        expect(jumpRows(2, { first: 1194, visible: 30, pageSize: 30 })).toEqual({ first: 0, visible: 30 })
    })
})

describe("visibleCountFor", () => {
    it("grows to the page that holds the row", () => {
        expect(visibleCountFor(5, 30, 30)).toBe(30)
        expect(visibleCountFor(30, 30, 30)).toBe(60)
        expect(visibleCountFor(95, 30, 30)).toBe(120)
    })
    it("never shrinks and ignores a missing row", () => {
        expect(visibleCountFor(2, 30, 90)).toBe(90)
        expect(visibleCountFor(-1, 30, 60)).toBe(60)
    })
})

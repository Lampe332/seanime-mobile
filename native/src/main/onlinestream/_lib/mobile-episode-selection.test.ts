import { describe, it, expect } from "vitest"
import { getMobileInitialEpisode, neighbourEpisode, rememberMobileEpisode, episodeForList } from "./mobile-episode-selection"

describe("previous/next with gaps in the numbering", () => {
    it("steps to the nearest episode the provider has", () => {
        const numbers = [1, 2, 4, 5, 7]
        expect(neighbourEpisode(numbers, 2, "next")).toBe(4)
        expect(neighbourEpisode(numbers, 4, "previous")).toBe(2)
        expect(neighbourEpisode(numbers, 5, "next")).toBe(7)
        // unsorted lists and a current number the list lacks
        expect(neighbourEpisode([7, 1, 4], 3, "next")).toBe(4)
        expect(neighbourEpisode([7, 1, 4], 3, "previous")).toBe(1)
    })
    it("is null at the ends and without a current episode", () => {
        expect(neighbourEpisode([1, 2, 4], 4, "next")).toBeNull()
        expect(neighbourEpisode([1, 2, 4], 1, "previous")).toBeNull()
        expect(neighbourEpisode([1, 2, 4], null, "next")).toBeNull()
        expect(neighbourEpisode([], 1, "next")).toBeNull()
    })
})

describe("Mobile series continuation", () => {
    it("uses list progress and available episodes", () => {
        expect(getMobileInitialEpisode(1, [1, 2, 3], 1)).toBe(2)
        expect(getMobileInitialEpisode(1, [4, 7], 10)).toBe(4)
        expect(getMobileInitialEpisode(1, [], 0)).toBeUndefined()
    })
    it("restores selection per series and prioritizes an explicit Home episode", () => {
        rememberMobileEpisode(2, 7)
        expect(getMobileInitialEpisode(2, [1, 7, 11], 0)).toBe(7)
        expect(getMobileInitialEpisode(2, [1, 7, 11], 0, 11)).toBe(11)
        expect(getMobileInitialEpisode(3, [1, 7, 11], 0)).toBe(1)
    })
    it("discards stale selection when availability changes", () => {
        rememberMobileEpisode(4, 99)
        expect(getMobileInitialEpisode(4, [1, 2], 1, 88)).toBe(2)
    })
})

describe("a list that lost the episode on screen", () => {
    it("keeps the nearest episode instead of the first", () => {
        rememberMobileEpisode(30, 9)
        expect(getMobileInitialEpisode(30, [1, 2, 3, 4, 5, 6, 7, 8], 0, undefined, 9)).toBe(8)
        expect(getMobileInitialEpisode(30, [10, 11, 12], 0, undefined, 9)).toBe(10)
        expect(getMobileInitialEpisode(30, [1, 2, 3], 0, 1, 9)).toBe(3)
    })
    it("opening the page without an episode on screen still picks as before", () => {
        expect(getMobileInitialEpisode(31, [1, 2, 3], 1, undefined, null)).toBe(2)
        expect(getMobileInitialEpisode(31, [], 1, undefined, 9)).toBeUndefined()
    })
})

describe("episodeForList (CA1): the list never swaps the running episode", () => {
    const list = { mediaId: 991001, numbers: [1, 2, 3, 4], progress: 3, urlEpisode: null }
    it("keeps the playing episode when the new list lacks it", () => {
        expect(episodeForList({ ...list, current: 7, playing: true })).toBe(7)
    })
    it("keeps an episode the list has", () => {
        expect(episodeForList({ ...list, current: 2, playing: false })).toBe(2)
    })
    it("takes the nearest episode only while nothing plays", () => {
        expect(episodeForList({ ...list, current: 7, playing: false })).toBe(4)
    })
    it("starts with the next unseen episode", () => {
        expect(episodeForList({ ...list, current: null, playing: true })).toBe(4)
    })
})

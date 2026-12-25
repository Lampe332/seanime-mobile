import { describe, expect, it } from "vitest"
import { episodeListSlots, episodeRowLine, episodeTitleText, ownEpisodeTitle, pageWithin } from "./episode-row"

describe("episodeListSlots (part episode-list)", () => {
    it("keeps the Classic rows unchanged", () => {
        expect(episodeListSlots("classic")).toEqual({ fresh: false })
    })
    it("New draws the card rows", () => {
        expect(episodeListSlots("new")).toEqual({ fresh: true })
    })
})

describe("episodeRowLine", () => {
    it("puts number and minutes over the title and marks the next episode", () => {
        expect(episodeRowLine({ title: "Episode 45", episodeTitle: "The Royal Knights", length: 23.6, episodeNumber: 45, watchedProgress: 44 }))
            .toEqual({ label: "Episode 45", heading: "The Royal Knights", minutes: 24, upNext: true, status: "open" })
    })
    it("marks watched episodes and leaves out what is missing", () => {
        expect(episodeRowLine({ title: "Episode 3", episodeTitle: "Episode 3", length: null, episodeNumber: 3, watchedProgress: 44, isWatched: true }))
            .toEqual({ label: "Episode 3", heading: null, minutes: null, upNext: false, status: "watched" })
    })
    it("shows no mark without a list progress", () => {
        expect(episodeRowLine({ title: "Episode 1", episodeTitle: "It`s here", length: "0", episodeNumber: 1 }))
            .toEqual({ label: "Episode 1", heading: "It's here", minutes: null, upNext: false, status: null })
    })
})

describe("pageWithin", () => {
    it("keeps a page the list has", () => {
        expect(pageWithin(3, 5)).toBe(3)
    })
    it("shows the last page once the list got shorter, never an empty one", () => {
        expect(pageWithin(3, 1)).toBe(1)
        expect(pageWithin(3, 2)).toBe(2)
        expect(pageWithin(3, 0)).toBe(1)
    })
})

describe("ownEpisodeTitle", () => {
    it("drops a placeholder that only repeats the number", () => {
        expect(ownEpisodeTitle("Folge 1", "Episode 1", 1)).toBeNull()
        expect(ownEpisodeTitle("Folge 7", "Ep. 07", 7)).toBeNull()
        expect(ownEpisodeTitle("Episode 3", "Folge 3")).toBeNull()
        expect(ownEpisodeTitle("Ganzer Film", "Episode 1", 1)).toBeNull()
        expect(episodeRowLine({ title: "Folge 1", episodeTitle: "Episode 1", episodeNumber: 1 }).heading).toBeNull()
    })
    it("keeps real titles and another number", () => {
        expect(ownEpisodeTitle("Folge 1", "Episode of Bardock", 1)).toBe("Episode of Bardock")
        expect(ownEpisodeTitle("Folge 1", "Episode 13", 1)).toBe("Episode 13")
        expect(ownEpisodeTitle("Folge 1", "1", 1)).toBe("1")
        expect(ownEpisodeTitle("Folge 1", null, 1)).toBeNull()
    })
})

describe("episodeTitleText", () => {
    const de = (_: string, german: string) => german
    it("calls a film's one episode by its format", () => {
        expect(episodeTitleText(de, "Episode 1")).toBe("Folge 1")
        expect(episodeTitleText(de, "Episode 1", "MOVIE")).toBe("Film")
        expect(episodeTitleText(de, "Special 1", "MOVIE")).toBe("Special 1")
    })
})

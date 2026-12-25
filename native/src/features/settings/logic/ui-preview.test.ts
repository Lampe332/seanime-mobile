import { partsForPreset } from "@/lib/theme/ui-settings"
import { describe, expect, it } from "vitest"
import { pageForChangedParts, pageForGroup, previewAnimeId, previewBox, previewInsets, previewLive, previewPathname } from "./ui-preview"

describe("previewAnimeId", () => {
    it("takes the first title of Continue watching", () => {
        expect(previewAnimeId({ continueWatchingList: [{ baseAnime: { id: 21 } }, { baseAnime: { id: 5 } }] })).toBe(21)
    })

    it("falls back to streaming's Continue watching, then to the first title Watching", () => {
        expect(previewAnimeId({ continueWatchingList: [], stream: { continueWatchingList: [{ baseAnime: { id: 9 } }] } })).toBe(9)
        expect(previewAnimeId({
            continueWatchingList: [{ baseAnime: null }],
            lists: [{ type: "PLANNING", entries: [{ mediaId: 1 }] }, { type: "CURRENT", entries: [{ mediaId: 0 }, { mediaId: 44 }] }],
        })).toBe(44)
    })

    it("is null without a library or without any title", () => {
        expect(previewAnimeId(undefined)).toBeNull()
        expect(previewAnimeId({ lists: [{ type: "COMPLETED", entries: [{ mediaId: 3 }] }] })).toBeNull()
    })
})

describe("previewLive", () => {
    it("renders only while Settings shows, the app is in front and the area came in", () => {
        expect(previewLive({ focused: true, appActive: true, entered: true })).toBe(true)
        expect(previewLive({ focused: false, appActive: true, entered: true })).toBe(false)
        expect(previewLive({ focused: true, appActive: false, entered: true })).toBe(false)
        expect(previewLive({ focused: true, appActive: true, entered: false })).toBe(false)
    })
})

describe("pageForChangedParts", () => {
    const classic = partsForPreset("classic")

    it("brings the page of the one part that changed", () => {
        expect(pageForChangedParts(classic, { ...classic, lists: "new" }, "home", true)).toBe("lists")
        expect(pageForChangedParts(classic, { ...classic, "episode-list": "new" }, "home", true)).toBe("anime")
        expect(pageForChangedParts(classic, { ...classic, "home-rows": "new" }, "lists", true)).toBe("home")
    })

    it("stays for a part on every page, a preset change or an anime page without a title", () => {
        expect(pageForChangedParts(classic, { ...classic, "navigation-bar": "new" }, "lists", true)).toBe("lists")
        expect(pageForChangedParts(classic, partsForPreset("new"), "lists", true)).toBe("lists")
        expect(pageForChangedParts(classic, { ...classic, "anime-header": "new" }, "home", false)).toBe("home")
    })
})

describe("pageForGroup", () => {
    const titles = { home: "Home", anime: "Anime-Seite", lists: "Listen" }
    it("brings the anime page for its group and nothing for the others", () => {
        expect(pageForGroup("Anime-Seite", titles)).toBe("anime")
        expect(pageForGroup("Teile", titles)).toBeNull()
        expect(pageForGroup(undefined, titles)).toBeNull()
    })
})

describe("previewBox", () => {
    it("scales the window to the card's width", () => {
        expect(previewBox(160, { width: 400, height: 880 })).toEqual({ scale: 0.4, height: 352 })
        expect(previewBox(160, { width: 0, height: 0 })).toEqual({ scale: 0, height: 0 })
    })
})

describe("R22b: the preview's page as a real tab root", () => {
    it("gives Home and My lists their tab paths, the anime page its own", () => {
        expect(previewPathname("home")).toBe("/")
        expect(previewPathname("lists")).toBe("/lists")
        expect(previewPathname("anime")).toBe("/entry")
    })
    it("keeps the status bar's room on top", () => {
        const own = { top: 0, right: 0, bottom: 48, left: 0 }
        expect(previewInsets(own, 24)).toEqual({ top: 24, right: 0, bottom: 48, left: 0 })
        expect(previewInsets({ ...own, top: 30 }, 24)).toEqual({ ...own, top: 30 })
        expect(previewInsets(own, undefined)).toEqual(own)
    })
})

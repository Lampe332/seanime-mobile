import { describe, expect, it } from "vitest"
import { backdropImageOf, heroBackdropOf, heroFanartIds, heroPictureOf, isTallHero, keptHeroBackdrop, posterImageOf } from "./media-images"

describe("posterImageOf", () => {
    it("takes extraLarge before large and medium", () => {
        expect(posterImageOf({ extraLarge: "xl.jpg", large: "l.jpg", medium: "m.jpg" })).toBe("xl.jpg")
    })
    it("falls back to large, then medium", () => {
        expect(posterImageOf({ extraLarge: "", large: "l.jpg", medium: "m.jpg" })).toBe("l.jpg")
        expect(posterImageOf({ extraLarge: null, large: undefined, medium: "m.jpg" })).toBe("m.jpg")
    })
    it("is empty without a cover", () => {
        expect(posterImageOf(undefined)).toBe("")
        expect(posterImageOf(null)).toBe("")
        expect(posterImageOf({})).toBe("")
    })
})

describe("backdropImageOf", () => {
    const anime = { bannerImage: "banner.jpg", coverImage: { extraLarge: "xl.jpg", large: "l.jpg" } }
    it("takes ani.zip's Fanart before AniList's banner", () => {
        expect(backdropImageOf(anime, "fanart.jpg")).toBe("fanart.jpg")
    })
    it("falls back to the banner, then the extraLarge cover", () => {
        expect(backdropImageOf(anime, undefined)).toBe("banner.jpg")
        expect(backdropImageOf(anime, "")).toBe("banner.jpg")
        expect(backdropImageOf({ bannerImage: null, coverImage: { large: "l.jpg", extraLarge: "xl.jpg" } })).toBe("xl.jpg")
    })
    it("is empty without an anime", () => {
        expect(backdropImageOf(undefined)).toBe("")
    })
})

describe("the carousel and online stream picture (episode picture, then Fanart, then banner)", () => {
    const anime = { bannerImage: "banner.jpg", coverImage: { extraLarge: "xl.jpg" } }
    const pick = (episodeImage: string | undefined, fanart: string | undefined) => episodeImage || backdropImageOf(anime, fanart)
    it("keeps the episode's own picture first", () => {
        expect(pick("episode.jpg", "fanart.jpg")).toBe("episode.jpg")
    })
    it("takes the Fanart without an episode picture, else the banner", () => {
        expect(pick(undefined, "fanart.jpg")).toBe("fanart.jpg")
        expect(pick(undefined, undefined)).toBe("banner.jpg")
    })
})

describe("heroFanartIds", () => {
    const ids = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
    it("asks for the card in view and the next only: two of ten when Discover opens", () => {
        expect(heroFanartIds(ids, 0)).toEqual([11, 12])
        expect(heroFanartIds(ids, 0).length).toBeLessThanOrEqual(2)
    })
    it("moves with the card in view; the last one has no next unless the hero rotates", () => {
        expect(heroFanartIds(ids, 4)).toEqual([15, 16])
        expect(heroFanartIds(ids, 9)).toEqual([20])
        expect(heroFanartIds(ids, 9, true)).toEqual([20, 11])
        expect(heroFanartIds(ids, 42)).toEqual([20])
        expect(heroFanartIds(ids, -3)).toEqual([11, 12])
    })
    it("asks once for a single title and not at all without titles", () => {
        expect(heroFanartIds([7], 0, true)).toEqual([7])
        expect(heroFanartIds([], 0)).toEqual([])
    })
    it("asks at most twice over a whole visit of Discover's spotlight per card in view", () => {
        const asked = new Set<number>()
        for (let visible = 0; visible < 3; visible++) for (const id of heroFanartIds(ids, visible)) asked.add(id)
        expect([...asked]).toEqual([11, 12, 13, 14]) // three cards seen: those three and the one after
    })
})

describe("heroBackdropOf", () => {
    const anime = { bannerImage: "banner.jpg", coverImage: { extraLarge: "xl.jpg" } }
    it("shows the Fanart once the answer has it", () => {
        expect(heroBackdropOf(anime, { fanart: "fanart.jpg", answered: true, waitedOut: false })).toBe("fanart.jpg")
    })
    it("shows nothing while the answer is on the way", () => {
        expect(heroBackdropOf(anime, { answered: false, waitedOut: false })).toBeNull()
    })
    it("shows the banner when the answer has no Fanart, failed or took longer than the wait", () => {
        expect(heroBackdropOf(anime, { fanart: "", answered: true, waitedOut: false })).toBe("banner.jpg")
        expect(heroBackdropOf(anime, { answered: false, waitedOut: true })).toBe("banner.jpg")
        expect(heroBackdropOf({ coverImage: { extraLarge: "xl.jpg" } }, { answered: true, waitedOut: false })).toBe("xl.jpg")
    })
})

describe("keptHeroBackdrop", () => {
    it("keeps the first picture of an anime: a late Fanart does not replace the banner already shown", () => {
        const banner = keptHeroBackdrop(null, 1, "banner.jpg")
        expect(keptHeroBackdrop(banner, 1, "fanart.jpg")).toEqual({ id: 1, uri: "banner.jpg" })
    })
    it("waits without a picture and starts over for another anime", () => {
        expect(keptHeroBackdrop(null, 1, null)).toBeNull()
        expect(keptHeroBackdrop({ id: 1, uri: "banner.jpg" }, 2, null)).toBeNull()
        expect(keptHeroBackdrop({ id: 1, uri: "banner.jpg" }, 2, "fanart2.jpg")).toEqual({ id: 2, uri: "fanart2.jpg" })
    })
})

describe("heroPictureOf (R6c: no hero enlarges a small picture)", () => {
    const anime = { bannerImage: "banner", coverImage: { extraLarge: "xl", large: "l" } }
    const phoneHero = { width: 384, height: 520 }
    it("shows the extraLarge cover's upper part on a tall hero, never the banner or the Fanart", () => {
        expect(heroPictureOf(anime, phoneHero, { uri: "banner", fanart: false })).toEqual({ uri: "xl", top: true })
        expect(heroPictureOf(anime, phoneHero, { uri: "fanart", fanart: true })).toEqual({ uri: "xl", top: true })
        expect(heroPictureOf({ ...anime, coverImage: { large: "l" } }, phoneHero, { uri: "", fanart: false })).toEqual({ uri: "l", top: true })
    })
    it("keeps the Fanart and a fitting banner on a wide card", () => {
        expect(heroPictureOf(anime, { width: 336, height: 216 }, { uri: "fanart", fanart: true })).toEqual({ uri: "fanart", top: false })
        expect(heroPictureOf(anime, { width: 1280, height: 440 }, { uri: "banner", fanart: false })).toEqual({ uri: "banner", top: false })
    })
    it("shows a wide card's cover fallback from its upper part", () => {
        expect(heroPictureOf(anime, { width: 336, height: 216 }, { uri: "xl", fanart: false })).toEqual({ uri: "xl", top: true })
    })
    it("keeps the backdrop without a cover and stays empty while the Fanart is awaited", () => {
        expect(heroPictureOf({ bannerImage: "banner" }, phoneHero, { uri: "banner", fanart: false })).toEqual({ uri: "banner", top: false })
        expect(heroPictureOf(anime, { width: 336, height: 216 }, { uri: "", fanart: false })).toEqual({ uri: "", top: false })
    })
    it("calls a box tall from 3:4 on", () => {
        expect(isTallHero({ width: 400, height: 300 })).toBe(true)
        expect(isTallHero({ width: 400, height: 299 })).toBe(false)
        expect(isTallHero({ width: 0, height: 0 })).toBe(false)
    })
})

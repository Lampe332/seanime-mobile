import { describe, expect, it } from "vitest"
import { backdropImageOf, heroBackdropOf, heroFanartIds, keptHeroBackdrop, keptTitleLogo, posterImageOf, titleLogoShown } from "./media-images"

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
        expect(keptHeroBackdrop(banner, 1, "fanart.jpg")).toEqual({ id: 1, uri: "banner.jpg", logo: "" })
    })
    it("waits without a picture and starts over for another anime", () => {
        expect(keptHeroBackdrop(null, 1, null)).toBeNull()
        expect(keptHeroBackdrop({ id: 1, uri: "banner.jpg", logo: "" }, 2, null)).toBeNull()
        expect(keptHeroBackdrop({ id: 1, uri: "banner.jpg", logo: "" }, 2, "fanart2.jpg")).toEqual({ id: 2, uri: "fanart2.jpg", logo: "" })
    })
    it("chooses the title logo with the picture: there then, the logo stays; later, the text stays", () => {
        const withLogo = keptHeroBackdrop(null, 1, "fanart.jpg", "logo.png")
        expect(withLogo).toEqual({ id: 1, uri: "fanart.jpg", logo: "logo.png" })
        expect(keptHeroBackdrop(withLogo, 1, "fanart.jpg", null)?.logo).toBe("logo.png")
        // the wait ran out (banner, no answer yet): text, and the answer with a logo a moment later changes nothing
        const text = keptHeroBackdrop(null, 2, "banner.jpg", undefined)
        expect(text?.logo).toBe("")
        expect(keptHeroBackdrop(text, 2, "fanart.jpg", "logo2.png")).toBe(text)
        // still waiting: no title chosen either, so an answer with a logo is taken
        expect(keptHeroBackdrop(null, 3, null, "logo3.png")).toBeNull()
    })
})

describe("keptTitleLogo", () => {
    it("keeps what the first render had: a logo arriving later does not replace the text", () => {
        const text = keptTitleLogo(null, 1, undefined)
        expect(text).toEqual({ id: 1, logo: "" })
        expect(keptTitleLogo(text, 1, "logo.png")).toBe(text)
        const logo = keptTitleLogo(null, 1, "logo.png")
        expect(keptTitleLogo(logo, 1, null)).toBe(logo)
    })
    it("starts over for another anime", () => {
        expect(keptTitleLogo({ id: 1, logo: "" }, 2, "logo2.png")).toEqual({ id: 2, logo: "logo2.png" })
    })
})

describe("titleLogoShown", () => {
    it("logo only when one is kept and it did not fail to load, else the text", () => {
        expect(titleLogoShown("logo.png", false)).toBe(true)
        expect(titleLogoShown("logo.png", true)).toBe(false)
        expect(titleLogoShown("", false)).toBe(false)
        expect(titleLogoShown(null, false)).toBe(false)
    })
})

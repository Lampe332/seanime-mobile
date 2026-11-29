import { describe, expect, it } from "vitest"
import { backdropImageOf, posterImageOf } from "./media-images"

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

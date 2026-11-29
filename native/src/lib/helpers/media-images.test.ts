import { describe, expect, it } from "vitest"
import { posterImageOf } from "./media-images"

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

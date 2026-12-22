import type { AL_BaseAnime, Anime_Episode } from "@/api/generated/types"
import { buildPalette, glowGround } from "@/lib/theme/palette"
import { describe, expect, it } from "vitest"
import { ENTRY_COLUMN_VEIL, footScrim, HERO_FADE_FROM, HERO_LIGHT_SCRIM, HERO_PAGES, heroFade, heroHeadFade, heroPages, heroWordsOpacity, HOME_TINT_CLEAR, HOME_TINT_STOPS, homeGround, homeHeadSlots, homeTintAlpha } from "./home-hero-model"

const anime = (id: number, status: AL_BaseAnime["status"] = "RELEASING") => ({ id, status } as AL_BaseAnime)
const episode = (id: number, episodeNumber: number) => ({ baseAnime: anime(id), episodeNumber } as Anime_Episode)

describe("home-header switch point", () => {
    it("Classic keeps the page head and shows no hero, whatever the head buttons are", () => {
        expect(homeHeadSlots("classic", false)).toEqual({ pageHead: true, hero: "none" })
        expect(homeHeadSlots("classic", true)).toEqual({ pageHead: true, hero: "none" })
    })
    it("New replaces the title under floating head buttons and stands below a Classic head", () => {
        expect(homeHeadSlots("new", true)).toEqual({ pageHead: false, hero: "top" })
        expect(homeHeadSlots("new", false)).toEqual({ pageHead: true, hero: "below-head" })
    })
})

describe("hero pages", () => {
    it("takes up to 2 from the list, then trending without repeats or unreleased titles, at most 5", () => {
        const pages = heroPages([episode(1, 4), episode(1, 5), episode(2, 9), episode(3, 1)],
            [anime(2), anime(4, "NOT_YET_RELEASED"), anime(5), null, anime(6), anime(7), anime(8)])
        expect(pages.map(p => [p.media.id, p.kind, p.episode])).toEqual([
            [1, "list", 4], [2, "list", 9], [5, "trending", undefined], [6, "trending", undefined], [7, "trending", undefined],
        ])
        expect(pages).toHaveLength(HERO_PAGES)
    })
    it("shows only trending without a list", () => {
        expect(heroPages(undefined, [anime(9)]).map(p => p.kind)).toEqual(["trending"])
        expect(heroPages([], undefined)).toEqual([])
    })
})

describe("hero fade", () => {
    it("keeps the picture clear down to 55 % and ends in the page, without a colour wash (Kritik 9/11)", () => {
        expect(HERO_FADE_FROM).toBe(55)
        expect(heroFade("#070707", false)).toContain("rgba(7, 7, 7, 0) 55%")
        expect(heroFade("#070707", false)).not.toContain("radial-gradient")
        expect(heroFade("#f3f3f6", true)).toMatch(/^linear-gradient\(180deg, rgba\(243, 243, 246, 0\) 0%/)
        expect(heroFade("#f3f3f6", true)).toMatch(/rgba\(243, 243, 246, 1\) 100%\)$/)
    })
})

describe("hero below a Classic head (O1)", () => {
    it("starts in the ground above it and is clear before the words", () => {
        const fade = heroHeadFade([20, 30, 40])
        expect(fade).toMatch(/^linear-gradient\(180deg, rgba\(20, 30, 40, 1\) 0px/)
        expect(fade).toMatch(/rgba\(20, 30, 40, 0\) 72px\)$/)
    })
})

describe("hero light scrim (N3)", () => {
    it("sets the light fade in dp up from the foot, so title and meta stand on a light ground at any height", () => {
        // 400 dp: clear down to 130 dp (32.5 %), 0.62 at 185 dp, 0.88 at 260 dp, 0.97 at 310 dp, the page at the foot
        expect(heroFade("#f3f3f6", true, 400)).toBe("linear-gradient(180deg, rgba(243, 243, 246, 0) 0%, rgba(243, 243, 246, 0) 32.5%, "
            + "rgba(243, 243, 246, 0.62) 46.3%, rgba(243, 243, 246, 0.88) 65%, rgba(243, 243, 246, 0.97) 77.5%, rgba(243, 243, 246, 1) 100%)")
        // a short hero clamps the first stops to the top instead of going negative
        expect(heroFade("#f3f3f6", true, 252)).toContain("rgba(243, 243, 246, 0) 0%, rgba(243, 243, 246, 0) 0%")
        // Stresstest 4: dark mode with a height uses the same dp stops; without one it keeps its fade from 55 %
        expect(heroFade("#070707", false, 400)).toContain("rgba(7, 7, 7, 0.62) 46.3%")
        expect(footScrim([7, 7, 7], 400)).toBe(heroFade("#070707", false, 400))
    })

    it("gives the meta row 4.5:1 and the title 3:1 even over a black picture", () => {
        const lum = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
        const over = (alpha: number) => lum(243 * alpha)
        const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        const muted = 0.2126 * lum(74) + 0.7152 * lum(74) + 0.0722 * lum(82)
        expect(ratio(over(HERO_LIGHT_SCRIM[2][1]), muted)).toBeGreaterThanOrEqual(4.5)
        // the title is smText (22, 22, 26) at 30 dp bold: 3:1 is enough, it gets more than 4.5:1
        const text = 0.2126 * lum(22) + 0.7152 * lum(22) + 0.0722 * lum(26)
        expect(ratio(over(HERO_LIGHT_SCRIM[1][1]), text)).toBeGreaterThanOrEqual(4.5)
    })
})

describe("dark scrim and column veil (Stresstest 4, V2)", () => {
    const lum = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
    const grey = (rgb: number[]) => 0.2126 * lum(rgb[0]) + 0.7152 * lum(rgb[1]) + 0.0722 * lum(rgb[2])
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    // the page's ground over a white (dark mode) or black (light mode) picture
    const overWhite = (alpha: number) => lum(255 * (1 - alpha) + 7 * alpha)
    const overBlack = (alpha: number) => lum(243 * alpha)
    it("gives the light title and meta 4.5:1 over a white picture", () => {
        expect(ratio(overWhite(HERO_LIGHT_SCRIM[1][1]), grey([237, 237, 240]))).toBeGreaterThanOrEqual(4.5)
        expect(ratio(overWhite(HERO_LIGHT_SCRIM[2][1]), grey([182, 182, 188]))).toBeGreaterThanOrEqual(4.5)
    })
    it("veils the wide banner enough for the words in both modes", () => {
        expect(ratio(overWhite(ENTRY_COLUMN_VEIL), grey([237, 237, 240]))).toBeGreaterThanOrEqual(4.5)
        expect(ratio(overBlack(ENTRY_COLUMN_VEIL), grey([22, 22, 26]))).toBeGreaterThanOrEqual(4.5)
    })
})

describe("hero foot", () => {
    it("follows Home's tint so the fade ends in the ground below it", () => {
        expect(homeTintAlpha(0)).toBe(0.16)
        expect(homeTintAlpha(HOME_TINT_STOPS[2][1])).toBeCloseTo(0.085)
        expect(homeTintAlpha((HOME_TINT_STOPS[2][1] + HOME_TINT_STOPS[3][1]) / 2)).toBeCloseTo(0.07)
        expect(homeTintAlpha(HOME_TINT_CLEAR)).toBe(0)
        expect(heroFade([20, 30, 40], false)).toMatch(/rgba\(20, 30, 40, 1\) 100%/)
    })
})

describe("homeGround (SI-1)", () => {
    const light = buildPalette("blue", false, "light"), dark = buildPalette("blue", false)
    it("mixes like the screen: the glass light on the background, the tint on top", () => {
        // measured on the emulator right above the hero: 177, 185, 208 (light, glass, no banner)
        const [r, g, b] = homeGround(112, { palette: light, cover: null, glass: true, tinted: true, screen: 877 })
        expect(Math.abs(r - 177)).toBeLessThanOrEqual(3)
        expect(Math.abs(g - 185)).toBeLessThanOrEqual(3)
        expect(Math.abs(b - 208)).toBeLessThanOrEqual(3)
    })
    it("is the tinted ground without glass, the plain one without a tint and with AMOLED black", () => {
        const at = { cover: null, glass: false, screen: 877 }
        expect(homeGround(225, { ...at, palette: dark, tinted: true })).toEqual(glowGround(0.085, dark))
        expect(homeGround(225, { ...at, palette: dark, tinted: false })).toEqual([...dark.surfaces.background])
        expect(homeGround(225, { ...at, palette: buildPalette("blue", true), tinted: true })).toEqual([0, 0, 0])
    })
})

describe("the hero's words under the floating head", () => {
    it("keeps the episode the button starts", () => {
        const first = episode(1, 4)
        const [list, trending] = heroPages([first], [anime(9)])
        expect(list.resume).toBe(first)
        expect(trending.resume).toBeUndefined()
    })
    it("are always there at rest, even when they start right under the buttons", () => {
        for (const top of [80, 100, 110, 300]) expect(heroWordsOpacity(0, top, 100)).toBe(1)
    })
    it("are gone before they reach the buttons and come back on the way down", () => {
        expect(heroWordsOpacity(180, 300, 100)).toBe(1)
        expect(heroWordsOpacity(200, 300, 100)).toBe(0.5)
        expect(heroWordsOpacity(216, 300, 100)).toBe(0)
        expect(heroWordsOpacity(-40, 110, 100)).toBe(1)
    })
})

import type { AL_BaseAnime, Anime_Episode } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { glowLights, HERO_PAGES, heroFade, heroPages, HOME_TINT_CLEAR, HOME_TINT_STOPS, homeHeadSlots, homeTintAlpha } from "./home-hero-model"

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
    it("adds the cover colour only when given", () => {
        expect(heroFade("#070707", null, false)).not.toContain("radial-gradient")
        expect(heroFade("#070707", "#e4a15d", false)).toContain("rgba(228, 161, 93")
        expect(heroFade("#f3f3f6", "#e4a15d", true)).toMatch(/rgba\(243, 243, 246, 1\) 100%/)
    })
})

describe("hero foot", () => {
    it("follows Home's tint so the fade ends in the ground below it", () => {
        expect(homeTintAlpha(0)).toBe(0.16)
        expect(homeTintAlpha(HOME_TINT_STOPS[2][1])).toBeCloseTo(0.085)
        expect(homeTintAlpha((HOME_TINT_STOPS[2][1] + HOME_TINT_STOPS[3][1]) / 2)).toBeCloseTo(0.07)
        expect(homeTintAlpha(HOME_TINT_CLEAR)).toBe(0)
        expect(heroFade([20, 30, 40], null, false)).toMatch(/rgba\(20, 30, 40, 1\) 100%/)
    })
    it("keeps the cover glow clear of the hero's foot", () => {
        expect(heroFade("#070707", "#e4a15d", false)).toContain("at 12% 58%")
    })
    it("takes only the radial lights of the screen glow", () => {
        const lights = glowLights("radial-gradient(ellipse 75% 22% at 50% 0%, rgba(1, 2, 3, 0.2) 0%, transparent 72%), linear-gradient(180deg, rgba(7, 7, 7, 0.05) 0%, rgba(7, 7, 7, 0.5) 42%)")
        expect(lights).toBe("radial-gradient(ellipse 75% 22% at 50% 0%, rgba(1, 2, 3, 0.2) 0%, transparent 72%)")
    })
})

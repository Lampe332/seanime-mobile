import type { AL_BaseAnime, Anime_Episode } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { HERO_FADE_FROM, HERO_PAGES, heroFade, heroPages, HOME_TINT_CLEAR, HOME_TINT_STOPS, homeHeadSlots, homeTintAlpha } from "./home-hero-model"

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

describe("hero foot", () => {
    it("follows Home's tint so the fade ends in the ground below it", () => {
        expect(homeTintAlpha(0)).toBe(0.16)
        expect(homeTintAlpha(HOME_TINT_STOPS[2][1])).toBeCloseTo(0.085)
        expect(homeTintAlpha((HOME_TINT_STOPS[2][1] + HOME_TINT_STOPS[3][1]) / 2)).toBeCloseTo(0.07)
        expect(homeTintAlpha(HOME_TINT_CLEAR)).toBe(0)
        expect(heroFade([20, 30, 40], false)).toMatch(/rgba\(20, 30, 40, 1\) 100%/)
    })
})

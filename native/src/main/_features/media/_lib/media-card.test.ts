import type { AL_BaseAnime, AL_BaseManga } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { CARD_SIZE_FACTORS, gridLayout } from "@/components/shared/cover-layout"
import { COVER_CHIP, coverFit, coverMarkHeight, coverRowWidths, markWidth, ownScoreLine, type CoverFitInput, cardProgressBar, cardProgressLabel, cardSeasonLine, cardUnwatchedCount, mediaEntryHref, userScoreColor } from "./media-card"

describe("card link", () => {
    it("opens the anime page or the manga page at the web paths", () => {
        expect(mediaEntryHref("anime", 21)).toBe("/entry?id=21")
        expect(mediaEntryHref("manga", 30013)).toBe("/manga/entry?id=30013")
    })
})

const anime = (extra: Partial<AL_BaseAnime> = {}) => ({ id: 1, episodes: 12, ...extra }) as AL_BaseAnime
const manga = (extra: Partial<AL_BaseManga> = {}) => ({ id: 2, chapters: 40, ...extra }) as AL_BaseManga

describe("progress line", () => {
    it("shows for watched anime with a known episode count, in the accent while current", () => {
        expect(cardProgressBar("anime", anime(), { progress: 6, status: "CURRENT" })).toEqual({ percent: 50, current: true })
        expect(cardProgressBar("anime", anime(), { progress: 5, status: "PAUSED" })).toEqual({ percent: 42, current: false })
    })
    it("hides without progress, without a total or when completed", () => {
        expect(cardProgressBar("anime", anime(), { progress: 0, status: "CURRENT" })).toBeNull()
        expect(cardProgressBar("anime", anime({ episodes: undefined }), { progress: 3, status: "CURRENT" })).toBeNull()
        expect(cardProgressBar("anime", anime(), { progress: 12, status: "COMPLETED" })).toBeNull()
        expect(cardProgressBar("manga", manga(), { progress: 40, status: "COMPLETED" })).toBeNull()
        expect(cardProgressBar("manga", manga({ chapters: undefined }), { progress: 7, status: "CURRENT" })).toBeNull()
    })
})

describe("progress pill", () => {
    it("reads progress/total, manga with a dash for an unknown total", () => {
        expect(cardProgressLabel("anime", 6, 12)).toBe("6/12")
        expect(cardProgressLabel("manga", 7, undefined)).toBe("7/-")
        expect(cardProgressLabel("anime", 3, undefined)).toBe("3")
        expect(cardProgressLabel("anime", 0, 12)).toBeNull()
    })
})

describe("unwatched count", () => {
    it("counts aired episodes past the progress", () => {
        expect(cardUnwatchedCount(anime({ nextAiringEpisode: { episode: 8 } as AL_BaseAnime["nextAiringEpisode"] }), 5)).toBe(2)
        expect(cardUnwatchedCount(anime(), 12)).toBe(0)
    })
    it("takes the library's count when the series has local files", () => {
        expect(cardUnwatchedCount(anime(), 2, { unwatchedCount: 3, mainFileCount: 4 } as never)).toBe(3)
    })
})

describe("season line and score colour", () => {
    it("names the season in the app language", () => {
        const en = (en: string) => en
        const de = (_: string, de: string) => de
        expect(cardSeasonLine(en, anime({ season: "FALL", seasonYear: 2023 }))).toBe("Fall 2023")
        expect(cardSeasonLine(de, anime({ season: "FALL", seasonYear: 2023 }))).toBe("Herbst 2023")
        expect(cardSeasonLine(en, manga({ startDate: { year: 2020 } } as never))).toBe("2020")
    })
    it("puts a related title's format before its year, but not TV or manga", () => {
        const en = (en: string) => en
        const de = (_: string, de: string) => de
        expect(cardSeasonLine(en, anime({ format: "MOVIE", season: "FALL", seasonYear: 2021 }), true)).toBe("Movie · Fall 2021")
        expect(cardSeasonLine(de, manga({ format: "NOVEL", startDate: { year: 2005 } } as never), true)).toBe("Roman · 2005")
        expect(cardSeasonLine(en, anime({ format: "MUSIC", seasonYear: 2019 }), true)).toBe("Music · 2019")
        expect(cardSeasonLine(en, anime({ format: "TV", season: "FALL", seasonYear: 2021 }), true)).toBe("Fall 2021")
        expect(cardSeasonLine(en, manga({ format: "MANGA", startDate: { year: 2020 } } as never), true)).toBe("2020")
        expect(cardSeasonLine(en, anime({ format: "MOVIE", season: "FALL", seasonYear: 2021 }))).toBe("Fall 2021")
    })
    it("steps through the user score colours", () => {
        expect(userScoreColor(30)).toContain("220, 38, 38")
        expect(userScoreColor(90)).toContain("79, 70, 229")
    })
})

// 4.6.1: one rule for the cover's marks in both looks (Classic tabs, New chips)
const S22 = 360 - 32
const small = gridLayout(S22, false, 1, CARD_SIZE_FACTORS.small).width
const three = gridLayout(S22, false, 1, CARD_SIZE_FACTORS.normal).width
const base: CoverFitInput = { width: 0, chips: false, inset: 0, compact: false, library: false, score: "7.9", season: "S1", badge: null, badgeIcon: false,
    badgeFirst: false, tag: null, counted: false, audio: true, dub: true }
const chips = { chips: true, inset: 6 }

describe("coverFit", () => {
    it("never lets a row outgrow the card, in any look, size and text size", () => {
        for (const look of [{}, chips])
            for (const width of [small, 79, 98, three, 117, 140, 158, 200])
                for (const fontScale of [1, 1.3, 2])
                    for (const season of ["S1", "S1-2+4", "MOV", null])
                        for (const [badge, tag] of [["3 new", "9/12"], ["24 neu", "1088/1100"], [null, "44/170"], ["139", "31/170"], [null, "Demnächst"], ["24 offen", null], [null, "Folge 1088/1100"]] as const)
                            for (const badgeFirst of [true, false]) {
                                const input = { ...base, ...look, width, fontScale, season, badge, tag, badgeFirst, compact: width < 100, library: true, counted: /\d/.test(tag ?? "") }
                                const fit = coverFit(input), room = width - 2 * input.inset, rows = coverRowWidths(input, fit)
                                expect(rows.top).toBeLessThanOrEqual(room)
                                expect(rows.bottom).toBeLessThanOrEqual(room)
                                // whole marks only: the tag as given or its own number, never cut
                                expect([tag, tag?.split("/")[0], null]).toContain(fit.tag)
                                expect([badge, null]).toContain(fit.badge)
                            }
    })

    it("keeps the progress whole beside SUB DUB three across and lets DUB speak for both where it is tighter", () => {
        expect(coverFit({ ...base, width: three, tag: "12/24", counted: true })).toMatchObject({ tag: "12/24", audio: "both" })
        expect(coverFit({ ...base, width: small, compact: true, tag: "12/24", counted: true })).toMatchObject({ tag: "12/24", audio: "dub" })
        expect(coverFit({ ...base, width: small, compact: true, tag: "3/8", counted: true, dub: false })).toMatchObject({ tag: "3/8", audio: "sub" })
        expect(coverFit({ ...base, ...chips, width: 104, tag: "12/24", counted: true })).toMatchObject({ tag: "12/24", audio: "dub" })
    })

    it("puts new episodes before the progress, the unwatched count behind it", () => {
        const both = { ...base, badge: "3 new", tag: "9/12", counted: true }
        expect(coverFit({ ...both, width: three, badgeFirst: true })).toMatchObject({ badge: "3 new", tag: null, audio: "both" })
        expect(coverFit({ ...both, width: three })).toMatchObject({ badge: null, tag: "9/12", audio: "both" })
        expect(coverFit({ ...both, width: 158, badgeFirst: true })).toMatchObject({ badge: "3 new", tag: "9/12", audio: "both" })
    })

    it("shows one mark in the lower left corner of a compact card, also without SUB/DUB beside it", () => {
        const manga = { ...base, width: 98, compact: true, audio: false, dub: false, badge: "3", tag: "7/9", counted: true }
        expect(coverFit(manga)).toMatchObject({ badge: null, tag: "7/9" })
        expect(coverFit({ ...manga, badgeFirst: true })).toMatchObject({ badge: "3", tag: null })
    })

    it("keeps the season and lets library mark and score go where the top row is short", () => {
        expect(coverFit({ ...base, width: three, library: true })).toMatchObject({ library: true, score: "7.9", season: "S1" })
        expect(coverFit({ ...base, width: small, compact: true, season: "S1-2+4" })).toMatchObject({ score: null, season: "S1-2+4" })
        expect(coverFit({ ...base, ...chips, width: 180 })).toMatchObject({ score: "7.9", season: "S1", topPad: COVER_CHIP.normal.pads[0] })
        expect(coverFit({ ...base, ...chips, width: 90 })).toMatchObject({ score: "7.9", season: "S1", topPad: COVER_CHIP.normal.pads[1] })
    })

    it("drops a status word that does not fit beside SUB/DUB and keeps the audio mark", () => {
        for (const look of [{}, chips]) expect(coverFit({ ...base, ...look, width: three, tag: "Releasing" })).toMatchObject({ tag: null, audio: "both" })
        expect(coverFit({ ...base, width: 158, tag: "Releasing" })).toMatchObject({ tag: "Releasing", audio: "both" })
    })

    it("measures an icon only where the badge has one", () => {
        const input = { ...base, width: 158, badge: "3" }
        const plain = coverRowWidths(input, coverFit(input)).bottom
        const icon = coverRowWidths({ ...input, badgeIcon: true }, coverFit({ ...input, badgeIcon: true })).bottom
        expect(icon - plain).toBe(16)
    })

    it("lets the marks grow with the system's text size instead of clipping it", () => {
        expect(coverMarkHeight(24, 14, 1)).toBe(24)
        expect(coverMarkHeight(24, 14, 2)).toBe(32)
        expect(markWidth("SUB", 10)).toBeGreaterThan(17)
    })
})

describe("ownScoreLine", () => {
    it("sets the own score beside the season, then without the year, then alone", () => {
        expect(ownScoreLine("Fall 2023", "8.5", 140)).toEqual({ meta: "Fall 2023", score: "8.5" })
        expect(ownScoreLine("Herbst 2023", "8,5", small)).toEqual({ meta: "Herbst", score: "8,5" })
        expect(ownScoreLine("Abgebrochen · 2023", "8,5", small)).toEqual({ meta: "", score: "8,5" })
    })
    it("never pushes out when the next episode comes", () => {
        expect(ownScoreLine("Folge 7 in 2 Tagen", "8,5", small)).toEqual({ meta: "Folge 7 in 2 Tagen", score: null })
        expect(ownScoreLine("Fall 2023", null, small)).toEqual({ meta: "Fall 2023", score: null })
    })
})

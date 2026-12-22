import type { AL_BaseAnime, AL_BaseManga } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { CARD_SIZE_FACTORS, gridLayout } from "@/components/shared/cover-layout"
import { compactCardLine, COVER_CHIP, coverFit, coverMarkHeight, coverRowWidths, coverTagKind, markWidth, ownScoreLine, type CoverFitInput, cardProgressBar, cardProgressLabel, cardSeasonLine, cardUnwatchedCount, mediaEntryHref, progressLine, progressOffCover, userScoreColor } from "./media-card"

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
        // seen before AniList counts it as aired: never "9/8"
        expect(cardProgressLabel("anime", 9, 12, 9)).toBe("9/9")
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
    badgeFirst: false, tag: null, counted: false, dub: true }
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

    it("keeps the progress whole beside DUB three across, in both looks", () => {
        expect(coverFit({ ...base, width: three, tag: "12/24", counted: true })).toMatchObject({ tag: "12/24", dub: true })
        expect(coverFit({ ...base, ...chips, width: 104, tag: "12/24", counted: true })).toMatchObject({ tag: "12/24", dub: true })
    })

    it("has no mark for a title with subtitles only", () => {
        for (const look of [{}, chips]) for (const width of [small, three, 158, 0])
            expect(coverFit({ ...base, ...look, width, compact: width === small, tag: "12/24", counted: true, dub: false })).toMatchObject({ tag: "12/24", dub: false })
    })

    it("puts new episodes before the progress, the unwatched count behind it", () => {
        const both = { ...base, badge: "3 new", tag: "9/12", counted: true }
        expect(coverFit({ ...both, width: three, badgeFirst: true })).toMatchObject({ badge: "3 new", tag: null, dub: true })
        expect(coverFit({ ...both, width: three })).toMatchObject({ badge: null, tag: "9/12", dub: true })
        expect(coverFit({ ...both, width: 158, badgeFirst: true })).toMatchObject({ badge: "3 new", tag: "9/12", dub: true })
    })

    it("shows one mark in the lower left corner of a compact card, also without DUB beside it", () => {
        const manga = { ...base, width: 98, compact: true, dub: false, badge: "3", tag: "7/9", counted: true }
        expect(coverFit(manga)).toMatchObject({ badge: null, tag: "7/9" })
        expect(coverFit({ ...manga, badgeFirst: true })).toMatchObject({ badge: "3", tag: null })
    })

    it("keeps new episodes and DUB on a small card", () => {
        for (const badge of ["3 new", "3 neu"]) expect(coverFit({ ...base, width: small, compact: true, badge, badgeFirst: true })).toMatchObject({ badge, dub: true })
    })

    it("keeps the season and lets library mark and score go where the top row is short", () => {
        expect(coverFit({ ...base, width: three, library: true })).toMatchObject({ library: true, score: "7.9", season: "S1" })
        expect(coverFit({ ...base, width: small, compact: true, season: "S1-2+4" })).toMatchObject({ score: null, season: "S1-2+4" })
        expect(coverFit({ ...base, ...chips, width: 180 })).toMatchObject({ score: "7.9", season: "S1", topPad: COVER_CHIP.normal.pads[0] })
        expect(coverFit({ ...base, ...chips, width: 90 })).toMatchObject({ score: "7.9", season: "S1", topPad: COVER_CHIP.normal.pads[1] })
    })

    it("drops a status word that does not fit beside DUB and keeps DUB", () => {
        for (const look of [{}, chips]) expect(coverFit({ ...base, ...look, width: small, compact: true, tag: "Not yet released" })).toMatchObject({ tag: null, dub: true })
        expect(coverFit({ ...base, width: 158, tag: "Releasing" })).toMatchObject({ tag: "Releasing", dub: true })
    })

    it("measures an icon only where the badge has one", () => {
        const input = { ...base, width: 158, badge: "3" }
        const plain = coverRowWidths(input, coverFit(input)).bottom
        const icon = coverRowWidths({ ...input, badgeIcon: true }, coverFit({ ...input, badgeIcon: true })).bottom
        expect(icon - plain).toBeCloseTo(16)
    })

    it("lets the marks grow with the system's text size instead of clipping it", () => {
        expect(coverMarkHeight(24, 14, 1)).toBe(24)
        expect(coverMarkHeight(24, 14, 2)).toBe(32)
        expect(markWidth("DUB", 10)).toBeGreaterThan(17)
    })
})

describe("ownScoreLine", () => {
    it("sets the own score beside the season, then beside the year alone, then alone", () => {
        expect(ownScoreLine("Fall 2023", "8.5", 140)).toEqual({ meta: "Fall 2023", score: "8.5" })
        expect(ownScoreLine("Herbst 2023", "8,5", 79)).toEqual({ meta: "2023", score: "8,5" })
        expect(ownScoreLine("Abgebrochen · 2023", "8,5", 79)).toEqual({ meta: "2023", score: "8,5" })
        expect(ownScoreLine("Herbst 2023", "8,5", small)).toEqual({ meta: "2023", score: "8,5" })
        expect(ownScoreLine("Abgebrochen · 2023", "8,5", 60)).toEqual({ meta: "", score: "8,5" })
    })
    it("never pushes out when the next episode comes", () => {
        expect(ownScoreLine("Folge 7 in 2 Tagen", "8,5", 109)).toEqual({ meta: "Folge 7 in 2 Tagen", score: null })
        expect(ownScoreLine("Fall 2023", null, small)).toEqual({ meta: "Fall 2023", score: null })
    })
})

describe("coverTagKind", () => {
    it("tells the progress from an episode and a status word", () => {
        for (const tag of ["5/24", "1088/1100", "7/-", "7/–", "8"]) expect(coverTagKind(tag)).toBe("progress")
        for (const tag of ["Ep 9/12", "Folge 3"]) expect(coverTagKind(tag)).toBe("episode")
        for (const tag of ["Releasing", undefined]) expect(coverTagKind(tag)).toBe("status")
    })
})

// the line under a small card (four across): next episode, then progress, then season and year; the own score where room is left
describe("the width of a card's texts", () => {
    it("is never under the font's own (Inter Bold, tabular digits, 11dp), and hardly over it", () => {
        for (const [text, real] of [["8 neu", 30.3], ["7/11", 25.6], ["44/170", 39.8], ["1088/1100", 61.2], ["S1-2+4", 42.8], ["8,5", 17.2]] as const) {
            expect(markWidth(text, 11)).toBeGreaterThanOrEqual(real)
            expect(markWidth(text, 11)).toBeLessThan(real * 1.05)
        }
    })
    it("gives up the season beside the own score on a card three across (S22, 109dp), and an airing time its episode", () => {
        expect(ownScoreLine("Herbst 2026", "10", 109)).toEqual({ meta: "Herbst 2026", score: "10" })
        expect(ownScoreLine("Sommer 2024", "10", 109)).toEqual({ meta: "2024", score: "10" })
        expect(ownScoreLine("Folge 12 in 5 Tagen", null, 109)).toEqual({ meta: "in 5 Tagen", score: null })
        expect(ownScoreLine("Folge 9 in 3 Tagen", null, 109)).toEqual({ meta: "Folge 9 in 3 Tagen", score: null })
    })
})

describe("the progress of a wider card with new episodes", () => {
    const card = { ...chips, width: three, badge: "1176 neu", badgeFirst: true, tag: "4/1180", dub: true }
    it("leaves the cover only where the new episodes take its room", () => {
        expect(progressOffCover(card)).toBe(true)
        expect(progressOffCover({ ...card, chips: false, inset: 0, badge: "3 new", tag: "9/12" })).toBe(true)
        expect(progressOffCover({ ...card, width: 158, badge: "3 new", tag: "9/12" })).toBe(false)
        expect(progressOffCover({ ...card, badgeFirst: false })).toBe(false)
        expect(progressOffCover({ ...card, badge: undefined })).toBe(false)
    })
    it("stands under the title, before the line's own words where both fit", () => {
        expect(progressLine("2026", "4/12", null, three)).toEqual({ meta: "4/12 · 2026", score: null })
        expect(progressLine("Folge 1181 in 2 Tagen", "4/1180", null, three)).toEqual({ meta: "4/1180", score: null })
        expect(progressLine("Folge 7 in 2 Tagen", "4/12", null, 200)).toEqual({ meta: "4/12 · Folge 7 in 2 Tagen", score: null })
        expect(progressLine("", "4/1180", null, three)).toEqual({ meta: "4/1180", score: null })
    })
})

describe("compactCardLine", () => {
    it("puts the progress where season and year stood", () => {
        expect(compactCardLine("Herbst 2023", "5/24", null, small)).toEqual({ meta: "5/24", score: null })
        expect(compactCardLine("Fall 1999", "1088/1100", null, small)).toEqual({ meta: "1088/1100", score: null })
        expect(compactCardLine("Läuft", "8/10", null, small)).toEqual({ meta: "8/10", score: null })
        expect(compactCardLine("", "2010", null, small)).toEqual({ meta: "2010", score: null })
    })
    it("leaves the line as it was without progress", () => {
        expect(compactCardLine("Herbst 2023", null, null, small)).toEqual({ meta: "Herbst 2023", score: null })
        expect(compactCardLine("Herbst 2023", null, "8,5", 79)).toEqual({ meta: "2023", score: "8,5" })
    })
    it("keeps the progress of a running series, the next episode stands there without one", () => {
        expect(compactCardLine("Ep 7 in 2 d", "6/12", null, small)).toEqual({ meta: "6/12", score: null })
        expect(compactCardLine("Folge 7 in 2 Tagen", "6/12", "8,5", small)).toEqual({ meta: "6/12", score: "8,5" })
        expect(compactCardLine("Ep 7 in 2 d", null, null, small)).toEqual({ meta: "Ep 7 in 2 d", score: null })
        expect(compactCardLine("Folge 7 in 2 Tagen", null, null, small)).toEqual({ meta: "in 2 Tagen", score: null })
        expect(compactCardLine("2 天后播出第7集", "6/12", null, small)).toEqual({ meta: "6/12", score: null })
        expect(compactCardLine("Folge 7 in 2 Tagen", "6/12", null, small, 2)).toEqual({ meta: "6/12", score: null })
    })
    it("adds the own score only beside a whole count", () => {
        expect(compactCardLine("Herbst 2023", "5/24", "8,5", small)).toEqual({ meta: "5/24", score: "8,5" })
        expect(compactCardLine("Herbst 2023", "1088/1100", "8,5", small)).toEqual({ meta: "1088/1100", score: null })
    })
    it("keeps a series group's average behind its progress", () => {
        expect(compactCardLine("★ 8,7", "24/36", null, 79)).toEqual({ meta: "24/36", score: "8,7" })
        expect(compactCardLine("★ 8,7 · 3 Teile", null, null, 98)).toEqual({ meta: "★ 8,7 · 3 Teile", score: null })
    })
    it("never cuts a number", () => {
        expect(compactCardLine("Kap. 5 / 120", null, null, small)).toEqual({ meta: "Kap. 5 / 120", score: null })
        expect(compactCardLine("Kap. 1088 / 1100", null, null, small)).toEqual({ meta: "1088/1100", score: null })
        expect(compactCardLine("Fall 1999", "1088/1100", null, small, 1.5)).toEqual({ meta: "1088", score: null })
        for (const fontScale of [1, 1.3, 1.5, 2]) for (const count of ["5/24", "44/170", "1088/1100"]) for (const score of [null, "10", "8,5"]) {
            const line = compactCardLine("Herbst 2023", count, score, small, fontScale)
            expect([count, count.split("/")[0]]).toContain(line.meta)
            expect(markWidth(line.meta, 12, fontScale) * 0.97 + (line.score ? 19 + markWidth(line.score, 12, fontScale) : 0)).toBeLessThanOrEqual(small)
        }
    })
})

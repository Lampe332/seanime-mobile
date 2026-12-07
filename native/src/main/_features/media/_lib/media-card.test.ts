import type { AL_BaseAnime, AL_BaseManga } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { CARD_SIZE_FACTORS, fitRowWidth, gridLayout, rowCardWidth } from "@/components/shared/cover-layout"
import { CARD_PILL, COVER_CHIP, coverChipsFit, cardAudioTabWidth, cardPillFit, cardPillWidth, cardScoreWidth, cardProgressBar, cardProgressLabel, cardSeasonLine, cardUnwatchedCount, mediaEntryHref, userScoreColor } from "./media-card"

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

    // the narrowest card: a 360dp phone's grid at the small card size; the widest common one: Home's row at large
    const smallest = gridLayout(360 - 32, false, 1, CARD_SIZE_FACTORS.small).width
    const room = (width: number) => width - 2 * CARD_PILL.inset
    const shown = (fit: ReturnType<typeof cardPillFit>, top: string | null, fontScale = 1) => cardPillWidth(fit.top ? top : null, fit.label, fontScale, fit.pad, fit.gap)

    it("fits on one line inside the smallest card, every digit kept", () => {
        for (const fontScale of [1, 1.15, 1.3])
            for (const [top, label] of [["139", "31/170"], ["12", "1234/1500"], [null, "7/-"], ["3", null], ["139", "999"]] as const) {
                const fit = cardPillFit(smallest, top, label, fontScale)
                expect(shown(fit, top, fontScale)).toBeLessThanOrEqual(room(smallest))
                expect(fit.label === null || label?.startsWith(fit.label)).toBe(true)
                expect(fit.top || fit.label).toBeTruthy()
            }
    })

    it("keeps the whole pill where it fits and gives up the count before the progress", () => {
        expect(cardPillFit(rowCardWidth(411), "139", "31/170")).toEqual({ top: true, label: "31/170", pad: 7, gap: 6 })
        expect(cardPillFit(fitRowWidth(rowCardWidth(411, CARD_SIZE_FACTORS.small), 411), "139", "31/170")).toMatchObject({ label: "31/170" })
        expect(cardPillFit(110, "139", "31/170")).toMatchObject({ top: true, label: "31/170", pad: 5 })
        expect(cardPillFit(smallest, "139", "31/170")).toMatchObject({ top: false, label: "31/170" })
        expect(cardPillFit(smallest, "12", "1234/1500")).toMatchObject({ top: false, label: "1234" })
    })

    it("keeps a visible gap to the score badge and never runs under it", () => {
        const small = fitRowWidth(rowCardWidth(411, CARD_SIZE_FACTORS.small), 411)
        expect(cardScoreWidth(90)).toBe(56)
        expect(cardScoreWidth(100)).toBe(56)
        expect(cardScoreWidth(95, 1.3)).toBeGreaterThan(56)
        // the device finding: a 105dp card, "▶ 4 | 3" beside "★ 9"; before, the badge sat on the "3"
        const ends = (fit: ReturnType<typeof cardPillFit>, top: string | null, fontScale = 1) => CARD_PILL.inset + shown(fit, top, fontScale)
        for (const width of [105, small, smallest, rowCardWidth(411)])
            for (const fontScale of [1, 1.3])
                for (const score of [90, 95, 100])
                    for (const [top, label] of [["4", "3"], ["139", "31/170"], ["12", "1234/1500"], [null, "7/-"]] as const) {
                        const badge = cardScoreWidth(score, fontScale)
                        const fit = cardPillFit(width, top, label, fontScale, badge)
                        if (fit.top || fit.label) expect(ends(fit, top, fontScale)).toBeLessThanOrEqual(width - badge - 4)
                        expect(fit.label === null || label?.startsWith(fit.label)).toBe(true)
                    }
        expect(cardPillFit(105, "4", "3", 1, cardScoreWidth(90))).toMatchObject({ top: false, label: "3" })
        // without a badge nothing changes
        expect(cardPillFit(105, "4", "3")).toEqual(cardPillFit(105, "4", "3", 1, 0))
        expect(cardPillFit(rowCardWidth(411), "139", "31/170", 1, cardScoreWidth(90))).toMatchObject({ label: "31/170" })
    })

    it("measures a compact card's smaller tabs beside SUB or SUB DUB (S22, Small: 98dp row, 79dp grid)", () => {
        expect(cardAudioTabWidth(false)).toBe(24)
        expect(cardAudioTabWidth(true)).toBe(48)
        // the device finding: a 98dp Home row card showed "8" beside SUB DUB though "8/10" fits
        expect(cardPillFit(98, null, "8/10", 1, cardAudioTabWidth(true), true)).toMatchObject({ label: "8/10" })
        expect(cardPillFit(98, null, "8/10", 1, cardAudioTabWidth(false), true)).toMatchObject({ label: "8/10" })
        expect(cardPillFit(79, null, "12/24", 1, cardAudioTabWidth(true), true)).toMatchObject({ label: "12" })
        expect(cardPillFit(79, null, "8/10", 1, cardAudioTabWidth(false), true)).toMatchObject({ label: "8/10" })
        expect(cardPillFit(79, "3", "8/10", 1, cardAudioTabWidth(true), true)).toMatchObject({ top: false, label: "8" })
        // P18: My lists, Small, 79dp beside SUB DUB showed "1…" and "4…"; now the count alone, beside SUB the whole progress
        expect(cardPillFit(79, null, "11/12", 1, cardAudioTabWidth(true), true)).toMatchObject({ label: "11" })
        expect(cardPillFit(79, null, "44/170", 1, cardAudioTabWidth(true), true)).toMatchObject({ label: "44" })
        expect(cardPillFit(79, null, "3/8", 1, cardAudioTabWidth(false), true)).toMatchObject({ label: "3/8" })
        // what is shown always fits beside the audio tab, every digit kept
        for (const width of [79, 98])
            for (const dub of [false, true])
                for (const [top, label] of [["4", "3"], ["139", "31/170"], [null, "12/24"]] as const) {
                    const audio = cardAudioTabWidth(dub)
                    const fit = cardPillFit(width, top, label, 1, audio, true)
                    expect(cardPillWidth(fit.top ? top : null, fit.label, 1, fit.pad, fit.gap, true)).toBeLessThanOrEqual(width - audio - 2)
                    expect(label.startsWith(fit.label ?? "-")).toBe(true)
                }
        // a progress too long for the corner keeps its own count rather than vanish (the left tab gives way)
        expect(cardPillFit(79, "12", "1234/1500", 1.3, cardAudioTabWidth(true, 1.3), true)).toMatchObject({ top: false, label: "1234" })
        // the normal size measures as before: 64dp for SUB DUB keeps a 98dp card at "8"
        expect(cardPillFit(98, null, "8/10", 1, 64)).toEqual(cardPillFit(98, null, "8/10", 1, 64, false))
        expect(cardPillFit(98, null, "8/10", 1, 64)).toMatchObject({ label: "8" })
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

describe("coverChipsFit (Stresstest 3)", () => {
    const base = { inset: 6, compact: false, library: false, score: "7.9", season: "S1", badge: null, tag: null, counted: false, audio: true, dub: true }
    const chipsWidth = (fit: ReturnType<typeof coverChipsFit>, s: string | null) => s ? s.length : 0

    it("keeps everything whole on a wide card", () => {
        const fit = coverChipsFit({ ...base, width: 180, badge: "3", tag: "12/24", counted: true })
        expect(fit).toMatchObject({ score: "7.9", season: "S1", badge: "3", tag: "12/24", audio: true, topPad: COVER_CHIP.normal.pad })
    })

    it("tightens the top row three across instead of cutting score or season", () => {
        const fit = coverChipsFit({ ...base, width: 104 })
        expect(fit).toMatchObject({ score: "7.9", season: "S1", topPad: COVER_CHIP.normal.tight })
    })

    it("lets the unread count go, then keeps only the progress's own number", () => {
        const fit = coverChipsFit({ ...base, width: 150, badge: "3", tag: "112/1100", counted: true })
        expect(fit.badge).toBeNull()
        expect(fit.tag).toBe("112")
        expect(chipsWidth(fit, fit.tag)).toBeLessThan("112/1100".length)
    })

    it("gives SUB/DUB way to the progress on a narrow card, never shows a cut mark", () => {
        const fit = coverChipsFit({ ...base, width: 104, tag: "12/24", counted: true })
        expect(fit.audio).toBe(false)
        expect(fit.tag).toBe("12/24")
    })

    it("drops a status word that does not fit beside SUB/DUB and keeps the audio chip", () => {
        const fit = coverChipsFit({ ...base, width: 104, tag: "Releasing", counted: false })
        expect(fit.tag).toBeNull()
        expect(fit.audio).toBe(true)
    })

    it("never returns a mark wider than the row at any width", () => {
        for (let width = 60; width <= 200; width += 4) {
            const fit = coverChipsFit({ ...base, width, library: true, season: "SPC", badge: "12", tag: "1100/1100", counted: true, fontScale: 1.3 })
            for (const mark of [fit.score, fit.season, fit.badge, fit.tag]) if (mark) expect(mark).not.toContain("…")
            if (fit.tag) expect(fit.tag.length).toBeLessThanOrEqual(9)
        }
    })
})

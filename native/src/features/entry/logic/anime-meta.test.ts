import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { APP_LANGUAGES, translate } from "@/lib/language/app-language"
import { navLabelWidth } from "@/lib/nav/nav-pill"
import { entryColumnWidth } from "@/lib/device/tablet-ui"
import { airingPeriod, airingYears, rankingBadges, rankingLabel, seasonOfMonth } from "./anime-meta"

const en = (e: string, _d: string) => e
const de = (_e: string, d: string) => d

describe("seasonOfMonth", () => {
    it("maps quarters", () => {
        expect([1, 3, 4, 6, 7, 9, 10, 12].map(seasonOfMonth)).toEqual(["WINTER", "WINTER", "SPRING", "SPRING", "SUMMER", "SUMMER", "FALL", "FALL"])
    })
    it("rejects missing or invalid months", () => {
        expect(seasonOfMonth(undefined)).toBeNull()
        expect(seasonOfMonth(0)).toBeNull()
        expect(seasonOfMonth(13)).toBeNull()
    })
})

describe("airingPeriod", () => {
    it("a title not out yet: its season or year when AniList knows one, else that the date is open", () => {
        expect(airingPeriod(en, { status: "NOT_YET_RELEASED", season: "SPRING", seasonYear: 2027, startDate: {} })).toBe("Spring 2027")
        expect(airingPeriod(en, { status: "NOT_YET_RELEASED", seasonYear: 2027, startDate: { year: null } })).toBe("2027")
        expect(airingPeriod(en, { status: "NOT_YET_RELEASED", startDate: {} })).toBe("Release date TBA")
        expect(airingPeriod(de, { status: "NOT_YET_RELEASED" })).toBe("Termin noch offen")
        expect(airingPeriod(en, { status: "FINISHED" })).toBe("")
    })
    it("one season", () => {
        const media = { status: "FINISHED", startDate: { year: 2024, month: 1 }, endDate: { year: 2024, month: 3 } }
        expect(airingPeriod(en, media)).toBe("Winter 2024")
        expect(airingPeriod(de, media)).toBe("Winter 2024")
    })
    it("several seasons within one year names the year once", () => {
        const media = { status: "FINISHED", startDate: { year: 2024, month: 4 }, endDate: { year: 2024, month: 12 } }
        expect(airingPeriod(en, media)).toBe("Spring – Fall 2024")
        expect(airingPeriod(de, media)).toBe("Frühling – Herbst 2024")
    })
    it("over years shows both seasons and years", () => {
        const media = { status: "FINISHED", startDate: { year: 2017, month: 10 }, endDate: { year: 2020, month: 6 } }
        expect(airingPeriod(en, media)).toBe("Fall 2017 – Spring 2020")
    })
    it("year change December to January", () => {
        const media = { status: "FINISHED", startDate: { year: 2023, month: 12 }, endDate: { year: 2024, month: 1 } }
        expect(airingPeriod(en, media)).toBe("Fall 2023 – Winter 2024")
        expect(airingPeriod(de, media)).toBe("Herbst 2023 – Winter 2024")
    })
    it("running without end", () => {
        const media = { status: "RELEASING", startDate: { year: 2025, month: 10 }, endDate: {} }
        expect(airingPeriod(en, media)).toBe("Since Fall 2025")
        expect(airingPeriod(de, media)).toBe("Seit Herbst 2025")
        expect(airingPeriod(en, { ...media, status: "HIATUS" })).toBe("Since Fall 2025")
    })
    it("not yet released shows the start season only", () => {
        expect(airingPeriod(en, { status: "NOT_YET_RELEASED", startDate: { year: 2026, month: 7 }, endDate: { year: 2026, month: 9 } })).toBe("Summer 2026")
    })
    it("missing month falls back to AniList's season", () => {
        expect(airingPeriod(en, { status: "RELEASING", season: "SPRING", seasonYear: 2025, startDate: { year: 2025 } })).toBe("Since Spring 2025")
        expect(airingPeriod(en, { status: "FINISHED", season: "SUMMER", seasonYear: 2019, startDate: { year: 2019 }, endDate: { year: 2019, month: 12 } }))
            .toBe("Summer – Fall 2019")
    })
    it("AniList's season wins over the month: a start in late September or in December", () => {
        expect(airingPeriod(en, { status: "FINISHED", season: "FALL", seasonYear: 2023, startDate: { year: 2023, month: 9 }, endDate: { year: 2024, month: 3 } }))
            .toBe("Fall 2023 – Winter 2024")
        expect(airingPeriod(en, { status: "RELEASING", season: "WINTER", seasonYear: 2025, startDate: { year: 2024, month: 12 } })).toBe("Since Winter 2025")
    })
    it("an end before AniList's season leaves the start alone", () => {
        const special = { status: "FINISHED", season: "FALL", seasonYear: 2023, startDate: { year: 2023, month: 9 }, endDate: { year: 2023, month: 9 } }
        expect(airingPeriod(en, special)).toBe("Fall 2023")
        const december = { status: "FINISHED", season: "WINTER", seasonYear: 2024, startDate: { year: 2023, month: 12 }, endDate: { year: 2023, month: 12 } }
        expect(airingPeriod(en, december)).toBe("Winter 2024")
        expect(airingYears(en, december)).toBe("2024")
    })
    it("only years known", () => {
        expect(airingPeriod(en, { status: "FINISHED", startDate: { year: 2017 }, endDate: { year: 2020 } })).toBe("2017–2020")
        expect(airingPeriod(en, { status: "FINISHED", startDate: { year: 2017 }, endDate: { year: 2017 } })).toBe("2017")
        expect(airingPeriod(en, { status: "FINISHED", startDate: { year: 2017, month: 10 }, endDate: { year: 2020 } })).toBe("Fall 2017 – 2020")
    })
    it("nothing known", () => {
        expect(airingPeriod(en, { status: "FINISHED" })).toBe("")
        expect(airingPeriod(en, { status: "CANCELLED", startDate: {} })).toBe("")
    })
})

describe("rankingBadges", () => {
    it("no rankings", () => {
        expect(rankingBadges(undefined)).toEqual([])
        expect(rankingBadges([])).toEqual([])
    })
    it("prefers the all-time place within #100", () => {
        const badges = rankingBadges([
            { type: "POPULAR", rank: 45, allTime: true },
            { type: "POPULAR", rank: 2, allTime: false, season: "WINTER", year: 2024 },
        ])
        expect(badges).toEqual([{ type: "POPULAR", rank: 45, allTime: true, season: null, year: null }])
        expect(rankingLabel(en, badges[0])).toBe("#45 most popular of all time")
        expect(rankingLabel(de, badges[0])).toBe("Platz 45 der beliebtesten aller Zeiten")
    })
    it("falls back to the best season or year place within #10", () => {
        const badges = rankingBadges([
            { type: "POPULAR", rank: 101, allTime: true },
            { type: "POPULAR", rank: 7, allTime: false, season: "WINTER", year: 2024 },
            { type: "POPULAR", rank: 9, allTime: false, year: 2024 },
            { type: "RATED", rank: 3, allTime: false, year: 2024 },
        ])
        expect(badges.map(b => rankingLabel(en, b))).toEqual(["#7 most popular of Winter 2024", "#3 highest rated of 2024"])
        expect(badges.map(b => rankingLabel(de, b))).toEqual(["Platz 7 der beliebtesten im Winter 2024", "Platz 3 der bestbewerteten 2024"])
    })
    it("ranks just over the limits give no badge", () => {
        expect(rankingBadges([
            { type: "POPULAR", rank: 101, allTime: true },
            { type: "RATED", rank: 11, allTime: false, year: 2024 },
        ])).toEqual([])
        expect(rankingBadges([
            { type: "RATED", rank: 100, allTime: true },
            { type: "POPULAR", rank: 10, allTime: false, season: "FALL", year: 2023 },
        ]).map(b => rankingLabel(en, b))).toEqual(["#10 most popular of Fall 2023", "#100 highest rated of all time"])
    })
    it("one badge per kind at most", () => {
        expect(rankingBadges([
            { type: "RATED", rank: 5, allTime: true },
            { type: "RATED", rank: 12, allTime: true },
            { type: "RATED", rank: 1, allTime: false, year: 2020 },
        ])).toHaveLength(1)
    })
})

describe("airingYears", () => {
    it("years only for the New head's one meta line", () => {
        expect(airingYears(en, { status: "FINISHED", startDate: { year: 2017, month: 10 }, endDate: { year: 2021, month: 3 } })).toBe("2017–2021")
        expect(airingYears(en, { status: "FINISHED", startDate: { year: 2019, month: 1 }, endDate: { year: 2019, month: 9 } })).toBe("2019")
        expect(airingYears(de, { status: "RELEASING", startDate: { year: 2024, month: 4 } })).toBe("Seit 2024")
        expect(airingYears(en, { status: "NOT_YET_RELEASED", season: "SPRING", seasonYear: 2027, startDate: {} })).toBe("Spring 2027")
    })
})

describe("the ranking chip in the tablet's left column (V3-10)", () => {
    // the chip's padding, its icon and the gap beside it, at the system's text size 1.3
    const size = 12 * 1.3
    const room = entryColumnWidth(1000) - 2 * 10 - 13 - 6 - 2
    const badge = { type: "RATED", rank: 54, allTime: true, season: null, year: null } as const
    it("is wider than the column in one line, but none of its words is", () => {
        expect(navLabelWidth(rankingLabel(de, badge), size)).toBeGreaterThan(room)
        for (const { value } of APP_LANGUAGES) {
            const label = rankingLabel((e, d) => translate(value, e, d), badge)
            for (const word of label.split(" ")) {
                // Chinese, Japanese and Thai break inside a run
                if (!["zh", "ja", "th"].some(code => value.startsWith(code))) expect(navLabelWidth(word, size), `${value}: ${word}`).toBeLessThanOrEqual(room)
            }
        }
    })
    it("so the chip ends at the column and its words wrap; the phone's stays as it was", () => {
        const source = readFileSync(join(__dirname, "../entry-facts.tsx"), "utf8")
        expect(source).toContain(`wide ? "max-w-full px-2.5 py-1" : "px-3"`)
        expect(source).toContain(`wide ? "shrink text-[12px]" : "text-[13px]"`)
    })
})

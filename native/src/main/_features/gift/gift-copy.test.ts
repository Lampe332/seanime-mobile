// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import type { GiftMedia } from "@/lib/winter/winter-gift"
import { describe, expect, it } from "vitest"
import { giftLink, giftPageLayout, openTextHeight, giftPageText, type GiftPageState } from "./gift-copy"

// t() takes the context off an English text
const en = (text: string) => text.replace(/^\[\w+\] /, "")
const de = (_: string, text: string) => text
const media = (over: object = {}) => ({ id: 1, title: { userPreferred: "Night Train" }, genres: ["Adventure", "Drama"], seasonYear: 2019, episodes: 12, ...over }) as unknown as GiftMedia
const seconds = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime() / 1000

const base: GiftPageState = {
    title: "Night Train", kind: "ANIME", media: media(), popular: false, createdAt: seconds(2024, 3, 16), today: "2026-12-24",
    opened: false, bowOpen: false, passing: false, reduced: false, canExchange: true, canPass: true, canShare: true,
}
const page = (over: Partial<GiftPageState> = {}, t: Parameters<typeof giftPageText>[0] = en, language = "en") => giftPageText(t, language, { ...base, ...over })

describe("the wrapped gift", () => {
    it("asks what is in it, and the line changes once the bow is open", () => {
        expect(page()).toMatchObject({ heading: "What could it be?", line: "Shake your phone or pull the bow.", buttons: ["unwrap"] })
        expect(page({ bowOpen: true }).line).toBe("Pull off the paper.")
        expect(page({}, de, "de")).toMatchObject({ heading: "Was ist wohl drin?", line: "Schüttle dein Handy oder zieh an der Schleife." })
    })

    it("does not ask for movement when motion is reduced", () => {
        expect(page({ reduced: true }).line).toBeNull()
        expect(page({ reduced: true, bowOpen: true }).line).toBeNull()
    })

    it("carries the month on the tag, and none without a date", () => {
        expect(page().tag).toEqual({ label: "On your list since", value: "March 2024" })
        expect(page().tagSpoken).toBe("On your list since March 2024")
        expect(page({}, de, "de").tag).toEqual({ label: "Auf deiner Liste seit", value: "März 2024" })
        expect(page({ createdAt: null })).toMatchObject({ tag: null, tagSpoken: null })
    })

    it("says on the tag that a popular title is not on the list, on two lines", () => {
        expect(page({ popular: true, createdAt: null })).toMatchObject({ tag: { label: "Not on", value: "your list yet" }, tagSpoken: "Not on your list yet" })
        expect(page({ popular: true, createdAt: null }, de, "de").tag).toEqual({ label: "Noch nicht", value: "auf deiner Liste" })
        // a language without spaces keeps it on one line
        expect(page({ popular: true, createdAt: null }, () => "まだリストにありません", "ja").tag).toEqual({ label: "", value: "まだリストにありません" })
    })

    it("hints at genre, year and episodes, with the singular for one", () => {
        expect(page().hints).toEqual(["Adventure", "2019", "12 episodes"])
        expect(page({ media: media({ episodes: 1 }) }).hints[2]).toBe("1 episode")
        expect(page({ media: media({ episodes: 1 }) }, de, "de").hints).toEqual(["Abenteuer", "2019", "1 Folge"])
        expect(page({ media: media({ episodes: 1122 }) }, de, "de").hints[2]).toBe("1.122 Folgen")
        expect(page({ media: media({ genres: [], seasonYear: undefined, episodes: undefined }) }).hints).toEqual([])
    })
})

describe("the unwrapped gift", () => {
    it("shows the title and for how long it waited, from 30 days on", () => {
        expect(page({ opened: true })).toMatchObject({ heading: "Night Train", line: "On your list for 1,013 days and never started.", tag: null })
        expect(page({ opened: true }, de, "de").line).toBe("Seit 1.013 Tagen auf deiner Liste und nie angefangen.")
        expect(page({ opened: true, createdAt: seconds(2026, 11, 24) }).line).toBe("On your list for 30 days and never started.")
        expect(page({ opened: true, createdAt: seconds(2026, 11, 25) }).line).toBeNull()
        expect(page({ opened: true, createdAt: null }).line).toBeNull()
    })

    it("has only the buttons that lead somewhere", () => {
        expect(page({ opened: true }).buttons).toEqual(["open", "exchange", "pass"])
        expect(page({ opened: true, canExchange: false }).buttons).toEqual(["open", "pass"])
        expect(page({ opened: true, canPass: false }).buttons).toEqual(["open", "exchange"])
        expect(page({ opened: true, canExchange: false, canPass: false }).buttons).toEqual(["open"])
    })

    it("names the button after the kind", () => {
        expect(page({ opened: true }).labels.open).toBe("Open anime")
        expect(page({ opened: true, kind: "MANGA" }, de, "de").labels.open).toBe("Manga öffnen")
    })
})

describe("passing one on", () => {
    it("tells whom it is for, without the own date", () => {
        expect(page({ passing: true })).toMatchObject({ heading: "What could it be?", line: "One of your favorites. Hand your phone to someone next to you.", tag: null, buttons: ["unwrap"] })
        expect(page({ passing: true, reduced: true }).line).toBe("One of your favorites. Hand your phone to someone next to you.")
        expect(page({ passing: true, bowOpen: true }).line).toBe("Pull off the paper.")
    })

    it("offers sharing and the way back once it is open", () => {
        expect(page({ passing: true, opened: true })).toMatchObject({ heading: "Night Train", line: null, buttons: ["share", "back"] })
        expect(page({ passing: true, opened: true, canShare: false }).buttons).toEqual(["back"])
    })
})

describe("the link to share", () => {
    it("is the AniList page of the title", () => {
        expect(giftLink("ANIME", 21)).toBe("https://anilist.co/anime/21")
        expect(giftLink("MANGA", 30013)).toBe("https://anilist.co/manga/30013")
        expect(giftLink("ANIME", 2 ** 31 + 5)).toBeNull()
    })
})

describe("where things stand", () => {
    const at = (width: number, height: number, over: object = {}) => giftPageLayout({ width, height, top: 92, bottom: 130, header: 60, fontScale: 1, ...over })

    it("fits parcel, text and buttons on a phone, wrapped and open", () => {
        for (const [w, h] of [[412, 915], [360, 780], [390, 844]]) {
            const l = at(w, h)
            expect(l.wide).toBe(false)
            expect(l.parcelTop + l.parcel * 1.5 + 52 + 130).toBeLessThanOrEqual(h)
            expect(l.parcelTop - l.rise + l.parcel * 1.5 + l.text + 114 + 130).toBeLessThanOrEqual(h)
            // the snow on the cover stays under the close button
            expect(l.parcelTop - l.rise).toBeGreaterThanOrEqual(92 + 35 * l.parcel / 250)
        }
        expect(at(412, 915).parcel).toBe(250)
    })

    it("puts the parcel beside the text in landscape, clear of the close button", () => {
        const l = at(915, 412, { top: 60, bottom: 88 })
        expect(l).toMatchObject({ wide: true, rise: 0 })
        expect(l.centre - l.parcel / 2).toBeGreaterThan(72)
        expect(l.centre + l.parcel * .75).toBeLessThan(l.textLeft)
    })

    it("grows on a tablet and never gets smaller than 160 with large text", () => {
        expect(at(800, 1280, { bottom: 40 }).parcel).toBe(320)
        expect(at(360, 640, { fontScale: 2, header: 150 }).parcel).toBe(160)
    })

    it("stacks the two small buttons once the text is large", () => {
        expect(at(412, 915).stacked).toBe(false)
        expect(at(412, 915, { fontScale: 1.3 }).stacked).toBe(true)
        expect(at(412, 915, { fontScale: Math.fround(1.3) }).stacked).toBe(true)
        expect(at(915, 412).stacked).toBe(false)
        expect(at(915, 412, { fontScale: Math.fround(1.15) }).stacked).toBe(true)
    })
})

describe("the open text", () => {
    it("counts the lines and makes the parcel smaller for a long title", () => {
        const short = openTextHeight("Night train", null, 372, 1), long = openTextHeight("A".repeat(80), "b".repeat(53), 372, 1)
        expect([short, long]).toEqual([30, 140])
        const page = { width: 412, height: 915, top: 98, bottom: 124, header: 60, fontScale: 1 }
        expect(giftPageLayout({ ...page, openText: long }).parcel).toBeLessThan(giftPageLayout({ ...page, openText: short }).parcel)
    })
})

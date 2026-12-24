import { APP_LANGUAGES, type AppLanguage, translate } from "@/lib/app-language"
import { vc_initialSettings, type VideoCoreSettings } from "@/main/_features/video-core/video-core.atoms"
import { describe, expect, it } from "vitest"
import { textRoom } from "./control-sizes"
import type { PlayerTrack } from "./player-logic"
import { CAPTION_BACKGROUND_OPACITIES, CAPTION_SHADOWS, captionLook, optionText, PHONE_LANGUAGES, subtitleLook, subtitleLookProperties, withCaptionLook, withSubtitleLook } from "./player-menu-logic"
import {
    CARD_PAD, chipColumns, HEIGHT_MAX, HEIGHT_MIN, labelRoom, languageRows, LOOK_COLORS, lookLayout, lookRows, menuEntries, menuWindow, pairsFit, resetLook, SHEET_PICTURE_TOP, sheetPictureAlign, sizePercent, stepDelay,
    stepHeight, stepPercent, switchRoom, WINDOW_HEAD, WINDOW_HEIGHT, WINDOW_PAD, WINDOW_ROW, withSizePercent,
    fromOtherSource,
    withStreamLanguages,
} from "./player-window-layout"

const none = { top: 0, right: 0, bottom: 0, left: 0 }
const phone = { width: 412, height: 915 }
const settings: VideoCoreSettings = { ...vc_initialSettings }
const track = (id: number, type: "audio" | "sub", lang: string, title = ""): PlayerTrack => ({ id, type, lang, title, isDefault: false }) as PlayerTrack
const codesOf = (name: string) => PHONE_LANGUAGES.find(language => language.en === name)?.codes ?? ""

const languages: AppLanguage[] = APP_LANGUAGES.map(language => language.value)

describe("menuWindow", () => {
    const at = (width: number, height: number, more: Partial<Parameters<typeof menuWindow>[0]> = {}) =>
        menuWindow({ screen: { width, height }, insets: none, isTablet: false, languages: true, ...more })

    it("stands at the top in landscape and leaves the bottom to the subtitle", () => {
        expect(at(915, 412)).toEqual({ kind: "wide", top: 8, left: 8, width: 899, height: 292, lookWidth: 500 })
        expect(at(915, 412, { languages: false })).toEqual(at(915, 412))
    })
    it("keeps clear of a cut-out", () => {
        const area = at(915, 412, { insets: { ...none, left: 40 } })
        expect(area.left).toBe(40)
        expect(area.left + area.width).toBeLessThanOrEqual(907)
    })
    it("narrows the look under 860dp and scrolls the portrait content under 720dp", () => {
        expect(at(860, 400)).toMatchObject({ kind: "wide", lookWidth: 500 })
        expect(at(859, 400)).toMatchObject({ kind: "wide", lookWidth: 440 })
        expect(at(720, 360)).toMatchObject({ kind: "wide", lookWidth: 440 })
        expect(at(719, 360)).toMatchObject({ kind: "narrow", height: 292 })
    })
    it("stands under the top bar at the right on a tablet", () => {
        const area = at(1280, 800, { isTablet: true })
        expect(area).toMatchObject({ kind: "wide", top: 66, width: 900, height: 292 })
        expect(area.left + area.width).toBe(1280 - 24)
    })
    it("shows five whole rows on every tablet, with large text too (stress test 23.12.: the fifth was cut in half)", () => {
        for (const [width, height] of [[1280, 800], [1280, 752], [960, 600]]) for (const fontScale of [1, 1.15, 1.3]) {
            const area = at(width, height, { isTablet: true, languages: false, fontScale })
            // a label of two lines with its padding
            const row = Math.max(WINDOW_ROW, 2 * 19 * fontScale + 8)
            expect(area.height).toBeGreaterThanOrEqual(4 + WINDOW_HEAD + 5 * row + 8)
            expect(area.top + area.height).toBeLessThanOrEqual(height - 8)
        }
        // a torrent episode in the library brings a sixth row
        expect(at(1280, 800, { isTablet: true, languages: false, rows: 6 }).height).toBeGreaterThanOrEqual(4 + WINDOW_HEAD + 6 * WINDOW_ROW + 8)
        expect(at(915, 412, { fontScale: 1.3, rows: 6 }).height).toBe(WINDOW_HEIGHT)
    })
    it("is a sheet in portrait that never covers the picture above it", () => {
        for (const [width, height] of [[412, 915], [412, 800], [360, 740], [800, 1280]]) {
            const area = at(width, height)
            expect(area.kind).toBe("sheet")
            expect(area.top + area.height).toBe(height)
            expect(area.top).toBeGreaterThanOrEqual(SHEET_PICTURE_TOP + Math.round(width * 9 / 16))
        }
        expect(at(412, 915).height).toBe(643)
        expect(at(412, 915, { languages: false }).height).toBe(772)
        expect(at(360, 640, { languages: false }).height).toBe(592)
    })
    it("gives the keyboard its room", () => {
        expect(at(915, 412, { keyboard: 200 }).height).toBe(196)
        const sheet = at(412, 915, { keyboard: 300, languages: false })
        expect(sheet.top).toBe(48)
        expect(sheet.top + sheet.height).toBe(615)
    })
})

describe("languageRows", () => {
    const tracks = [track(1, "audio", "jpn"), track(2, "audio", "fre"), track(1, "sub", "eng"), track(2, "sub", "spa")]

    const names = (rows: { en: string }[]) => rows.map(row => row.en)

    it("puts the app's language, the stored wish and English on top, not German for everyone", () => {
        const { wishes, others, missing } = languageRows(tracks, "sub", codesOf("Japanese"), "", "fr")
        expect(wishes.map(wish => [wish.en, wish.track?.id ?? null])).toEqual([["French", null], ["Japanese", null], ["English", 1]])
        expect(others.map(other => other.lang)).toEqual(["spa"])
        expect(names(missing)).toEqual(["German"])
        expect(names(languageRows(tracks, "sub", "", "", "de").wishes)).toEqual(["German", "English"])
        expect(names(languageRows(tracks, "sub", "none", "", "en").wishes)).toEqual(["English"])
    })
    it("starts the audio with Japanese", () => {
        const { wishes, others, missing } = languageRows(tracks, "audio", codesOf("Japanese"), "", "ru")
        expect(names(wishes)).toEqual(["Japanese", "Russian", "English"])
        expect(others.map(other => other.lang)).toEqual(["fre"])
        expect(names(missing)).toEqual(["German"])
    })
    it("knows every app language and keeps the settings' code lists", () => {
        for (const [app, name] of [["en", "English"], ["de", "German"], ["fr", "French"], ["es", "Spanish"], ["ru", "Russian"], ["pt-BR", "Portuguese"],
            ["ja", "Japanese"], ["ko", "Korean"], ["zh-Hans", "Chinese"]]) expect(languageRows([], "sub", "", "", app).wishes[0].en).toBe(name)
        expect(languageRows([], "sub", "", "", "de").wishes[0].codes).toBe(codesOf("German"))
        expect(languageRows([], "sub", "", "", "pt-BR").wishes[0].codes).toBe("pt-br,pt,por,portuguese")
    })
    it("shows a language of the three with a track among the others, never twice", () => {
        const { wishes, others, missing } = languageRows([track(1, "sub", "ger"), track(2, "sub", "spa")], "sub", "", "", "en")
        expect(names(wishes)).toEqual(["English"])
        expect(others.map(other => other.id)).toEqual([1, 2])
        expect(names(missing)).toEqual(["Japanese"])
    })
    it("marks a missing one chosen for the next episodes", () => {
        expect(languageRows(tracks, "sub", codesOf("German")).wishes.map(wish => [wish.en, wish.next])).toEqual([["English", false], ["German", true]])
        expect(languageRows(tracks, "sub", codesOf("English")).wishes.map(wish => wish.next)).toEqual([false])
    })
    it("shows every other track once, a second one of a wish language too", () => {
        const two = [track(1, "sub", "ger", "Signs"), track(2, "sub", "ger", "Full")]
        const { wishes, others } = languageRows(two, "sub", "", "signs", "de")
        expect(wishes[0].track?.id).toBe(2)
        expect(others.map(other => other.id)).toEqual([1])
    })
    it("says of no language that it is missing while a track does not tell its own (H1-B1)", () => {
        const { wishes, others, missing } = languageRows([track(1, "audio", "")], "audio", codesOf("Japanese"), "", "de")
        expect([wishes, others.map(other => other.id), missing]).toEqual([[], [1], []])
        expect(languageRows([track(1, "audio", "und")], "audio", "", "", "de")).toMatchObject({ wishes: [], missing: [] })
        // a known one beside it stays on top; the other type's tracks do not count
        const mixed = languageRows([track(1, "audio", ""), track(2, "audio", "ger"), track(1, "sub", "eng")], "audio", "", "", "de")
        expect([names(mixed.wishes), mixed.others.map(other => other.id), mixed.missing]).toEqual([["German"], [1], []])
        expect(names(languageRows([track(1, "audio", ""), track(1, "sub", "eng")], "sub", "", "", "de").wishes)).toEqual(["German", "English"])
    })
})

describe("pairsFit", () => {
    const rowsIn = (language: AppLanguage) => [
        { label: translate(language, "Picture in picture", "Bild im Bild") },
        { label: translate(language, "Cast to a TV", "Auf Fernseher übertragen") },
        { label: translate(language, "Open in another player", "In anderem Player öffnen"), chevron: true },
        { label: translate(language, "Save this episode", "Diese Folge speichern") },
        { label: translate(language, "Advanced", "Erweitert"), chevron: true },
    ]

    it("gives each row the full width on a phone where a label would wrap (H1-O1)", () => {
        expect(pairsFit(rowsIn("de"), 412)).toBe(false)
        expect(pairsFit(rowsIn("de"), 360)).toBe(false)
        expect(pairsFit(rowsIn("en"), 412)).toBe(false)
    })
    it("keeps the pairs where every label fits: short words, an upright tablet", () => {
        expect(pairsFit([{ label: "Bild im Bild" }, { label: "Speichern", chevron: true }], 412)).toBe(true)
        for (const language of languages) expect(pairsFit(rowsIn(language), 800, 1.3)).toBe(true)
    })
    it("never wraps a label, in any app language, with large text too", () => {
        for (const language of languages) for (const width of [360, 412, 480, 600, 800]) for (const scale of [1, 1.3]) {
            const rows = rowsIn(language)
            const longest = Math.max(...rows.map(row => textRoom(row.label, 15, scale) + (row.chevron ? 24 : 0)))
            // 8 beside the window, 12 beside the row, icon 20 with its gap of 8
            const paired = pairsFit(rows, width, scale)
            // the full width is the most there is: only large text on the smallest phone comes to its very end
            if (!paired && width === 360 && scale > 1) continue
            const room = (width - 16) / (paired ? 2 : 1) - 24 - 28
            expect(longest, `${language} ${width} ${scale}`).toBeLessThanOrEqual(room)
        }
    })
})

describe("sheetPictureAlign", () => {
    it("puts the picture's top where the sheet leaves it free", () => {
        const align = sheetPictureAlign(915, 232, 40)
        // mpv: top = strip * (align + 1) / 2
        expect((915 - 232) * (align + 1) / 2).toBeCloseTo(40, 0)
        expect(sheetPictureAlign(915, 232, 0)).toBe(-1)
        expect(sheetPictureAlign(915, 900, 40)).toBe(0)
        expect(sheetPictureAlign(412, 412, 40)).toBe(0)
    })
})

describe("size, height and delay", () => {
    it("draws larger for a larger percent on every picture, the card too", () => {
        const drawn = (percent: number, pictureHeight: number | null) => {
            const list = subtitleLookProperties(withSizePercent(settings, "text", percent, phone), "text", 0, undefined, phone, pictureHeight)
            return Number(list.find(([name]) => name === "sub-font-size")?.[1])
        }
        for (const pictureHeight of [null, 223, 412]) {
            const usual = drawn(100, pictureHeight)
            expect(drawn(110, pictureHeight) / usual).toBeCloseTo(1.1, 1)
            expect(drawn(90, pictureHeight) / usual).toBeCloseTo(0.9, 1)
        }
        expect(drawn(110, 223)).toBeGreaterThan(drawn(100, 223))
    })
    it("steps the size by ten percent between 50 and 200", () => {
        expect(stepPercent(100, 1)).toBe(110)
        expect(stepPercent(100, -1)).toBe(90)
        expect(stepPercent(104, 1)).toBe(110)
        expect(stepPercent(104, -1)).toBe(100)
        expect(stepPercent(200, 1)).toBeNull()
        expect(stepPercent(50, -1)).toBeNull()
    })
    it("stores what it shows, for plain text and ASS apart", () => {
        for (const screen of [null, { width: 412, height: 915 }]) for (let percent = 50; percent <= 200; percent += 10) {
            const text = withSizePercent(settings, "text", percent, screen)
            expect(sizePercent(text, "text", screen)).toBe(percent)
            expect(text.subtitleScale).toBe(settings.subtitleScale)
            const ass = withSizePercent(settings, "ass", percent, screen)
            expect(sizePercent(ass, "ass", screen)).toBe(percent)
            expect(ass.captionCustomization).toEqual(settings.captionCustomization)
        }
    })
    it("stores no size of its own at 100 %", () => {
        const back = withSizePercent(withSizePercent(settings, null, 150, null), null, 100, null)
        expect(back.captionCustomization?.fontSize).toBeUndefined()
    })
    it("stops the height at its limits", () => {
        expect(stepHeight(0, 1)).toBe(1)
        expect(stepHeight(HEIGHT_MAX, 1)).toBeNull()
        expect(stepHeight(HEIGHT_MIN, -1)).toBeNull()
    })
    it("adds up the delay without rounding dirt", () => {
        expect(stepDelay(0.1, 0.1)).toBe(0.2)
        expect(stepDelay(0.3, -0.1)).toBe(0.2)
        expect(Object.is(stepDelay(0.1, -0.1), 0)).toBe(true)
    })
})

describe("subtitle look", () => {
    it("resets the look and leaves the languages and the blacklist alone", () => {
        const languages = { preferredSubtitleLanguage: codesOf("German"), preferredAudioLanguage: codesOf("Japanese"), preferredSubtitleBlacklist: "signs" }
        const changed = {
            ...withSubtitleLook(withCaptionLook({ ...settings, ...languages }, { textColor: "#FFFF00", fontSize: 40, bold: true }), { enabled: true, outline: 3 }),
            subtitleHeight: 3, subtitleScale: 1.5, subtitleDelay: 0.5,
        }
        const reset = resetLook(changed)
        expect(reset).toMatchObject({ ...languages, subtitleHeight: 0, subtitleScale: 1, subtitleDelay: 0 })
        expect(captionLook(reset)).toEqual(captionLook({ ...settings, captionCustomization: {} }))
        expect(subtitleLook(reset).enabled).toBe(false)
    })
    it("offers eight colours", () => {
        expect(LOOK_COLORS).toHaveLength(8)
        expect(LOOK_COLORS.every(option => option.value === option.value.toUpperCase())).toBe(true)
    })
    it("keeps size, height and delay for an episode with several styles of its own", () => {
        expect(lookRows("ass", true, 4)).toEqual({ place: true, size: true, style: false, background: false, own: true })
        expect(lookRows("ass", true, 1)).toMatchObject({ style: true, own: false })
        expect(lookRows(null, true, 0)).toMatchObject({ place: true, size: false, style: false })
        expect(lookRows("ass", false, 4)).toMatchObject({ place: false, size: false, style: false, own: false })
    })
})

describe("the look's rows", () => {
    const layoutIn = (language: AppLanguage, width: number, wide: boolean, fontScale: number) => {
        const say = (en: string, de: string) => translate(language, en, de)
        const rows = [say("Delay", "Versatz"), say("Text color", "Textfarbe"), say("Background", "Hintergrund"), say("Shadow", "Schatten"), say("Outline", "Kontur")]
        const layout = lookLayout({ labels: { size: say("Size", "Größe"), height: say("Subtitle height", "Höhe"), rows }, width, wide, fontScale })
        const background = CAPTION_BACKGROUND_OPACITIES.map(option => option.value === 0 ? say("None", "Ohne") : `${option.value * 100} %`)
        const shadow = CAPTION_SHADOWS.map(option => option.value === 0 ? say("None", "Ohne") : optionText(option, say))
        const shadowRoom = layout.control - (wide ? switchRoom(say("Bold", "Fett"), fontScale) : 0)
        const chips = [{ names: background, room: layout.control }, { names: shadow, room: shadowRoom }]
        const lines = chips.map(({ names, room }) => names.length / chipColumns(names, room, fontScale))
        return { layout, rows, chips, lines: (wide && layout.size !== null ? 1 : 2) + 2 + lines[0] + lines[1] }
    }

    it("cuts no word of a chip or a label, in any app language, with large text too", () => {
        for (const language of languages) for (const fontScale of [1, 1.3]) {
            for (const [width, wide] of [[360 - 40, false], [412 - 40, false], [800 - 40, false], [440 - 24, true], [500 - 24, true]] as const) {
                const { layout, rows, chips } = layoutIn(language, width, wide, fontScale)
                if (layout.label !== null) for (const row of rows) expect(labelRoom(row, 14, fontScale), `${language} ${row}`).toBeLessThanOrEqual(layout.label)
                for (const { names, room } of chips) {
                    const columns = chipColumns(names, room, fontScale)
                    const words = names.map(name => textRoom(name, 13, fontScale) + 16)
                    if (columns === names.length) expect(words.reduce((sum, word) => sum + word + 4, -4), language).toBeLessThanOrEqual(room)
                    else expect(Math.max(...words), `${language} ${width} ${fontScale} ${names}`).toBeLessThanOrEqual((room - 4 * (columns - 1)) / columns)
                }
            }
        }
    })
    it("gives the longest label its real width: \"Background\" broke before its last letter", () => {
        // measured in the app's font at 14dp (Inter Regular)
        const real: [AppLanguage, number][] = [["en", 80.1], ["fr", 62.1], ["id", 74.5], ["it", 77.8], ["ru", 68.6], ["tr", 58.1], ["vi", 34.4]]
        for (const [language, width] of real) expect(layoutIn(language, 440 - 24, true, 1).layout.label, language).toBeGreaterThanOrEqual(width)
    })
    it("shows every row on a tablet without scrolling", () => {
        const over: string[] = []
        for (const language of languages) for (const fontScale of [1, 1.3]) {
            const area = menuWindow({ screen: { width: 1280, height: 800 }, insets: none, isTablet: true, languages: true, fontScale })
            const { lines, layout } = layoutIn(language, area.lookWidth - 2 * CARD_PAD, true, fontScale)
            const fits = layout.label !== null && 4 + WINDOW_HEAD + lines * WINDOW_ROW + WINDOW_PAD <= area.height
            if (!fits) over.push(`${language} ${fontScale}: ${lines} ${JSON.stringify(layout)}`)
        }
        expect(over).toEqual([])
    })
    it("keeps a label to two lines and never breaks a word", () => {
        expect(labelRoom("Subtitle height", 14)).toBe(textRoom("Subtitle", 14))
        expect(labelRoom("Hintergrund", 14)).toBe(textRoom("Hintergrund", 14))
    })
    it("gives chips fewer columns before it cuts a word", () => {
        expect(chipColumns(["a", "b", "c", "d"], 300)).toBe(4)
        expect(chipColumns(["Nessuno", "25 %", "50 %", "70 %", "80 %", "100 %"], 250)).toBe(3)
        expect(chipColumns(["Very long word", "b", "c", "d"], 120)).toBe(1)
    })
    it("wraps \"Background\" with large text, where \"100 %\" was cut, and keeps one row otherwise", () => {
        const names = ["None", "25 %", "50 %", "70 %", "80 %", "100 %"]
        expect(chipColumns(names, 357, 1.3)).toBe(3)
        expect(chipColumns(names, 324)).toBe(6)
        expect(chipColumns(names, 384)).toBe(6)
    })
})

describe("menuEntries", () => {
    const all = { wide: true, qualities: 3, volume: true, pip: true, cast: true, save: true, keep: true }

    it("keeps every function in reach", () => {
        for (const wide of [true, false]) {
            const { fields, playback, picture, more } = menuEntries({ ...all, wide })
            expect([...fields, ...playback, ...picture, ...more].sort()).toEqual(["advanced", "autoNext", "autoPlay", "boost", "cast", "colours", "external", "fit",
                "keep", "pip", "quality", "save", "skip", "sleep", "speed", "volume"])
        }
    })
    it("puts speed and quality first, and fits five rows a column in the wide window", () => {
        const { fields, playback, picture, more } = menuEntries({ ...all, keep: false })
        expect(fields).toEqual([])
        expect(playback).toEqual(["speed", "skip", "autoNext", "sleep", "autoPlay"])
        expect(picture).toEqual(["quality", "volume", "boost", "fit", "colours"])
        expect(more).toEqual(["pip", "cast", "external", "save", "advanced"])
    })
    it("lists only what is available", () => {
        const few = menuEntries({ wide: false, qualities: 1, volume: false, pip: false, cast: false, save: false, keep: false })
        expect(few.fields).toEqual(["speed"])
        expect(few.more).toEqual(["external", "advanced"])
        expect(few.picture).not.toContain("volume")
    })
})

describe("without the subtitle's look", () => {
    const at = (width: number, height: number, more: Partial<Parameters<typeof menuWindow>[0]> = {}) =>
        menuWindow({ screen: { width, height }, insets: { top: 0, right: 0, bottom: 0, left: 0 }, isTablet: false, languages: true, ...more })

    it("makes a sheet only as tall as its lists and leaves the landscape window as it is", () => {
        const sheet = at(412, 915, { languages: true, look: false })
        const whole = at(412, 915, { languages: true })
        expect(sheet.height).toBe(8 + 40 + 28 + 5 * 48 + 8 + 52 + 12)
        expect(sheet.height).toBeLessThan(whole.height)
        expect(sheet.top + sheet.height).toBe(whole.top + whole.height)
        expect(at(412, 915, { languages: true, look: false, fontScale: 1.3 }).height).toBe(sheet.height + 9)
        expect(at(915, 412, { languages: true, look: false })).toEqual(at(915, 412, { languages: true }))
    })
})

describe("languages of the stream's other sources", () => {
    const audio = { stream: ["de"], others: ["ja", "en"], language: "de" }
    const codes = (tracks: ReturnType<typeof withStreamLanguages>) => tracks.filter(entry => entry.type === "audio").map(entry => [entry.lang, fromOtherSource(entry)])

    it("changes nothing without the field", () => {
        const tracks = [track(1, "audio", "", "")]
        expect(withStreamLanguages(tracks, undefined)).toBe(tracks)
    })

    it("names the only track after its source and adds the others", () => {
        const all = withStreamLanguages([track(1, "audio", "", ""), track(1, "sub", "en", "")], audio)
        expect(codes(all)).toEqual([["de", false], ["ja", true], ["en", true]])
        expect(all.filter(entry => entry.type === "sub")).toHaveLength(1)
    })

    it("names several nameless tracks in their order and keeps the names a stream has", () => {
        const several = { stream: ["ja", "en"], others: ["de"] }
        expect(codes(withStreamLanguages([track(1, "audio", "", ""), track(2, "audio", "und", "")], several))).toEqual([["ja", false], ["en", false], ["de", true]])
        expect(codes(withStreamLanguages([track(1, "audio", "ger", "")], several))).toEqual([["ger", false]])
    })

    it("lists every language before the tracks are known, and none as missing", () => {
        const all = withStreamLanguages([], audio)
        expect(codes(all)).toEqual([["de", true], ["ja", true], ["en", true]])
        expect(new Set(all.map(entry => entry.id)).size).toBe(3)
        const { missing, wishes } = languageRows(withStreamLanguages([track(1, "audio", "", "")], audio), "audio", "jpn,jp,jap,japanese", "", "de")
        expect([...missing, ...wishes.filter(wish => !wish.track)].map(wish => wish.en)).not.toEqual(expect.arrayContaining(["Japanese"]))
    })
})

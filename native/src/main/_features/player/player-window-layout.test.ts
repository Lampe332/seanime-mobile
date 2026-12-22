import { vc_initialSettings, type VideoCoreSettings } from "@/main/_features/video-core/video-core.atoms"
import { describe, expect, it } from "vitest"
import type { PlayerTrack } from "./player-logic"
import { captionLook, PHONE_LANGUAGES, subtitleLook, withCaptionLook, withSubtitleLook } from "./player-menu-logic"
import {
    HEIGHT_MAX, HEIGHT_MIN, languageRows, LOOK_COLORS, lookRows, menuEntries, menuWindow, resetLook, SHEET_PICTURE_TOP, sizePercent, stepDelay,
    stepHeight, stepPercent, withSizePercent,
} from "./player-window-layout"

const none = { top: 0, right: 0, bottom: 0, left: 0 }
const settings: VideoCoreSettings = { ...vc_initialSettings }
const track = (id: number, type: "audio" | "sub", lang: string, title = ""): PlayerTrack => ({ id, type, lang, title, isDefault: false }) as PlayerTrack
const codesOf = (name: string) => PHONE_LANGUAGES.find(language => language.en === name)?.codes ?? ""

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
    it("is a sheet in portrait that never covers the picture above it", () => {
        for (const [width, height] of [[412, 915], [412, 800], [360, 740], [800, 1280]]) {
            const area = at(width, height)
            expect(area.kind).toBe("sheet")
            expect(area.top + area.height).toBe(height)
            expect(area.top).toBeGreaterThanOrEqual(SHEET_PICTURE_TOP + Math.round(width * 9 / 16))
        }
        expect(at(412, 915).height).toBe(642)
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

    it("always lists the three wish languages, with the episode's track where it has one", () => {
        const { wishes, others } = languageRows(tracks, "sub", "")
        expect(wishes.map(wish => [wish.en, wish.track?.id ?? null])).toEqual([["German", null], ["English", 1], ["Japanese", null]])
        expect(others.map(other => other.lang)).toEqual(["spa"])
        expect(languageRows(tracks, "audio", "").wishes.map(wish => wish.en)).toEqual(["Japanese", "German", "English"])
        expect(languageRows([], "sub", "").wishes).toHaveLength(3)
    })
    it("brings the codes the settings store, and marks a missing one chosen for the next episodes", () => {
        const german = languageRows(tracks, "sub", codesOf("German")).wishes[0]
        expect(german).toMatchObject({ codes: codesOf("German"), track: null, next: true })
        expect(languageRows(tracks, "sub", codesOf("English")).wishes.map(wish => wish.next)).toEqual([false, false, false])
    })
    it("shows every other track once, a second one of a wish language too", () => {
        const two = [track(1, "sub", "ger", "Signs"), track(2, "sub", "ger", "Full")]
        const { wishes, others } = languageRows(two, "sub", "", "signs")
        expect(wishes[0].track?.id).toBe(2)
        expect(others.map(other => other.id)).toEqual([1])
    })
})

describe("size, height and delay", () => {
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

describe("menuEntries", () => {
    const all = { wide: true, qualities: 3, volume: true, pip: true, cast: true, save: true, keep: true }

    it("keeps every function in reach", () => {
        for (const wide of [true, false]) {
            const { fields, playback, picture, more } = menuEntries({ ...all, wide })
            expect([...fields, ...playback, ...picture, ...more].sort()).toEqual(["advanced", "autoNext", "autoPlay", "boost", "cast", "colours", "external", "fit",
                "keep", "pip", "quality", "save", "skip", "sleep", "speed", "volume"])
        }
    })
    it("leaves out what the picture shows, and fits five rows a column in the wide window", () => {
        const { fields, playback, picture, more } = menuEntries({ ...all, inPicture: { quality: true, speed: true } })
        expect(fields).toEqual([])
        expect(playback).toEqual(["skip", "autoNext", "sleep", "autoPlay", "advanced"])
        expect(picture).toEqual(["volume", "boost", "fit", "colours"])
        expect(more).toHaveLength(5)
    })
    it("lists only what is available", () => {
        const few = menuEntries({ wide: false, qualities: 1, volume: false, pip: false, cast: false, save: false, keep: false })
        expect(few.fields).toEqual(["speed"])
        expect(few.more).toEqual(["external"])
        expect(few.picture).not.toContain("volume")
    })
})

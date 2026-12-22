import { vc_initialSettings, vc_settings, type VideoCoreSettings } from "@/main/_features/video-core/video-core.atoms"
import { createStore } from "jotai"
import { describe, expect, it } from "vitest"
import {
    assStyleCount,
    CAPTION_FONT_SIZE_PHONE,
    CAPTION_FONT_SIZE_TABLET,
    CAPTION_FONT_SIZES,
    captionDefaultFontSize,
    captionLook,
    colourProperties,
    landscapeMenuPlacement,
    languageSummary,
    languageTrack,
    listSummary,
    missingLanguage,
    narrowRows,
    mpvColor,
    PHONE_LANGUAGES,
    rememberedCodes,
    ROW_LABEL_STYLE,
    rowValueMaxWidth,
    shortValue,
    stepSpeed,
    SUBTITLE_FONT_SIZES,
    subtitleKind,
    subtitleLookProperties,
    timeBarPieces,
    TRANSLATE_LANGUAGES,
    TRANSLATE_PROVIDERS,
    translateLanguageLabel,
    translateModelValue,
    translateProviderChanges,
    translateSettings,
    withCaptionLook,
    withSubtitleLook,
} from "./player-menu-logic"
import type { PlayerTrack } from "./player-logic"

const en = (english: string) => english
const settings = (patch: Partial<VideoCoreSettings> = {}): VideoCoreSettings => ({ ...vc_initialSettings, ...patch })
const PHONE = { width: 412, height: 915 }
const TABLET = { width: 800, height: 1280 }
const props = (list: [string, string][]) => Object.fromEntries(list)

describe("player settings summaries", () => {
    it("names what is playing, subtitles first", () => {
        const track = (type: string, lang: string, title = ""): PlayerTrack => ({ id: 1, type, lang, title })
        expect(languageSummary(track("sub", "ger", "Signs"), track("audio", "jpn"), en)).toBe("German / Japanese")
        expect(languageSummary(undefined, track("audio", "pt-BR"), en)).toBe("Off / Portuguese")
        expect(languageSummary(track("sub", "", "Signs"), undefined, en)).toBe("Signs")
    })

    it("counts list entries", () => {
        expect(listSummary("", en)).toBe("None")
        expect(listSummary(" ^Intro$ , ,^Outro$", en)).toBe("2")
    })
})

describe("languages page: the running stream's track of a chosen language", () => {
    const JAPANESE = "jpn,jp,jap,japanese"
    const GERMAN = "de,ger,deu,german"
    const ENGLISH = "en,eng,english"
    const track = (id: number, type: string, lang: string, title = "", isDefault = false): PlayerTrack => ({ id, type, lang, title, isDefault })
    const tracks = [
        track(1, "audio", "jpn"), track(2, "audio", "eng"),
        track(1, "sub", "eng", "Full", true), track(2, "sub", "ger", "Signs"), track(3, "sub", "ger", "Full"), track(4, "sub", "jpn"),
    ]

    it("finds the track by type and language, whatever is playing or marked default", () => {
        expect(languageTrack(tracks, "sub", JAPANESE, 1)?.id).toBe(4)
        expect(languageTrack(tracks, "audio", ENGLISH, 1)).toBe(tracks[1])
        expect(languageTrack(tracks, "sub", GERMAN, 0)?.id).toBe(2)
    })

    it("gives null for a language the stream lacks, never the default or first track", () => {
        expect(languageTrack(tracks, "audio", GERMAN, 1)).toBeNull()
        expect(languageTrack([track(1, "sub", "eng", "", true)], "sub", JAPANESE, 1)).toBeNull()
        expect(languageTrack([], "sub", JAPANESE, 0)).toBeNull()
    })

    it("keeps the playing track when it already has the language", () => {
        expect(languageTrack(tracks, "sub", GERMAN, 3)?.id).toBe(3)
    })

    it("knows two-letter and region codes, and the name in the title of a track without a code", () => {
        expect(languageTrack([track(1, "sub", "en-US"), track(2, "sub", "ja")], "sub", JAPANESE, 1)?.id).toBe(2)
        expect(languageTrack([track(1, "sub", "ja"), track(2, "sub", "en-US")], "sub", ENGLISH, 1)?.id).toBe(2)
        expect(languageTrack([track(1, "sub", "", "Japanese [CC]")], "sub", JAPANESE, 0)?.id).toBe(1)
    })

    it("does not take a track of another language that only names this one in its title", () => {
        const list = [track(1, "sub", "eng", "For Japanese audio"), track(2, "sub", "jpn")]
        expect(languageTrack(list, "sub", JAPANESE, 0)?.id).toBe(2)
        expect(languageTrack(list.slice(0, 1), "sub", JAPANESE, 0)).toBeNull()
    })

    it("takes a blacklisted subtitle only when the language has no other", () => {
        expect(languageTrack(tracks, "sub", GERMAN, 1, "signs, songs")?.id).toBe(3)
        expect(languageTrack(tracks.slice(0, 4), "sub", GERMAN, 1, "signs")?.id).toBe(2)
    })
})

describe("speed page", () => {
    it("steps 0.05 between 0.25x and 2x", () => {
        expect(stepSpeed(1, 0.05)).toBe(1.05)
        expect(stepSpeed(1.15, -0.05)).toBe(1.1)
        expect(stepSpeed(0.25, -0.05)).toBe(0.25)
        expect(stepSpeed(2, 0.05)).toBe(2)
    })
})

describe("subtitle look", () => {
    it("knows styled, plain and picture subtitles", () => {
        expect(subtitleKind("ass")).toBe("ass")
        expect(subtitleKind("subrip")).toBe("text")
        expect(subtitleKind("webvtt")).toBe("text")
        expect(subtitleKind("hdmv_pgs_subtitle")).toBeNull()
        expect(subtitleKind(undefined)).toBeNull()
    })

    it("counts the styles of an ASS header", () => {
        expect(assStyleCount("[V4+ Styles]\nFormat: Name\nStyle: Default,Arial\nStyle: Signs,Arial\n[Events]")).toBe(2)
        expect(assStyleCount(undefined)).toBe(0)
    })

    it("writes mpv colours with their opacity", () => {
        expect(mpvColor("#ffd700")).toBe("#FFFFD700")
        expect(mpvColor("#000000", 0.7)).toBe("#B3000000")
    })

    it("leaves ASS tracks their own look unless the styles are on and the track has one style", () => {
        expect(props(subtitleLookProperties(settings(), "ass", 1))["sub-ass-override"]).toBe("scale")
        const on = settings({ subtitleCustomization: { enabled: true, fontSize: 72, primaryColor: "#FFD700", outline: 4, shadow: 2, backColorOpacity: 150 } })
        expect(props(subtitleLookProperties(on, "ass", 2))["sub-ass-override"]).toBe("scale")
        expect(props(subtitleLookProperties(on, "ass", 1))).toMatchObject({
            "sub-ass-override": "force",
            "sub-font-size": "54",
            "sub-color": "#FFFFD700",
            "sub-border-color": "#FF000000",
            "sub-border-size": "4",
            "sub-shadow-offset": "2",
            "sub-shadow-color": "#69000000",
        })
    })

    it("draws plain subtitles small with a soft outline and no black box by default", () => {
        expect(props(subtitleLookProperties(settings(), "text", 0, 34, PHONE))["sub-font-size"]).toBe("43.2")
        expect(props(subtitleLookProperties(settings(), "text", 0, 34, PHONE, 223))["sub-font-size"]).toBe("50.4")
        expect(props(subtitleLookProperties(settings(), "text", 0, 34, TABLET))).toMatchObject({
            "sub-font-size": "36",
            "sub-border-style": "outline-and-shadow",
            "sub-border-size": "2.6",
            "sub-border-color": "#ED000000",
            "sub-blur": "0.6",
            "sub-shadow-offset": "1",
        })
        const coloured = settings({ captionCustomization: { textShadow: 0, fontSize: 6.1, textShadowColor: "#808080" } })
        expect(props(subtitleLookProperties(coloured, "text", 0))).toMatchObject({
            "sub-font-size": "43.9",
            "sub-border-size": "2.6",
            "sub-border-color": "#ED808080",
            "sub-shadow-offset": "0",
        })
    })

    it("keeps a stored look: the box and the size someone chose before", () => {
        const old = settings({ captionCustomization: { backgroundOpacity: 0.7, fontSize: 7 } })
        expect(props(subtitleLookProperties(old, "text", 0, 34, PHONE, 412))).toMatchObject({
            "sub-font-size": "50.4",
            "sub-border-style": "background-box",
            "sub-back-color": "#B3000000",
            "sub-border-size": "3",
            "sub-blur": "0",
        })
    })

    it("offers Huge and Maximum after the old sizes, which keep their values", () => {
        expect(SUBTITLE_FONT_SIZES.map(o => o.value)).toEqual([54, 62, 72, 82, 96, 112])
        expect(CAPTION_FONT_SIZES.map(o => o.value)).toEqual([4, 5, 5.7, 6.1, 7, 7.5, 9])
        expect(props(subtitleLookProperties(settings({ captionCustomization: { fontSize: 9 } }), "text", 0))["sub-font-size"]).toBe("64.8")
        const max = settings({ subtitleCustomization: { enabled: true, fontSize: 112 } })
        expect(props(subtitleLookProperties(max, "ass", 1))["sub-font-size"]).toBe("84")
    })

    it("sets bold for plain subtitles and overridden ASS, off for saved settings without the field", () => {
        expect(props(subtitleLookProperties(settings(), "text", 0))["sub-bold"]).toBe("no")
        expect(props(subtitleLookProperties(settings({ captionCustomization: { bold: true } }), "text", 0))["sub-bold"]).toBe("yes")
        const oldAss = settings({ subtitleCustomization: { enabled: true, fontSize: 62 } })
        expect(props(subtitleLookProperties(oldAss, "ass", 1))["sub-bold"]).toBe("no")
        const boldAss = settings({ subtitleCustomization: { enabled: true, bold: true } })
        expect(props(subtitleLookProperties(boldAss, "ass", 1))["sub-bold"]).toBe("yes")
        expect(props(subtitleLookProperties(boldAss, "ass", 2))["sub-bold"]).toBeUndefined()
    })

    it("keeps every kind on the video", () => {
        for (const kind of ["ass", "text", null] as const) {
            expect(props(subtitleLookProperties(settings(), kind, 0))).toMatchObject({ "sub-use-margins": "no", "sub-scale-with-window": "no" })
        }
    })

    it("moves text by its margin and ASS by sub-pos, resets both without a track", () => {
        const at = (kind: "ass" | "text" | null, margin?: number) => props(subtitleLookProperties(settings({ subtitleScale: 1.2 }), kind, 0, margin))
        expect(at("text")).toMatchObject({ "sub-margin-y": "34", "sub-pos": "100", "sub-scale": "1" })
        expect(at("text", 180.4)).toMatchObject({ "sub-margin-y": "180", "sub-pos": "100", "sub-scale": "1" })
        expect(at("ass")).toMatchObject({ "sub-margin-y": "34", "sub-pos": "100", "sub-scale": "1.2" })
        expect(at("ass", 106)).toMatchObject({ "sub-margin-y": "34", "sub-pos": "90", "sub-scale": "1.2" })
        expect(at(null, 106)).toMatchObject({ "sub-margin-y": "34", "sub-pos": "100", "sub-scale": "1" })
    })
})

describe("player appearance", () => {
    it("Stronger colours: the web filter as mpv equalizer, off = 0", () => {
        expect(colourProperties(true, vc_initialSettings.videoEnhancement)).toEqual([["contrast", "5"], ["saturation", "10"], ["brightness", "2"]])
        expect(colourProperties(false, vc_initialSettings.videoEnhancement)).toEqual([["contrast", "0"], ["saturation", "0"], ["brightness", "0"]])
    })

    it("cuts the time bar at the chapters, else at the skip segments, and marks openings/endings", () => {
        const op = { start: 60, end: 150, label: "Opening" }
        expect(timeBarPieces(1400, [], [op])).toEqual([
            { start: 0, end: 60, skip: false },
            { start: 60, end: 150, skip: true },
            { start: 150, end: 1400, skip: false },
        ])
        expect(timeBarPieces(1400, [0, 60, 150, 1300], [op]).map(p => p.skip)).toEqual([false, true, false, false])
        expect(timeBarPieces(1400, [], [])).toEqual([{ start: 0, end: 1400, skip: false }])
        // an opening from 0 does not leave an empty first piece
        expect(timeBarPieces(1400, [], [{ start: 0, end: 90, label: "Opening" }])[0]).toEqual({ start: 0, end: 90, skip: true })
    })
})

describe("narrowRows", () => {
    it("drops the row icons in a group of 16em (256dp) or less, like the container query", () => {
        // S22 landscape: (784 - 2 × 8) / 3 = 256 per group
        expect(narrowRows(256)).toBe(true)
        expect(narrowRows(254)).toBe(true)
        expect(narrowRows(257)).toBe(false)
        // portrait: one full-width column without a set width
        expect(narrowRows(undefined)).toBe(false)
    })
})

describe("languages window: what a tapped track is remembered as", () => {
    const track = (lang: string, title = "", external = false): PlayerTrack => ({ id: 1, type: "sub", lang, title, external })

    it("takes the settings' own lists for their three languages, whatever code the track carries", () => {
        for (const language of PHONE_LANGUAGES) expect(rememberedCodes(track(language.codes.split(",")[0]!))).toBe(language.codes)
        expect(rememberedCodes(track("en-US"))).toBe("en,eng,english")
        expect(rememberedCodes(track("", "German Signs"))).toBe("de,ger,deu,german")
    })

    it("builds the list of any other language, the regional tag first", () => {
        expect(rememberedCodes(track("fre"))).toBe("fre,fr,fra,french")
        expect(rememberedCodes(track("pt-BR"))).toBe("pt-br,pt,por,portuguese")
        expect(rememberedCodes(track("xyz"))).toBe("xyz")
    })

    it("finds the tapped track again in the next episode", () => {
        const tracks = [{ ...track("por", "Portuguese"), id: 1 }, { ...track("pt-BR"), id: 2 }, { ...track("fre"), id: 3 }]
        expect(languageTrack(tracks, "sub", rememberedCodes(tracks[2]!)!, 0)?.id).toBe(3)
    })

    it("nothing for a track without a language and for a translated one", () => {
        expect(rememberedCodes(track("", "Signs"))).toBeNull()
        expect(rememberedCodes(track("fr", "French (translated)", true))).toBeNull()
        expect(rememberedCodes(track("fr", "French (translated)"))).toBe("fr,fre,fra,french")
    })
})

describe("languages window: the remembered language the stream lacks", () => {
    const tracks: PlayerTrack[] = [{ id: 1, type: "audio", lang: "jpn", title: "" }, { id: 1, type: "sub", lang: "eng", title: "" }]

    it("names it", () => {
        expect(missingLanguage(tracks, "sub", "de,ger,deu,german", en)).toBe("German")
        expect(missingLanguage(tracks, "audio", "fre,fr,fra,french", en)).toBe("French")
    })

    it("stays quiet when it is there, when none is wanted and when the stream says nothing about languages", () => {
        expect(missingLanguage(tracks, "sub", "en,eng,english", en)).toBeNull()
        expect(missingLanguage(tracks, "sub", "none", en)).toBeNull()
        expect(missingLanguage(tracks, "sub", "", en)).toBeNull()
        expect(missingLanguage(tracks.slice(0, 1), "sub", "de,ger,deu,german", en)).toBeNull()
        expect(missingLanguage([{ id: 1, type: "sub", lang: "und", title: "Signs" }], "sub", "de,ger,deu,german", en)).toBeNull()
    })
})

describe("landscapeMenuPlacement", () => {
    const gear = { x: 1100, y: 14, width: 48, height: 48 }

    it("keeps the tablet menu 16dp inside the right edge and off the bottom (collisionPadding)", () => {
        // 1280×800 dp: 50rem wide, centred under the gear would end at 1524 → shifted to 1280 − 800 − 16
        expect(landscapeMenuPlacement({ width: 1280, height: 800 }, gear, true)).toEqual({ width: 800, top: 66, left: 464, maxHeight: 718, side: false })
    })

    it("puts a phone's menu at the right edge as a side panel inside the safe area (PL2 A4: cut off, over the head)", () => {
        // S22 quer 823×384 dp: 45 % of the width, 8dp off the right edge, the whole height less 8dp top and bottom
        expect(landscapeMenuPlacement({ width: 823, height: 384 }, { x: 700, y: 4, width: 44, height: 44 }, false))
            .toEqual({ width: 370, top: 8, left: 445, maxHeight: 368, side: true })
        // the gear's place does not move it; a camera cutout and the navigation bar stay free
        const inset = landscapeMenuPlacement({ width: 823, height: 384 }, { x: 0, y: 4, width: 44, height: 44 }, false, { top: 0, right: 48, bottom: 24, left: 32 })
        expect(inset).toEqual({ width: 370, top: 8, left: 405, maxHeight: 352, side: true })
    })

    it("widens a phone's side panel for the two columns of the languages window", () => {
        const phone = landscapeMenuPlacement({ width: 823, height: 384 }, null, false, undefined, true)
        expect(phone).toEqual({ width: 527, top: 8, left: 288, maxHeight: 368, side: true })
        expect(landscapeMenuPlacement({ width: 568, height: 320 }, null, false, undefined, true).width).toBe(480)
        expect(landscapeMenuPlacement({ width: 1000, height: 420 }, null, false, undefined, true).width).toBe(560)
        expect(landscapeMenuPlacement({ width: 1280, height: 800 }, null, true, undefined, true).width).toBe(800)
    })

    it("drops a gear measured in portrait before the turn and hangs the sheet from the top (S22: sheet went off screen)", () => {
        // portrait gear at y 300 / x 340 of a 384×823 window, menu now in landscape 823×384
        const placed = landscapeMenuPlacement({ width: 823, height: 384 }, { x: 340, y: 300, width: 44, height: 44 }, false)
        expect(placed.top).toBe(8)
        expect(placed.maxHeight).toBe(368)
        expect(landscapeMenuPlacement({ width: 823, height: 384 }, { x: 900, y: 4, width: 44, height: 44 }, false).top).toBe(8)
    })

    it("lets long values take 62 % only on a tablet", () => {
        expect(rowValueMaxWidth(true)).toBe("62%")
        expect(rowValueMaxWidth(false)).toBe("45%")
    })

    it("never squeezes a row label below its 6em, so a long value moves under it (tablet: \"Languag|es\")", () => {
        // `flex: 1 1 6em` at 15dp; Yoga only breaks the wrapping row at the label's 6em when it is also the minimum
        expect(ROW_LABEL_STYLE.flexBasis).toBe(90)
        expect(ROW_LABEL_STYLE.minWidth).toBe(ROW_LABEL_STYLE.flexBasis)
        // tablet, narrow 256dp group (232dp inside): 90 + 12 gap + "English / Japanese" 133dp > 232 → the value wraps;
        // the S22's 45 % (104dp) still fits beside the label: 90 + 12 + 104 + 12 + 12 (chevron) ≤ 232
        expect(90 + 12 + 133).toBeGreaterThan(232)
        expect(90 + 12 + 0.45 * 232 + 12 + 12).toBeLessThanOrEqual(232)
    })
})

describe("translate subtitles settings", () => {
    it("falls back to the old defaults", () => {
        expect(translateSettings(undefined)).toEqual({
            enabled: false, provider: "google", target: "en", hasKey: false, apiKey: "",
            baseUrl: "http://localhost:1234/v1", model: "local-model", usesOpenAI: false,
        })
        expect(translateSettings({ vcTranslate: true, vcTranslateProvider: "openai", vcTranslateApiKey: "k" })).toMatchObject({
            enabled: true, provider: "openai", model: "gpt-4o-mini", usesOpenAI: true, hasKey: true,
        })
    })

    it("labels the target language, the server default as its code", () => {
        expect(translateLanguageLabel("en-US")).toBe("English (US)")
        expect(translateLanguageLabel("en")).toBe("en")
        expect(TRANSLATE_LANGUAGES).toHaveLength(51)
        expect(TRANSLATE_PROVIDERS.map(p => p.value)).toEqual(["google", "deepl", "openai", "openai-compatible"])
    })

    it("stores a provider's defaults along with it", () => {
        expect(translateProviderChanges("google", {})).toEqual([["vcTranslateProvider", "google"]])
        expect(translateProviderChanges("openai", { vcTranslateModel: "local-model" })).toEqual([["vcTranslateProvider", "openai"], ["vcTranslateModel", "gpt-4o-mini"]])
        expect(translateProviderChanges("openai-compatible", {})).toEqual([
            ["vcTranslateProvider", "openai-compatible"], ["vcTranslateBaseUrl", "http://localhost:1234/v1"], ["vcTranslateModel", "local-model"],
        ])
        expect(translateProviderChanges("openai-compatible", { vcTranslateModel: "m", vcTranslateBaseUrl: "http://x" })).toEqual([["vcTranslateProvider", "openai-compatible"]])
        expect(translateModelValue("openai", "local-model")).toBe("gpt-4o-mini")
        expect(translateModelValue("openai-compatible", "")).toBe("")
    })

    it("shortens long values", () => {
        expect(shortValue("http://localhost:1234/v1")).toBe("http://localhost:12…")
        expect(shortValue("gpt-4o-mini")).toBe("gpt-4o-mini")
    })
})

describe("caption size default", () => {
    it("is 6 on a phone, 7 on its small card and 5 on a tablet, by the shortest side", () => {
        expect(CAPTION_FONT_SIZE_PHONE).toBe(6)
        expect(CAPTION_FONT_SIZE_TABLET).toBe(5)
        expect(captionDefaultFontSize(PHONE)).toBe(6)
        expect(captionDefaultFontSize(PHONE, 223)).toBe(7)
        expect(captionDefaultFontSize(PHONE, 412)).toBe(6)
        expect(captionDefaultFontSize({ width: 915, height: 412 })).toBe(6)
        expect(captionDefaultFontSize(TABLET)).toBe(5)
        expect(captionDefaultFontSize({ width: 1280, height: 800 })).toBe(5)
        expect(captionDefaultFontSize(null)).toBe(6)
        expect(captionLook(settings(), PHONE).fontSize).toBe(6)
        expect(captionLook(settings(), TABLET).fontSize).toBe(5)
    })

    it("gives way to a stored size on every screen", () => {
        const chosen = settings({ captionCustomization: { fontSize: 5 } })
        expect(captionLook(chosen, PHONE).fontSize).toBe(5)
        expect(captionLook(settings({ captionCustomization: { fontSize: 9 } }), TABLET).fontSize).toBe(9)
    })

    it("stays unset when something else is changed", () => {
        const next = withCaptionLook(settings(), { bold: true })
        expect(next.captionCustomization).toEqual({ bold: true })
        expect(captionLook(next, PHONE)).toMatchObject({ bold: true, fontSize: 6 })
        expect(captionLook(next, TABLET).fontSize).toBe(5)
    })
})

describe("subtitle look in Settings and in the player menu", () => {
    it("is one stored value: a change on one side reads back on the other", () => {
        const store = createStore()
        // Settings > Playback writes (CaptionStyleGroup) ...
        store.set(vc_settings, withCaptionLook(store.get(vc_settings), { fontSize: 7.5, textColor: "#FFFF00" }))
        // ... the player menu reads (captionLook in player-menu.tsx) and writes back (setCap) ...
        expect(captionLook(store.get(vc_settings), TABLET)).toMatchObject({ fontSize: 7.5, textColor: "#FFFF00" })
        store.set(vc_settings, withCaptionLook(store.get(vc_settings), { bold: true }))
        // ... and Settings sees both changes
        expect(captionLook(store.get(vc_settings), PHONE)).toMatchObject({ fontSize: 7.5, textColor: "#FFFF00", bold: true })

        store.set(vc_settings, withSubtitleLook(store.get(vc_settings), { enabled: true, outline: 2 }))
        expect(store.get(vc_settings).subtitleCustomization).toMatchObject({ enabled: true, outline: 2, fontSize: 62 })
    })
})

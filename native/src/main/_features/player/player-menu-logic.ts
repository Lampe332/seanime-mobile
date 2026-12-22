import type { Translate } from "@/lib/app-language"
import { isTabletScreen, type Size } from "@/lib/tablet-ui"
import type { VideoCoreSettings } from "@/main/_features/video-core/video-core.atoms"
import { assSubtitlePos, SUB_MARGIN_Y } from "./control-sizes"
import { deviceScreen } from "./device-screen"
import { languageList, type PlayerTrack, type SkipSegment } from "./player-logic"
import { trackDisplayName, trackLanguage, trackLanguageName } from "./track-names"

/*
 * Values and mappings of the 2.0.32 player settings (video-core-settings-menu.tsx) for the native player: the option
 * lists, their summaries, and how the subtitle styles, "Stronger colours" and the chapter bar become mpv properties.
 */

/** Phone language choices; codes match the defaults and the matching of the track pick (PHONE_LANGUAGES). */
export const PHONE_LANGUAGES = [
    { en: "Japanese", de: "Japanisch", codes: "jpn,jp,jap,japanese" },
    { en: "German", de: "Deutsch", codes: "de,ger,deu,german" },
    { en: "English", de: "Englisch", codes: "en,eng,english" },
]

/** What is playing, for the menu's "Languages" row: "German / Japanese" (subtitles / audio), "Off / Japanese" */
export function languageSummary(sub: PlayerTrack | undefined, audio: PlayerTrack | undefined, t: Translate) {
    const name = (track: PlayerTrack) => {
        const language = trackLanguage(track)
        return language ? t(language.en, language.de) : trackDisplayName(track, t)
    }
    const subtitles = sub ? name(sub) : t("Off", "Aus")
    return audio ? `${subtitles} / ${name(audio)}` : subtitles
}

/**
 * The language list a tapped track is remembered as for the next episodes (the player settings' own format: codes, then
 * the English name); null when there is no language to remember. A translated subtitle is not one the next stream offers.
 */
export function rememberedCodes(track: PlayerTrack) {
    const language = trackLanguage(track)
    if (!language || (track.external && track.title.endsWith(" (translated)"))) return null
    const choice = PHONE_LANGUAGES.find(entry => entry.en === language.en)
    if (choice) return choice.codes
    return [...new Set([track.lang.trim().toLowerCase(), ...language.codes, language.en.toLowerCase()])].filter(Boolean).join(",")
}

/** The name of the remembered language when the running stream has tracks with languages, but none in this one */
export function missingLanguage(tracks: PlayerTrack[], type: "audio" | "sub", codes: string, t: Translate) {
    const wanted = languageList(codes)
    const known = tracks.some(track => track.type === type && trackLanguage(track))
    if (!known || !wanted.length || wanted.includes("none") || languageTrack(tracks, type, codes, 0)) return null
    return trackLanguageName(wanted[0], t) || null
}

/**
 * The running stream's track for a language of the player settings, null when the stream has none. Unlike pickTrack
 * it knows no remembered track and no fallback: the choice is explicit. A playing track of that language stays, and a
 * blacklisted subtitle is only taken when the language has no other. The title counts for tracks without a language code.
 */
export function languageTrack(tracks: PlayerTrack[], type: "audio" | "sub", codes: string, currentId: number, blacklist = "") {
    const languages = languageList(codes)
    const names = languages.filter(l => l.length > 3)
    const matches = tracks.filter(track => {
        if (track.type !== type) return false
        // "ja" and "en-US" are not in the code lists, their language's name is
        const name = trackLanguageName(track.lang, en => en).toLowerCase()
        if (!name) return names.some(n => track.title.toLowerCase().includes(n))
        return languages.includes(track.lang.toLowerCase()) || names.some(n => name.includes(n))
    })
    const blocked = type === "sub" ? languageList(blacklist) : []
    return matches.find(track => track.id === currentId)
        ?? matches.find(track => !blocked.some(entry => track.title.toLowerCase().includes(entry)))
        ?? matches[0] ?? null
}

/** How many entries a comma-separated list holds, "None" when empty (phoneListSummary) */
export function listSummary(value: string, t: Translate) {
    const count = value.split(",").filter(entry => entry.trim()).length
    return count ? String(count) : t("None", "Keine")
}

/**
 * `@container (max-width: 16em)` on `.vc-phone-group-rows` (16px text): a group this narrow (landscape phone, three
 * columns of 256dp) drops the row icons and pushes values and switches to the right edge.
 */
export function narrowRows(groupWidth: number | undefined) {
    return groupWidth !== undefined && groupWidth <= 256
}

/**
 * Where the landscape menu sits (video-core-phone-settings.css + media-core-menu.tsx): up to 50rem wide, centred under the
 * tapped button 4dp below it, shifted back inside the screen; a tablet keeps 16dp to the edges (`collisionPadding`), which
 * also comes off the height it may take (Radix's available height), never more than the screen less 1rem.
 */
export function landscapeMenuPlacement(screen: { width: number, height: number }, givenAnchor: { x: number, y: number, width: number, height: number } | null, isTablet: boolean,
    insets: { top: number, right: number, bottom: number, left: number } = { top: 0, right: 0, bottom: 0, left: 0 }, wide = false) {
    // PL2 A4: a landscape phone (about 360dp high) cut the popover off at the bottom and laid it over the player's head;
    // there the menu is a side panel at the right edge, inside the safe area, as high as the screen and scrolling
    if (!isTablet) {
        // `wide`: the languages window, two columns of track names side by side
        const share = wide ? Math.min(560, Math.max(480, Math.round(screen.width * 0.64))) : Math.min(420, Math.max(300, Math.round(screen.width * 0.45)))
        const width = Math.min(share, screen.width - 16)
        const top = Math.max(8, insets.top)
        const left = screen.width - width - Math.max(8, insets.right)
        return { width, top, left, maxHeight: screen.height - top - Math.max(8, insets.bottom), side: true }
    }
    // a gear measured before a turn (opened in portrait, then landscape) can lie below or right of the screen: the sheet
    // then went off screen; such an anchor is dropped and the sheet hangs from the top
    const anchor = givenAnchor && givenAnchor.x + givenAnchor.width <= screen.width && givenAnchor.y + givenAnchor.height <= screen.height / 2
        ? givenAnchor : null
    const edge = isTablet ? 16 : 0
    const width = Math.min(800, screen.width - 16)
    const top = anchor ? anchor.y + anchor.height + 4 : 8
    const center = anchor ? anchor.x + anchor.width / 2 : screen.width / 2
    const left = Math.min(Math.max(edge, center - width / 2), screen.width - width - edge)
    const maxHeight = Math.min(screen.height - top - edge, screen.height - 16)
    return { width, top, left, maxHeight, side: false }
}

/** The narrowest a group of the main page gets side by side (grid auto-fit, 14.5rem) */
export const MENU_GROUP_MIN_WIDTH = 232

/**
 * The main page's groups (Playback, Display, More with "Keep in library"): one column in portrait (phone and
 * tablet: the menu docks across the width), side by side in landscape, as many as fit at 14.5rem with 8dp between.
 * `width` is the menu's own width (landscapeMenuPlacement or the window).
 */
export function menuGroupLayout(width: number, landscape: boolean): { columns: number, groupWidth: number | undefined } {
    const inner = width - 16
    if (!landscape) return { columns: 1, groupWidth: undefined }
    const columns = Math.max(1, Math.floor((inner + 8) / (MENU_GROUP_MIN_WIDTH + 8)))
    return { columns, groupWidth: (inner - (columns - 1) * 8) / columns }
}

/** `.vc-phone-row-value`: at most 45 % of the row; tablet.css lets two-language values take 62 % */
export function rowValueMaxWidth(isTablet: boolean) {
    return isTablet ? "62%" : "45%"
}

/**
 * `.vc-phone-row-label` (`flex: 1 1 6em`, 90dp at 15dp): in a wrapping row the browser breaks the line when the label's
 * 6em and the value do not fit, so the value moves under the label. Yoga lays a Text's basis out as 0 for that decision and
 * squeezed the label instead ("Languag|es" next to the tablet's 62 % value "English / Japanese"); the minimum width makes
 * Yoga break the line at the same point.
 */
export const ROW_LABEL_STYLE = { flexGrow: 1, flexShrink: 1, flexBasis: 90, minWidth: 90 } as const

/* ── Speed ─────────────────────────────────────────────────────────────── */

export const SPEED_MIN = 0.25
export const SPEED_MAX = 2
export const SPEED_STEP = 0.05
export const SPEED_PRESETS = [0.5, 1, 1.2, 1.5, 2]

/** − / + on the speed page: 0.05 steps between 0.25x and 2x, without float dust */
export function stepSpeed(rate: number, delta: number) {
    return Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round((rate + delta) * 100) / 100))
}

/* ── Subtitle and caption styles ───────────────────────────────────────── */

/** A choice of a menu page: its name in the app's language (`en`/`de`, through t), or a `label` that needs none (100%). */
export type MenuOption<T> = { value: T, label: string } | { value: T, en: string, de: string }

export function optionText<T>(option: MenuOption<T>, t: Translate) {
    return "label" in option ? option.label : t(option.en, option.de)
}

export const SUBTITLE_FONT_SIZES: MenuOption<number>[] = [
    { en: "Small", de: "Klein", value: 54 },
    { en: "Medium", de: "Mittel", value: 62 },
    { en: "Large", de: "Groß", value: 72 },
    { en: "Extra large", de: "Sehr groß", value: 82 },
    // the steps grow by ~15 %; Maximum still fits about 30 characters per line in landscape
    { en: "Huge", de: "Riesig", value: 96 },
    { en: "Maximum", de: "Maximum", value: 112 },
]
export const STYLE_COLORS: MenuOption<string>[] = [
    { en: "White", de: "Weiß", value: "#FFFFFF" },
    { en: "Black", de: "Schwarz", value: "#000000" },
    { en: "Gray", de: "Grau", value: "#808080" },
    { en: "Yellow", de: "Gelb", value: "#FFD700" },
    { en: "Cyan", de: "Cyan", value: "#00FFFF" },
    { en: "Pink", de: "Rosa", value: "#FF69B4" },
    { en: "Purple", de: "Lila", value: "#9370DB" },
    { en: "Lime", de: "Hellgrün", value: "#00FF00" },
]
export const SUBTITLE_OUTLINES: MenuOption<number>[] = [
    { en: "None", de: "Keine", value: 0 },
    { en: "Small", de: "Klein", value: 2 },
    { en: "Medium", de: "Mittel", value: 3 },
    { en: "Large", de: "Groß", value: 4 },
]
export const SUBTITLE_SHADOWS: MenuOption<number>[] = [
    { en: "None", de: "Keine", value: 0 },
    { en: "Small", de: "Klein", value: 1 },
    { en: "Medium", de: "Mittel", value: 2 },
    { en: "Large", de: "Groß", value: 3 },
]
/** ASS alpha: 0 = opaque ("100%"), 255 = invisible */
export const SUBTITLE_SHADOW_OPACITIES: MenuOption<number>[] = [
    { label: "100%", value: 0 },
    { label: "80%", value: 64 },
    { label: "70%", value: 77 },
    { label: "50%", value: 150 },
    { label: "25%", value: 200 },
    { label: "0%", value: 255 },
]
export const CAPTION_FONT_SIZES: MenuOption<number>[] = [
    { en: "Small", de: "Klein", value: 4 },
    { en: "Medium", de: "Mittel", value: 5 },
    { en: "Large", de: "Groß", value: 5.7 },
    { en: "Larger", de: "Größer", value: 6.1 },
    // the phone default (captionDefaultFontSize)
    { en: "Extra large", de: "Sehr groß", value: 7 },
    // % of the video height: 7.5 ≈ 54 px and 9 ≈ 65 px at mpv's 720p, for viewing from a distance
    { en: "Huge", de: "Riesig", value: 7.5 },
    { en: "Maximum", de: "Maximum", value: 9 },
]
export const CAPTION_SHADOWS: MenuOption<number>[] = [
    { en: "None", de: "Keine", value: 0 },
    { en: "Small", de: "Klein", value: 2 },
    { en: "Medium", de: "Mittel", value: 4 },
    { en: "Large", de: "Groß", value: 6 },
]
export const CAPTION_BACKGROUND_OPACITIES: MenuOption<number>[] = [
    { label: "0%", value: 0 },
    { label: "25%", value: 0.25 },
    { label: "50%", value: 0.5 },
    { label: "70%", value: 0.7 },
    { label: "80%", value: 0.8 },
    { label: "100%", value: 1 },
]

type SubtitleLook = Required<Omit<VideoCoreSettings["subtitleCustomization"], "fontName">>
type CaptionLook = Required<VideoCoreSettings["captionCustomization"]>

/** vc_subtitleStylesDefaults */
export const SUBTITLE_LOOK_DEFAULTS: SubtitleLook = {
    enabled: false, fontSize: 62, primaryColor: "#FFFFFF", outlineColor: "#000000", backColor: "#000000", backColorOpacity: 0, outline: 3, shadow: 0, bold: false,
}
/** vc_captionsStylesDefaults; the font size depends on the screen (captionDefaultFontSize) */
export const CAPTION_LOOK_DEFAULTS: Omit<CaptionLook, "fontSize"> = {
    textColor: "#FFFFFF", backgroundColor: "#000000", textShadow: 4, textShadowColor: "#000000", backgroundOpacity: 0, bold: false,
}
export const CAPTION_FONT_SIZE_PHONE = 6
/** a phone's picture of 210 to 299dp (the card, fullscreen upright): 6 % would be too small to read there */
export const CAPTION_FONT_SIZE_LOW_PICTURE = 7
export const CAPTION_FONT_SIZE_TABLET = 5

/**
 * The caption size while the user never chose one: 5 (the web's) on a tablet, 6 on a phone (shortest side under 600dp),
 * 7 where the phone's picture (`pictureHeight` in dp, null = not known) is only 210 to 299dp high. Without a screen
 * (Node) the phone size.
 */
export function captionDefaultFontSize(screen: Size | null, pictureHeight: number | null = null) {
    if (screen && isTabletScreen(screen)) return CAPTION_FONT_SIZE_TABLET
    return pictureHeight !== null && pictureHeight >= 210 && pictureHeight < 300 ? CAPTION_FONT_SIZE_LOW_PICTURE : CAPTION_FONT_SIZE_PHONE
}

export function subtitleLook(settings: VideoCoreSettings): SubtitleLook {
    const own = Object.fromEntries(Object.entries(settings.subtitleCustomization ?? {}).filter(([, v]) => v !== undefined))
    return { ...SUBTITLE_LOOK_DEFAULTS, ...own }
}

/** The caption look in effect: what the user set, the defaults for the rest (the size for this screen) */
export function captionLook(settings: VideoCoreSettings, screen: Size | null = deviceScreen()): CaptionLook {
    const own = Object.fromEntries(Object.entries(settings.captionCustomization ?? {}).filter(([, v]) => v !== undefined))
    return { ...CAPTION_LOOK_DEFAULTS, fontSize: captionDefaultFontSize(screen), ...own }
}

/**
 * Settings with a changed caption look, for the player menu and Settings > Playback alike (both write vc_settings).
 * Only the changed fields are stored, so a size never chosen keeps following the screen.
 */
export function withCaptionLook(settings: VideoCoreSettings, patch: Partial<CaptionLook>): VideoCoreSettings {
    return { ...settings, captionCustomization: { ...settings.captionCustomization, ...patch } }
}

/** Settings with a changed ASS style override (player menu and Settings > Playback) */
export function withSubtitleLook(settings: VideoCoreSettings, patch: Partial<SubtitleLook>): VideoCoreSettings {
    return { ...settings, subtitleCustomization: { ...subtitleLook(settings), ...patch } }
}

/** The name of a value in one of the option lists (in the app's language), "" for a value the list does not have */
export function optionLabel<T>(options: MenuOption<T>[], value: T, t: Translate) {
    const option = options.find(o => o.value === value)
    return option ? optionText(option, t) : ""
}

/** "ass" for styled subtitles, "text" for plain ones (SRT, WebVTT, mov_text); null for picture subtitles (PGS, DVD) */
export type SubtitleKind = "ass" | "text"

export function subtitleKind(codec: string | undefined | null): SubtitleKind | null {
    const c = (codec ?? "").toLowerCase()
    if (c === "ass" || c === "ssa") return "ass"
    if (["subrip", "srt", "webvtt", "vtt", "mov_text", "text", "microdvd", "subviewer", "sami", "realtext", "jacosub", "mpl2", "pjs", "vplayer", "stl"].includes(c)) return "text"
    return null
}

/** Styles in an ASS header (the MKV track's CodecPrivate); 0 when unknown (an online or external file) */
export function assStyleCount(codecPrivate: string | undefined | null) {
    return (codecPrivate ?? "").match(/^Style:/gm)?.length ?? 0
}

/** #RRGGBB with an opacity → mpv's #AARRGGBB */
export function mpvColor(hex: string, opacity = 1) {
    const alpha = Math.round(Math.min(1, Math.max(0, opacity)) * 255).toString(16).padStart(2, "0")
    return `#${alpha}${hex.replace("#", "")}`.toUpperCase()
}

const round1 = (value: number) => Math.round(value * 10) / 10

/**
 * mpv properties for the subtitle look of the track that plays (2.0.32 "Subtitle styles" / "Caption style"):
 *   ass   the styles override the track's own only when they are switched on and the track has at most one style
 *         (ASS/SSA tracks with several styles keep their look, like the web player's libass); font sizes are the web's
 *         ASS sizes at 1080p, mpv counts at 720p
 *   text  the caption look: size in % of the video height, an outline and shadow, a box behind the text only when the
 *         user chose a background opacity
 * Every kind keeps the subtitles on the video and scaled with it (plain subtitles otherwise sat in the black bars of a
 * portrait phone and scaled with the window, S22). marginY is their place (control-sizes restingSubtitleMargin): the
 * margin of plain text; an ASS track moves by sub-pos and grows by sub-scale (the setting "Size"), which both leave
 * signs with their own position alone. posShare: control-sizes assSubtitlePos.
 */
export function subtitleLookProperties(settings: VideoCoreSettings, kind: SubtitleKind | null, assStyles: number, marginY = SUB_MARGIN_Y,
    screen: Size | null = deviceScreen(), pictureHeight: number | null = null, posShare = 1): [string, string][] {
    const ass = kind === "ass"
    const base: [string, string][] = [
        ["sub-use-margins", "no"], ["sub-scale-with-window", "no"],
        ["sub-margin-y", String(kind === "text" ? Math.round(marginY) : SUB_MARGIN_Y)],
        ["sub-pos", String(ass ? assSubtitlePos(marginY, posShare) : 100)],
        ["sub-scale", String(ass ? settings.subtitleScale ?? 1 : 1)],
    ]
    if (kind === "text") {
        const c = captionLook(settings, screen)
        const fontSize = settings.captionCustomization?.fontSize ?? captionDefaultFontSize(screen, pictureHeight)
        const box = c.backgroundOpacity > 0
        return [
            ...base,
            ["sub-ass-override", "scale"],
            ["sub-font-size", String(round1(fontSize * 7.2))],
            ["sub-color", mpvColor(c.textColor)],
            ["sub-bold", c.bold ? "yes" : "no"],
            ["sub-border-style", box ? "background-box" : "outline-and-shadow"],
            ["sub-back-color", mpvColor(c.backgroundColor, c.backgroundOpacity)],
            // in the box the size is its padding; without a box a thin, slightly soft outline in the shadow colour keeps the
            // text readable on bright scenes
            ["sub-border-size", box ? "3" : "2.6"],
            ["sub-border-color", mpvColor(c.textShadowColor, box ? 1 : 0.93)],
            ["sub-blur", box ? "0" : "0.6"],
            ["sub-shadow-offset", String(c.textShadow / 4)],
            ["sub-shadow-color", mpvColor(c.textShadowColor, 0.8)],
        ]
    }
    const s = subtitleLook(settings)
    if (ass && s.enabled && assStyles <= 1) {
        return [
            ...base,
            ["sub-ass-override", "force"],
            ["sub-font-size", String(round1(s.fontSize * 0.75))],
            ["sub-color", mpvColor(s.primaryColor)],
            ["sub-bold", s.bold ? "yes" : "no"],
            ["sub-border-style", "outline-and-shadow"],
            ["sub-border-color", mpvColor(s.outlineColor)],
            ["sub-border-size", String(s.outline)],
            ["sub-blur", "0"],
            ["sub-shadow-offset", String(s.shadow)],
            ["sub-shadow-color", mpvColor(s.backColor, 1 - s.backColorOpacity / 255)],
        ]
    }
    return [...base, ["sub-ass-override", "scale"]]
}

/* ── Player appearance ─────────────────────────────────────────────────── */

/**
 * "Stronger colours": the web's CSS filter contrast/saturate/brightness (videoEnhancement, 1.05 / 1.1 / 1.02) as mpv's
 * video equalizer (−100…100, 0 = unchanged).
 */
export function colourProperties(on: boolean, enhancement: VideoCoreSettings["videoEnhancement"]): [string, string][] {
    const level = (factor: number) => String(on && enhancement.enabled ? Math.round((factor - 1) * 100) : 0)
    return [["contrast", level(enhancement.contrast)], ["saturation", level(enhancement.saturation)], ["brightness", level(enhancement.brightness)]]
}

/**
 * The time bar's pieces (media-core-control-bar MediaCoreTimeRangeSegment): one per chapter, cut at the chapter starts
 * of the file or else at the skip segments; `skip` marks a piece that is an opening/ending (highlighted in amber).
 */
export type TimeBarPiece = { start: number, end: number, skip: boolean }

export function timeBarPieces(duration: number, chapterStarts: number[], segments: SkipSegment[]): TimeBarPiece[] {
    if (duration <= 0) return [{ start: 0, end: 0, skip: false }]
    const cuts = chapterStarts.length ? chapterStarts : segments.flatMap(s => [s.start, s.end])
    const inside = cuts.filter(c => c > 0.5 && c < duration - 0.5).sort((a, b) => a - b)
    const bounds = [0, ...inside.filter((c, i) => i === 0 || c - inside[i - 1] > 0.5), duration]
    return bounds.slice(0, -1).map((start, i) => {
        const end = bounds[i + 1]
        return { start, end, skip: segments.some(s => start >= s.start - 0.5 && end <= s.end + 0.5) }
    })
}

/* ── Translate subtitles (2.0.x video-core-settings-menu.tsx "Subtitle Translation") ── */

/** Translation providers; Google needs no key */
export const TRANSLATE_PROVIDERS = [
    { value: "google", label: "Google Free" },
    { value: "deepl", label: "DeepL" },
    { value: "openai", label: "OpenAI" },
    { value: "openai-compatible", label: "OpenAI Compatible" },
]

/** Target languages, the old menu's list and order (DeepL's first, then the ones DeepL lacks) */
export const TRANSLATE_LANGUAGES = [
    { value: "en-US", label: "English (US)" },
    { value: "en-GB", label: "English (UK)" },
    { value: "es", label: "Spanish" },
    { value: "fr", label: "French" },
    { value: "de", label: "German" },
    { value: "it", label: "Italian" },
    { value: "pt-BR", label: "Portuguese (BR)" },
    { value: "pt-PT", label: "Portuguese (PT)" },
    { value: "ru", label: "Russian" },
    { value: "ja", label: "Japanese" },
    { value: "ko", label: "Korean" },
    { value: "zh-hans", label: "Chinese (Simplified)" },
    { value: "zh-hant", label: "Chinese (Traditional)" },
    { value: "ar", label: "Arabic" },
    { value: "tr", label: "Turkish" },
    { value: "pl", label: "Polish" },
    { value: "nl", label: "Dutch" },
    { value: "sv", label: "Swedish" },
    { value: "nb", label: "Norwegian" },
    { value: "da", label: "Danish" },
    { value: "fi", label: "Finnish" },
    { value: "el", label: "Greek" },
    { value: "cs", label: "Czech" },
    { value: "hu", label: "Hungarian" },
    { value: "ro", label: "Romanian" },
    { value: "id", label: "Indonesian" },
    { value: "uk", label: "Ukrainian" },
    { value: "bg", label: "Bulgarian" },
    { value: "sk", label: "Slovak" },
    { value: "sl", label: "Slovenian" },
    { value: "et", label: "Estonian" },
    { value: "lv", label: "Latvian" },
    { value: "lt", label: "Lithuanian" },
    { value: "hi", label: "Hindi" },
    { value: "bn", label: "Bengali" },
    { value: "ta", label: "Tamil" },
    { value: "te", label: "Telugu" },
    { value: "mr", label: "Marathi" },
    { value: "kn", label: "Kannada" },
    { value: "ml", label: "Malayalam" },
    { value: "pa", label: "Punjabi" },
    { value: "fa", label: "Persian" },
    { value: "ur", label: "Urdu" },
    { value: "sw", label: "Swahili" },
    { value: "af", label: "Afrikaans" },
    { value: "ms", label: "Malay" },
    { value: "hr", label: "Croatian" },
    { value: "sr", label: "Serbian" },
    { value: "he", label: "Hebrew" },
    { value: "th", label: "Thai" },
    { value: "vi", label: "Vietnamese" },
]

/** The server default "en" is not in the list; the stored code is shown then. */
export function translateLanguageLabel(value: string) {
    return TRANSLATE_LANGUAGES.find(l => l.value === value)?.label ?? value
}

/** phoneShort: a long URL or model name in a row value */
export function shortValue(value: string) {
    return value.length > 20 ? `${value.slice(0, 19)}…` : value
}

/** The translation settings as the menu shows them; empty values fall back to these defaults (2.0.x). */
export function translateSettings(media: {
    vcTranslate?: boolean
    vcTranslateProvider?: string
    vcTranslateTargetLanguage?: string
    vcTranslateApiKey?: string
    vcTranslateBaseUrl?: string
    vcTranslateModel?: string
} | null | undefined) {
    const provider = media?.vcTranslateProvider || "google"
    return {
        enabled: media?.vcTranslate ?? false,
        provider,
        target: media?.vcTranslateTargetLanguage || "en",
        hasKey: !!media?.vcTranslateApiKey,
        apiKey: media?.vcTranslateApiKey || "",
        baseUrl: media?.vcTranslateBaseUrl || "http://localhost:1234/v1",
        model: media?.vcTranslateModel || (provider === "openai" ? "gpt-4o-mini" : "local-model"),
        usesOpenAI: provider === "openai" || provider === "openai-compatible",
    }
}

/** What a provider change stores along with it (handleTranslateProviderChange) */
export function translateProviderChanges(provider: string, media: { vcTranslateModel?: string, vcTranslateBaseUrl?: string } | null | undefined): [string, string][] {
    const changes: [string, string][] = [["vcTranslateProvider", provider]]
    const storedModel = media?.vcTranslateModel || ""
    if (provider === "openai" && (!storedModel || storedModel === "local-model")) changes.push(["vcTranslateModel", "gpt-4o-mini"])
    if (provider === "openai-compatible") {
        if (!media?.vcTranslateBaseUrl) changes.push(["vcTranslateBaseUrl", "http://localhost:1234/v1"])
        if (!storedModel) changes.push(["vcTranslateModel", "local-model"])
    }
    return changes
}

/** handleTranslateModelChange: OpenAI never keeps the local default */
export function translateModelValue(provider: string, model: string) {
    return provider === "openai" && (!model || model === "local-model") ? "gpt-4o-mini" : model
}

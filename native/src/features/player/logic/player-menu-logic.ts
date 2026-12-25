import type { VideoCoreFit, VideoCoreSettings } from "@/features/player/logic/video-core.atoms"
import type { Translate } from "@/lib/language/app-language"
import { isTabletScreen, type Size } from "@/lib/device/tablet-ui"
import { assSubtitlePos, SUB_MARGIN_Y } from "./control-sizes"
import { deviceScreen } from "./device-screen"
import { languageList, type PlayerTrack, type SkipSegment } from "./player-logic"
import { trackDisplayName, trackLanguage, trackLanguageName } from "./track-names"

// --- languages

export const PHONE_LANGUAGES: { en: string, de: string, codes: string }[] = [
    { en: "Japanese", de: "Japanisch", codes: "jpn,jp,jap,japanese" },
    { en: "German", de: "Deutsch", codes: "de,ger,deu,german" },
    { en: "English", de: "Englisch", codes: "en,eng,english" },
]

/** The language list a tapped track is remembered as for the next episodes */
export function rememberedCodes(track: PlayerTrack): string | null {
    const language = trackLanguage(track)
    // the next stream does not offer a track this app translated
    if (!language || (track.external && track.title?.endsWith(" (translated)"))) return null
    const own = PHONE_LANGUAGES.find(({ en }) => en === language.en)
    if (own) return own.codes
    const codes = [(track.lang ?? "").trim().toLowerCase(), ...language.codes, language.en.toLowerCase()]
    return [...new Set(codes)].filter(Boolean).join(",")
}

/** The track of an explicitly chosen language: no fallback to another language */
export function languageTrack(tracks: PlayerTrack[], type: "audio" | "sub", codes: string, currentId: number, blacklist = ""): PlayerTrack | null {
    const wanted = languageList(codes)
    const names = wanted.filter(entry => entry.length > 3)
    const blocked = type === "sub" ? languageList(blacklist) : []
    const titleHas = (track: PlayerTrack, words: string[]) => {
        const title = (track.title ?? "").toLowerCase()
        return words.some(word => title.includes(word))
    }
    const matches = tracks.filter(track => {
        if (track.type !== type) return false
        const lang = track.lang ?? ""
        const name = trackLanguageName(lang, en => en)?.toLowerCase()
        if (!name) return titleHas(track, names)
        return wanted.includes(lang.toLowerCase()) || names.some(word => name.includes(word))
    })
    return matches.find(track => track.id === currentId)
        ?? matches.find(track => !titleHas(track, blocked))
        ?? matches[0]
        ?? null
}

export function listSummary(value: string, t: Translate): string {
    const count = value.split(",").filter(entry => entry.trim()).length
    return count ? String(count) : t("None", "Keine")
}

// --- speed

export const SPEED_MIN = 0.25
export const SPEED_MAX = 2
export const SPEED_STEP = 0.05
export const SPEED_PRESETS = [0.5, 1, 1.2, 1.5, 2]

export function stepSpeed(rate: number, delta: number): number {
    return Math.min(SPEED_MAX, Math.max(SPEED_MIN, Math.round((rate + delta) * 100) / 100))
}

// --- choices

export type MenuOption<T> = { value: T, label: string } | { value: T, en: string, de: string }

export function optionText<T>(option: MenuOption<T>, t: Translate): string {
    return "label" in option ? option.label : t(option.en, option.de)
}

export const SUBTITLE_FONT_SIZES: MenuOption<number>[] = [
    { value: 54, en: "Small", de: "Klein" },
    { value: 62, en: "Medium", de: "Mittel" },
    { value: 72, en: "Large", de: "Groß" },
    { value: 82, en: "Extra large", de: "Sehr groß" },
    { value: 96, en: "Huge", de: "Riesig" },
    { value: 112, en: "Maximum", de: "Maximum" },
]

export const STYLE_COLORS: MenuOption<string>[] = [
    { value: "#FFFFFF", en: "White", de: "Weiß" },
    { value: "#000000", en: "Black", de: "Schwarz" },
    { value: "#808080", en: "Gray", de: "Grau" },
    { value: "#FFD700", en: "Yellow", de: "Gelb" },
    { value: "#00FFFF", en: "Cyan", de: "Cyan" },
    { value: "#FF69B4", en: "Pink", de: "Rosa" },
    { value: "#9370DB", en: "Purple", de: "Lila" },
    { value: "#00FF00", en: "Lime", de: "Hellgrün" },
]

export const SUBTITLE_OUTLINES: MenuOption<number>[] = [
    { value: 0, en: "None", de: "Keine" },
    { value: 2, en: "Small", de: "Klein" },
    { value: 3, en: "Medium", de: "Mittel" },
    { value: 4, en: "Large", de: "Groß" },
]

export const SUBTITLE_SHADOWS: MenuOption<number>[] = [
    { value: 0, en: "None", de: "Keine" },
    { value: 1, en: "Small", de: "Klein" },
    { value: 2, en: "Medium", de: "Mittel" },
    { value: 3, en: "Large", de: "Groß" },
]

/** ASS alpha: 0 is solid */
export const SUBTITLE_SHADOW_OPACITIES: MenuOption<number>[] = [
    { value: 0, label: "100%" },
    { value: 64, label: "80%" },
    { value: 77, label: "70%" },
    { value: 150, label: "50%" },
    { value: 200, label: "25%" },
    { value: 255, label: "0%" },
]

export const CAPTION_FONT_SIZES: MenuOption<number>[] = [
    { value: 4, en: "Small", de: "Klein" },
    { value: 5, en: "Medium", de: "Mittel" },
    { value: 5.7, en: "Large", de: "Groß" },
    { value: 6, en: "Phone default", de: "Standard am Handy" },
    { value: 6.1, en: "Larger", de: "Größer" },
    { value: 7, en: "Extra large", de: "Sehr groß" },
    { value: 7.5, en: "Huge", de: "Riesig" },
    { value: 9, en: "Maximum", de: "Maximum" },
]

export const CAPTION_SHADOWS: MenuOption<number>[] = [
    { value: 0, en: "None", de: "Keine" },
    { value: 2, en: "Small", de: "Klein" },
    { value: 4, en: "Medium", de: "Mittel" },
    { value: 6, en: "Large", de: "Groß" },
]

export const CAPTION_BACKGROUND_OPACITIES: MenuOption<number>[] = [
    { value: 0, label: "0 %" },
    { value: 0.25, label: "25 %" },
    { value: 0.5, label: "50 %" },
    { value: 0.7, label: "70 %" },
    { value: 0.8, label: "80 %" },
    { value: 1, label: "100 %" },
]

// --- subtitle look

type SubtitleCustomization = VideoCoreSettings["subtitleCustomization"]
type CaptionCustomization = VideoCoreSettings["captionCustomization"]

export const SUBTITLE_LOOK_DEFAULTS: Required<Omit<SubtitleCustomization, "fontName">> = {
    enabled: false,
    fontSize: 62,
    primaryColor: "#FFFFFF",
    outlineColor: "#000000",
    backColor: "#000000",
    backColorOpacity: 0,
    outline: 3,
    shadow: 0,
    bold: false,
}

export const CAPTION_LOOK_DEFAULTS: Required<Omit<CaptionCustomization, "fontSize">> = {
    textColor: "#FFFFFF",
    backgroundColor: "#000000",
    textShadow: 4,
    textShadowColor: "#000000",
    backgroundOpacity: 0,
    bold: false,
}

export const CAPTION_FONT_SIZE_PHONE = 6
export const CAPTION_FONT_SIZE_TABLET = 5
const CAPTION_FONT_SIZE_LOW = 7

export function captionDefaultFontSize(screen: Size | null, pictureHeight: number | null = null): number {
    if (screen && isTabletScreen(screen)) return CAPTION_FONT_SIZE_TABLET
    // 6 % of such a low picture cannot be read
    const low = pictureHeight !== null && pictureHeight >= 210 && pictureHeight < 300
    return low ? CAPTION_FONT_SIZE_LOW : CAPTION_FONT_SIZE_PHONE
}

/** `defaults` with every field that `chosen` really sets */
function filled<D extends object, C extends object>(defaults: D, chosen: C | undefined): D & C {
    const set = Object.entries(chosen ?? {}).filter(([, value]) => value !== undefined)
    return { ...defaults, ...Object.fromEntries(set) } as D & C
}

export function subtitleLook(settings: VideoCoreSettings) {
    return filled(SUBTITLE_LOOK_DEFAULTS, settings.subtitleCustomization)
}

export function captionLook(settings: VideoCoreSettings, screen: Size | null = deviceScreen()) {
    return filled({ ...CAPTION_LOOK_DEFAULTS, fontSize: captionDefaultFontSize(screen) }, settings.captionCustomization)
}

/** Stores only what was changed: a size nobody chose keeps following the screen */
export function withCaptionLook(settings: VideoCoreSettings, patch: Partial<CaptionCustomization>): VideoCoreSettings {
    return { ...settings, captionCustomization: { ...settings.captionCustomization, ...patch } }
}

export function withSubtitleLook(settings: VideoCoreSettings, patch: Partial<SubtitleCustomization>): VideoCoreSettings {
    const look = subtitleLook(settings)
    // a first change must not bring back values that were switched off long ago
    const startsFresh = !look.enabled && patch.enabled === true && Object.keys(patch).length > 1
    return { ...settings, subtitleCustomization: { ...(startsFresh ? SUBTITLE_LOOK_DEFAULTS : look), ...patch } }
}

// --- mpv subtitles

export type SubtitleKind = "ass" | "text"

const CODECS: Record<SubtitleKind, string[]> = {
    ass: ["ass", "ssa"],
    text: ["subrip", "srt", "webvtt", "vtt", "mov_text", "text", "microdvd", "subviewer", "sami", "realtext", "jacosub", "mpl2", "pjs", "vplayer", "stl"],
}

/** null for picture subtitles (PGS, DVD) and without a codec */
export function subtitleKind(codec: string | null | undefined): SubtitleKind | null {
    const name = (codec ?? "").toLowerCase()
    if (CODECS.ass.includes(name)) return "ass"
    return CODECS.text.includes(name) ? "text" : null
}

export function assStyleCount(codecPrivate: string | null | undefined): number {
    return codecPrivate?.match(/^Style:/gm)?.length ?? 0
}

/** "#AARRGGBB" */
export function mpvColor(hex: string, opacity = 1): string {
    const alpha = Math.round(Math.min(1, Math.max(0, opacity)) * 255)
    return `#${alpha.toString(16).padStart(2, "0")}${hex.replace("#", "")}`.toUpperCase()
}

type MpvProperties = [string, string][]

const yesNo = (on: boolean) => on ? "yes" : "no"
const oneDecimal = (value: number) => String(Math.round(value * 10) / 10)

/** Keeps subtitles on the video, scaling with it, instead of in the black bars. Signs with a place of their own stay there: ASS moves by sub-pos */
function placeProperties(kind: SubtitleKind | null, scale: number, marginY: number, posShare: number): MpvProperties {
    const ass = kind === "ass"
    return [
        ["sub-use-margins", "no"],
        ["sub-scale-with-window", "no"],
        ["sub-margin-y", String(kind === "text" ? Math.round(marginY) : SUB_MARGIN_Y)],
        ["sub-pos", String(ass ? assSubtitlePos(marginY, posShare) : 100)],
        ["sub-scale", String(ass ? scale : 1)],
    ]
}

function textProperties(look: ReturnType<typeof captionLook>, grow: number): MpvProperties {
    const box = look.backgroundOpacity > 0
    return [
        ["sub-ass-override", "scale"],
        ["sub-font-size", oneDecimal(look.fontSize * grow * 7.2)],
        ["sub-color", mpvColor(look.textColor)],
        ["sub-bold", yesNo(look.bold)],
        ["sub-border-style", box ? "background-box" : "outline-and-shadow"],
        ["sub-back-color", mpvColor(look.backgroundColor, look.backgroundOpacity)],
        ["sub-border-size", box ? "3" : "2.6"],
        ["sub-border-color", mpvColor(look.textShadowColor, box ? 1 : 0.93)],
        ["sub-blur", box ? "0" : "0.6"],
        ["sub-shadow-offset", String(look.textShadow / 4)],
        ["sub-shadow-color", mpvColor(look.textShadowColor, 0.8)],
    ]
}

function assProperties(look: ReturnType<typeof subtitleLook>): MpvProperties {
    return [
        ["sub-ass-override", "force"],
        // ASS sizes are meant for 1080 lines, mpv counts in 720
        ["sub-font-size", oneDecimal(look.fontSize * 0.75)],
        ["sub-color", mpvColor(look.primaryColor)],
        ["sub-bold", yesNo(look.bold)],
        ["sub-border-style", "outline-and-shadow"],
        ["sub-border-color", mpvColor(look.outlineColor)],
        ["sub-border-size", String(look.outline)],
        ["sub-blur", "0"],
        ["sub-shadow-offset", String(look.shadow)],
        ["sub-shadow-color", mpvColor(look.backColor, 1 - look.backColorOpacity / 255)],
    ]
}

export function subtitleLookProperties(
    settings: VideoCoreSettings,
    kind: SubtitleKind | null,
    assStyles: number,
    marginY = SUB_MARGIN_Y,
    screen: Size | null = deviceScreen(),
    pictureHeight: number | null = null,
    posShare = 1,
): MpvProperties {
    const place = placeProperties(kind, settings.subtitleScale ?? 1, marginY, posShare)
    if (kind === "text") {
        // a chosen size grows on a low picture like the default does
        const grow = captionDefaultFontSize(screen, pictureHeight) / captionDefaultFontSize(screen)
        return [...place, ...textProperties(captionLook(settings, screen), grow)]
    }
    const look = subtitleLook(settings)
    // several styles tell speakers and signs apart, they keep their look
    if (kind === "ass" && look.enabled && assStyles <= 1) return [...place, ...assProperties(look)]
    return [...place, ["sub-ass-override", "scale"]]
}

// --- picture and time bar

export function colourProperties(on: boolean, enhancement: VideoCoreSettings["videoEnhancement"]): MpvProperties {
    const names = ["contrast", "saturation", "brightness"] as const
    return names.map(name => [name, on && enhancement.enabled ? String(Math.round((enhancement[name] - 1) * 100)) : "0"])
}

export type TimeBarPiece = { start: number, end: number, skip: boolean }

/** Seconds two times may differ and still count as the same */
const SAME_TIME = 0.5

export function timeBarPieces(duration: number, chapterStarts: number[], segments: SkipSegment[]): TimeBarPiece[] {
    if (duration <= 0) return [{ start: 0, end: 0, skip: false }]
    const cuts = (chapterStarts.length ? chapterStarts : segments.flatMap(({ start, end }) => [start, end]))
        .filter(cut => cut > SAME_TIME && cut < duration - SAME_TIME)
        .sort((a, b) => a - b)
        .filter((cut, i, sorted) => i === 0 || cut - sorted[i - 1]! > SAME_TIME)
    return [0, ...cuts].map((start, i) => {
        const end = cuts[i] ?? duration
        return { start, end, skip: segments.some(s => start >= s.start - SAME_TIME && end <= s.end + SAME_TIME) }
    })
}

// --- translated subtitles

export const TRANSLATE_PROVIDERS: { value: string, label: string }[] = [
    { value: "google", label: "Google Free" },
    { value: "deepl", label: "DeepL" },
    { value: "openai", label: "OpenAI" },
    { value: "openai-compatible", label: "OpenAI Compatible" },
]

export const TRANSLATE_LANGUAGES: { value: string, label: string }[] = Object.entries({
    "en-US": "English (US)", "en-GB": "English (UK)", es: "Spanish", fr: "French", de: "German", it: "Italian",
    "pt-BR": "Portuguese (BR)", "pt-PT": "Portuguese (PT)", ru: "Russian", ja: "Japanese", ko: "Korean",
    "zh-hans": "Chinese (Simplified)", "zh-hant": "Chinese (Traditional)", ar: "Arabic", tr: "Turkish", pl: "Polish",
    nl: "Dutch", sv: "Swedish", nb: "Norwegian", da: "Danish", fi: "Finnish", el: "Greek", cs: "Czech", hu: "Hungarian",
    ro: "Romanian", id: "Indonesian", uk: "Ukrainian", bg: "Bulgarian", sk: "Slovak", sl: "Slovenian", et: "Estonian",
    lv: "Latvian", lt: "Lithuanian", hi: "Hindi", bn: "Bengali", ta: "Tamil", te: "Telugu", mr: "Marathi", kn: "Kannada",
    ml: "Malayalam", pa: "Punjabi", fa: "Persian", ur: "Urdu", sw: "Swahili", af: "Afrikaans", ms: "Malay", hr: "Croatian",
    sr: "Serbian", he: "Hebrew", th: "Thai", vi: "Vietnamese",
}).map(([value, label]) => ({ value, label }))

export function translateLanguageLabel(value: string, t: Translate): string {
    const track: PlayerTrack = { id: 0, type: "sub", lang: value, title: "" }
    const known = trackLanguage(track)
    if (known && known.en !== known.de) return trackDisplayName(track, t)
    return TRANSLATE_LANGUAGES.find(language => language.value === value)?.label ?? value
}

export function shortValue(value: string): string {
    return value.length > 20 ? `${value.slice(0, 19)}…` : value
}

type TranslateMedia = {
    vcTranslate?: boolean
    vcTranslateProvider?: string
    vcTranslateTargetLanguage?: string
    vcTranslateApiKey?: string
    vcTranslateBaseUrl?: string
    vcTranslateModel?: string
}

const OPENAI_MODEL = "gpt-4o-mini"
const LOCAL_MODEL = "local-model"
const LOCAL_URL = "http://localhost:1234/v1"

export function translateSettings(media: TranslateMedia | null | undefined) {
    const provider = media?.vcTranslateProvider || "google"
    const apiKey = media?.vcTranslateApiKey || ""
    return {
        enabled: media?.vcTranslate ?? false,
        provider,
        target: media?.vcTranslateTargetLanguage || "en",
        hasKey: !!apiKey,
        apiKey,
        baseUrl: media?.vcTranslateBaseUrl || LOCAL_URL,
        model: media?.vcTranslateModel || (provider === "openai" ? OPENAI_MODEL : LOCAL_MODEL),
        usesOpenAI: provider === "openai" || provider === "openai-compatible",
    }
}

/** What to store when `provider` is picked: the provider and the defaults it needs */
export function translateProviderChanges(
    provider: string,
    media: Pick<TranslateMedia, "vcTranslateModel" | "vcTranslateBaseUrl"> | null | undefined,
): [string, string][] {
    const changes: [string, string][] = [["vcTranslateProvider", provider]]
    const model = media?.vcTranslateModel ?? ""
    if (translateModelValue(provider, model) !== model) changes.push(["vcTranslateModel", OPENAI_MODEL])
    if (provider === "openai-compatible") {
        if (!media?.vcTranslateBaseUrl) changes.push(["vcTranslateBaseUrl", LOCAL_URL])
        if (!model) changes.push(["vcTranslateModel", LOCAL_MODEL])
    }
    return changes
}

export function translateModelValue(provider: string, model: string): string {
    return provider === "openai" && (!model || model === LOCAL_MODEL) ? OPENAI_MODEL : model
}

/** "1x", "1.25x": the same words as on the player's button */
export const speedName = (speed: number) => `${Number(speed.toFixed(2))}x`

export function fitLabel(fit: VideoCoreFit, t: Translate) {
    if (fit === "cover") return t("Zoom to fill", "Zoomen (füllen)")
    if (fit === "fill") return t("Stretch", "Strecken")
    return t("Fit", "Anpassen")
}

export const boostLabel = (boost: number, t: Translate) => boost <= 1 ? t("Off", "Aus") : `${Math.round(boost * 100)} %`

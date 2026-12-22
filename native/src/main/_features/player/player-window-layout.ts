import type { Size } from "@/lib/tablet-ui"
import type { VideoCoreSettings } from "@/main/_features/video-core/video-core.atoms"
import { controlSizes, textRoom } from "./control-sizes"
import { languageList, type PlayerTrack } from "./player-logic"
import { captionDefaultFontSize, captionLook, languageTrack, PHONE_LANGUAGES, STYLE_COLORS, type SubtitleKind, withCaptionLook } from "./player-menu-logic"
import { languageChoice, trackLanguage } from "./track-names"

/*
 * The two windows of the player ("Subtitles & audio" and "Settings"): where they stand, what is in them, and how their
 * controls change the stored values. Drawing is in player-menu.tsx.
 */

type Insets = { top: number, right: number, bottom: number, left: number }

/** Head row, five rows and the padding: leaves 112dp under it for the subtitle on a 412dp high phone */
export const WINDOW_HEIGHT = 292
export const WINDOW_HEAD = 44
export const WINDOW_ROW = 48
export const WINDOW_GAP = 12
export const WINDOW_PAD = 8
const WINDOW_MAX_WIDTH = 900
/** Four rows under the head; a lower tablet lets the window cover the play button instead */
const TABLET_WINDOW_MIN = 240
const SHEET_LANGUAGES = 642
const SHEET_SETTINGS = 772
/** On the card the page brings the picture up to this y while a sheet is open */
export const SHEET_PICTURE_TOP = 40

/** wide = columns side by side, narrow = the portrait content scrolling in the landscape window, sheet = docked to the bottom */
export type MenuWindow = { kind: "wide" | "narrow" | "sheet", top: number, left: number, width: number, height: number, lookWidth: number }

/** Room a landscape window or a sheet takes; the keyboard comes off its height */
export function menuWindow({ screen, insets, isTablet, keyboard = 0, languages }: {
    screen: Size
    insets: Insets
    isTablet: boolean
    keyboard?: number
    languages: boolean
}): MenuWindow {
    if (screen.width <= screen.height) {
        const most = screen.height - Math.max(48, insets.top + 8) - keyboard
        // the subtitle on the picture above stays in view, so the look can be judged while it changes
        const free = screen.height - Math.max(SHEET_PICTURE_TOP, insets.top) - Math.round(screen.width * 9 / 16)
        const height = languages ? Math.min(SHEET_LANGUAGES, Math.max(free, 320), most) : Math.min(SHEET_SETTINGS, most)
        return { kind: "sheet", top: screen.height - keyboard - height, left: 0, width: screen.width, height, lookWidth: 0 }
    }
    const edge = isTablet ? 24 : 8
    const left = Math.max(edge, insets.left)
    const right = Math.max(edge, insets.right)
    const width = Math.min(screen.width - left - right, WINDOW_MAX_WIDTH)
    // the same steps as the screen's width, less what a cut-out takes
    const room = width + 2 * edge
    const top = isTablet ? insets.top + 66 : Math.max(8, insets.top)
    // a tablet keeps the centre row in view beside its window: the window ends over the play button
    const overPlay = Math.floor(screen.height / 2 - controlSizes(screen.width).play / 2) - 12 - top
    const most = isTablet && overPlay >= TABLET_WINDOW_MIN ? Math.min(WINDOW_HEIGHT, overPlay) : WINDOW_HEIGHT
    const height = Math.max(120, Math.min(most, screen.height - top - 8 - keyboard))
    return {
        kind: room < 720 ? "narrow" : "wide",
        top, width, height,
        left: isTablet ? screen.width - right - width : left,
        lookWidth: room < 860 ? 440 : 500,
    }
}

/** A half row of "More" without its label: padding, icon and gap; the chevron with its gap */
const PAIR_REST = 24 + 20 + 8
const PAIR_CHEVRON = 16 + 8

/** Whether the rows of "More" stand two by two in an upright window: only while every label keeps to one line */
export function pairsFit(rows: { label: string, chevron?: boolean }[], width: number, fontScale = 1) {
    const half = (width - 2 * WINDOW_PAD) / 2
    return rows.every(row => textRoom(row.label, 15, fontScale) <= half - PAIR_REST - (row.chevron ? PAIR_CHEVRON : 0))
}

/* ── Languages ────────────────────────────────────────────────────────── */

/** track null = the episode does not have the language; `next` = it is the stored wish for the coming episodes */
export type WishLanguage = { en: string, de: string, codes: string, track: PlayerTrack | null, next: boolean }

/** A code as a choice of the settings; Japanese, German and English with the code lists stored since 2.0 */
function choiceOf(code: string | undefined) {
    const language = code && code !== "none" ? languageChoice(code) : null
    return PHONE_LANGUAGES.find(entry => entry.en === language?.en) ?? language
}

/**
 * A list's rows from top to bottom: the languages this user most likely wants (app language, stored wish, English; for the
 * audio Japanese first), the episode's other tracks, then what is left of Japanese, German and English without a track.
 */
export function languageRows(tracks: PlayerTrack[], type: "audio" | "sub", stored: string, blacklist = "", appLanguage = "en"):
    { wishes: WishLanguage[], others: PlayerTrack[], missing: WishLanguage[] } {
    const wished = choiceOf(languageList(stored)[0])
    const row = (language: { en: string, de: string, codes: string }): WishLanguage => {
        const track = languageTrack(tracks, type, language.codes, -1, blacklist)
        return { ...language, track, next: !track && language.en === wished?.en }
    }
    const top = [...(type === "audio" ? [choiceOf("ja")] : []), choiceOf(appLanguage), wished, choiceOf("en")].flatMap(language => language ? [language] : [])
    const wishes = top.filter((language, index) => top.findIndex(other => other.en === language.en) === index).map(row)
    const taken = new Set(wishes.map(wish => wish.track?.id))
    const others = tracks.filter(track => track.type === type && !taken.has(track.id))
    // a track that does not tell its language may be the one that seems to be missing: only what is there then
    if (others.some(track => !trackLanguage(track))) return { wishes: wishes.filter(wish => wish.track), others, missing: [] }
    return {
        wishes,
        others,
        missing: PHONE_LANGUAGES.filter(language => !wishes.some(wish => wish.en === language.en)).map(row).filter(wish => !wish.track),
    }
}

/**
 * mpv's `video-align-y` that puts the picture's top at `top` in an upright frame (-1 = the frame's edge, 0 = its middle):
 * the sheet "Subtitles & audio" covers the middle, the picture with its subtitle stands above it. 0 without a free strip.
 */
export function sheetPictureAlign(frameHeight: number, pictureHeight: number, top: number) {
    const strip = frameHeight - pictureHeight
    return strip > 0 ? Math.round(Math.min(0, 2 * top / strip - 1) * 1000) / 1000 : 0
}

/* ── Subtitle look ────────────────────────────────────────────────────── */

const SIZE_MIN = 50
const SIZE_MAX = 200
export const HEIGHT_MIN = -2
export const HEIGHT_MAX = 5

const COLOUR_ORDER = ["White", "Yellow", "Cyan", "Lime", "Pink", "Purple", "Gray", "Black"]
export const LOOK_COLORS = COLOUR_ORDER.flatMap(name => STYLE_COLORS.filter(option => "en" in option && option.en === name))

/** Which rows work for the playing subtitle; `own` = it brings several styles, which mpv leaves as they are */
export function lookRows(kind: SubtitleKind | null, playing: boolean, assStyles: number) {
    const own = playing && kind === "ass" && assStyles > 1
    return { place: playing, size: playing && kind !== null, style: playing && kind !== null && !own, background: kind !== "ass", own }
}

/** The text size in percent of the automatic one, whatever that is for the picture on screen (subtitleLookProperties) */
export function sizePercent(settings: VideoCoreSettings, kind: SubtitleKind | null, screen: Size | null) {
    if (kind === "ass") return Math.round((settings.subtitleScale ?? 1) * 100)
    return Math.round(captionLook(settings, screen).fontSize / captionDefaultFontSize(screen) * 100)
}

/** The next full ten percent up or down, null at the end */
export function stepPercent(percent: number, direction: 1 | -1) {
    const next = direction > 0 ? Math.floor(percent / 10) * 10 + 10 : Math.ceil(percent / 10) * 10 - 10
    if (direction > 0 ? percent >= SIZE_MAX : percent <= SIZE_MIN) return null
    return Math.min(SIZE_MAX, Math.max(SIZE_MIN, next))
}

/** 100 % stores no text size, so it keeps following the screen */
export function withSizePercent(settings: VideoCoreSettings, kind: SubtitleKind | null, percent: number, screen: Size | null): VideoCoreSettings {
    if (kind === "ass") return { ...settings, subtitleScale: percent / 100 }
    return withCaptionLook(settings, { fontSize: percent === 100 ? undefined : Math.round(captionDefaultFontSize(screen) * percent) / 100 })
}

export function stepHeight(height: number, direction: 1 | -1) {
    const next = height + direction
    return next < HEIGHT_MIN || next > HEIGHT_MAX ? null : next
}

export function stepDelay(delay: number, step: number) {
    // `+ 0` turns -0 into 0
    return Math.round((delay + step) * 10) / 10 + 0
}

/** Look, height, size and delay back to the usual; the languages stay */
export function resetLook(settings: VideoCoreSettings): VideoCoreSettings {
    return { ...settings, captionCustomization: {}, subtitleCustomization: { enabled: false }, subtitleHeight: 0, subtitleScale: 1, subtitleDelay: 0 }
}

/* ── Settings ─────────────────────────────────────────────────────────── */

export type MenuEntry = "speed" | "quality" | "skip" | "autoNext" | "sleep" | "autoPlay" | "advanced"
    | "volume" | "boost" | "fit" | "colours" | "pip" | "cast" | "external" | "save" | "keep"

/**
 * What the settings menu lists. The quality only where the picture has no pill for it. Speed and quality are
 * two fields on top of a sheet and rows in the columns of the wide window, where "Advanced" stands under "More": five rows fit.
 */
export function menuEntries({ wide, qualities, inPicture, volume, pip, cast, save, keep }: {
    wide: boolean
    qualities: number
    inPicture?: { quality: boolean }
    volume: boolean
    pip: boolean
    cast: boolean
    save: boolean
    keep: boolean
}): { fields: MenuEntry[], playback: MenuEntry[], picture: MenuEntry[], more: MenuEntry[] } {
    const only = (shown: boolean, entry: MenuEntry): MenuEntry[] => shown ? [entry] : []
    const quality = only(qualities > 1 && !inPicture?.quality, "quality")
    return {
        fields: wide ? [] : ["speed", ...quality],
        playback: wide ? ["speed", "skip", "autoNext", "sleep", "autoPlay"] : ["skip", "autoNext", "sleep", "autoPlay", "advanced"],
        picture: [...(wide ? quality : []), ...only(volume, "volume"), "boost", "fit", "colours"],
        more: [...only(pip, "pip"), ...only(cast, "cast"), "external", ...only(save, "save"), ...only(keep, "keep"), ...only(wide, "advanced")],
    }
}

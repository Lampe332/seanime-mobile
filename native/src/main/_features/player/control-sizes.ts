/**
 * The player bars' sizes by the player's width (media-core-controls.css `--vc-*`). From 1000dp (a tablet, the player fills
 * the screen) they are 2.0.33's tablet values: 48dp buttons, 24dp icons, an 88dp play button, 68dp seek buttons 64dp apart,
 * 1.5rem sides, .875rem over the top row and .5rem + at least 1.25rem under the time bar, 15dp time text, a 5px track with
 * a 16dp thumb. From 560dp (phone landscape) the CSS's middle tier: .875rem sides, .625rem over the top row, .375rem
 * under the time bar, 14dp time text, a 4px track with a 14dp thumb. Below that the portrait values (3px, 12dp).
 */
export type ControlSizes = {
    button: number
    icon: number
    play: number
    playIcon: number
    seek: number
    /** previous and next episode, at the ends of the centre row */
    episode: number
    episodeIcon: number
    centerGap: number
    padX: number
    padTop: number
    /** under the bottom bar, before the system inset rule (`bottomPad`) */
    padBottom: number
    timeText: number
    titleText: number
    /** `--vc-track`: height of the time bar's visible track */
    track: number
    /** `--vc-thumb`: the time bar's thumb (1.35× while scrubbing) */
    thumb: number
}

export const TABLET_CONTROLS_MIN_WIDTH = 1000

export function controlSizes(width: number): ControlSizes {
    if (width >= TABLET_CONTROLS_MIN_WIDTH) {
        return { button: 48, icon: 24, play: 88, playIcon: 38, seek: 68, episode: 56, episodeIcon: 26, centerGap: 64, padX: 24, padTop: 14, padBottom: 8, timeText: 15, titleText: 15, track: 5, thumb: 16 }
    }
    const wide = width >= 560
    return {
        button: 44,
        icon: wide ? 22 : 20,
        play: wide ? 76 : 60,
        playIcon: wide ? 34 : 27,
        seek: wide ? 60 : 48,
        episode: wide ? 48 : 40,
        episodeIcon: wide ? 22 : 18,
        centerGap: wide ? 40 : 20,
        padX: wide ? 14 : 6,
        padTop: wide ? 10 : 4,
        padBottom: wide ? 6 : 2,
        timeText: wide ? 14 : 12,
        titleText: 14,
        track: wide ? 4 : 3,
        thumb: wide ? 14 : 12,
    }
}

/**
 * Room under the bottom bar (`.vc-bar--bottom`: `--vc-pad-b + --vc-pad-safe-b`). Where the player fills the screen
 * (`[data-vc-inline="false"]` or fullscreen; a tablet always) the safe part is `max(1.25rem, safe-area-inset-bottom)`:
 * 2 + 20 = 22dp upright, 6 + 20 = 26dp from 560dp, 8 + 20 on a tablet – the old WebView reported no inset, so 1.25rem.
 * Otherwise the system inset.
 */
export function bottomPad(width: number, fillsScreen: boolean, insetBottom: number) {
    const sizes = controlSizes(width)
    if (fillsScreen || width >= TABLET_CONTROLS_MIN_WIDTH) return sizes.padBottom + Math.max(20, insetBottom)
    return insetBottom + sizes.padBottom
}

/**
 * Room over the top bar (`.vc-bar--top`: `--vc-pad-t + --vc-pad-safe-t`). Filling the screen the safe part is
 * `env(safe-area-inset-top)`, which the old WebView reported as 0 (the status bar is hidden, the cutout sits at a side
 * in landscape): just `--vc-pad-t`. Otherwise under the system inset.
 */
export function topPad(width: number, fillsScreen: boolean, insetTop: number) {
    return (fillsScreen ? 0 : insetTop) + controlSizes(width).padTop
}

/**
 * The box on the anime page (r22, 2.0.x inline player: the same bars by the box's width). A box under 300dp high (a phone:
 * ~214dp) has no room for the 60dp play button between the bars, so the centre gets 48dp play and 40dp seek buttons
 * (still ≥ 40dp + 4dp slop); the bars keep their sizes. A taller box (tablet) keeps the width's values.
 */
export const BOX_COMPACT_HEIGHT = 300

export function boxControlSizes(width: number, height: number): ControlSizes {
    const sizes = controlSizes(width)
    if (height >= BOX_COMPACT_HEIGHT) return sizes
    return { ...sizes, play: 48, playIcon: 22, seek: 40, episode: 40, episodeIcon: 18, centerGap: 16 }
}

/** The card's top row keeps 8dp of scrim under it instead of 24 (the card is ~214dp high). */
export const BOX_BAR_FADE = 8

/** The bottom row's least height: the time, the time bar and the size button in one line */
export const TIME_BAR_ROW = 44

/** The bottom bar in every size: its one row and the room under it */
export function barsHeight(width: number, fillsScreen: boolean, insetBottom: number) {
    return Math.max(TIME_BAR_ROW, controlSizes(width).button) + bottomPad(width, fillsScreen, insetBottom)
}

/** the normal caption size (5 % of the picture) in mpv's 720-line units */
const NORMAL_SUB_FONT = 36
/** two subtitle lines in font sizes (measured on the S22) */
const SUB_LINE = 1.05

/** mpv's subtitle margin over the bottom of the video, in its 720-line units */
export const SUB_MARGIN_Y = 34

/** One step of the setting "Height" (`subtitleHeight`, -2 to 5): 2 % of the picture */
const SUB_HEIGHT_STEP = 14.4

/** The picture inside the player's frame, in dp: its height as mpv counts the subtitles' 720 lines, and the black strip under it */
export type PictureArea = { height: number, strip: number }

/**
 * `cover` ("Zoom"): mpv sets the subtitles into the visible screen (sub-use-margins), sizes counted by the picture as it
 * would stand without the zoom (libass fit_height), so there is no strip and the height is the contained one.
 */
export function pictureArea({ width, height, aspect, fit }: { width: number, height: number, aspect: number, fit: "contain" | "cover" | "fill" }): PictureArea {
    if (fit === "fill" || width <= 0 || height <= 0 || !(aspect > 0)) return { height: Math.max(0, height), strip: 0 }
    const contained = Math.min(height, width / aspect)
    return { height: contained, strip: fit === "cover" ? 0 : (height - contained) / 2 }
}

/** Where the subtitles stand without the bars: low in the picture everywhere, moved by the setting "Height" */
export function restingSubtitleMargin(subtitleHeight: number) {
    return SUB_MARGIN_Y + subtitleHeight * SUB_HEIGHT_STEP
}

/**
 * The margin while the bars are shown: 8dp over the bottom bar (`bars` dp from the frame's bottom edge). A picture that
 * ends over the bar (a phone held upright) keeps the resting margin, so nothing jumps there. `play` (the card only, its
 * play button's height): `lines` in `fontSize` (720-line units, null = the track's own style) stay under that button.
 */
export function barsSubtitleMargin({ picture, resting, bars, play, fontSize, lines = 2 }: {
    picture: PictureArea, resting: number, bars: number, play?: number, fontSize: number | null, lines?: number
}) {
    if (picture.height <= 0) return resting
    const raised = Math.ceil((bars + 8 - picture.strip) / picture.height * 720)
    if (play === undefined) return Math.max(resting, raised)
    const under = Math.floor((picture.height / 2 - play / 2 - 1) / picture.height * 720 - lines * SUB_LINE * (fontSize ?? NORMAL_SUB_FONT))
    return Math.max(resting, Math.min(raised, under))
}

/**
 * The same margin for an ASS track as mpv's `sub-pos` (percent, 100 = the track's own place): it moves only lines at the
 * bottom without a position of their own, signs stay (libass: line_position does not count for \pos, \move or \clip).
 * `share`: the picture's height in the frame's, under 1 only for `cover`, where the percent count the whole screen.
 */
export function assSubtitlePos(margin: number, share = 1) {
    return Math.round((100 - (margin - SUB_MARGIN_Y) / 7.2 * share) * 10) / 10
}

/** The skip button's height; on the card it fits between the time bar and the centre row */
export const SKIP_HEIGHT = 48
export const BOX_SKIP_HEIGHT = 32

const MIN_CENTRE_GAP = 12

/** The centre row: back, play, forward; with the episode buttons one more at each end */
export function centreRowWidth(sizes: ControlSizes, episodes: boolean, gap: number) {
    return sizes.play + sizes.seek * 2 + gap * 2 + (episodes ? (sizes.episode + gap) * 2 : 0)
}

/** The gap in the centre row: the size's own, less where the row would not fit `width`. */
export function centreGap(sizes: ControlSizes, episodes: boolean, width: number) {
    const room = width - sizes.padX * 2
    const fits = Math.floor((room - centreRowWidth(sizes, episodes, 0)) / (episodes ? 4 : 2))
    return Math.max(MIN_CENTRE_GAP, Math.min(sizes.centerGap, fits))
}

/** Letters as wide as the font size: Chinese, Japanese, Korean and full-width signs */
const WIDE_LETTER = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/

/** About the width of a semibold text, to choose a layout before it is drawn */
export function textRoom(text: string, fontSize: number, fontScale = 1) {
    let letters = 0
    for (const letter of text) letters += WIDE_LETTER.test(letter) ? 1 : 0.55
    return Math.ceil(Math.round(letters * fontSize * fontScale * 1000) / 1000)
}

/** The labelled buttons in the top bar (subtitles and audio, quality, speed, settings) */
export const PILL_HEIGHT = 36
export const PILL_FONT = 13
export const PILL_ICON = 16
export const PILL_PAD = 11
export const PILL_GAP = 8

/** The title beside the labelled buttons gets at least this much */
export const TITLE_ROOM = 110

/** The labelled buttons of one row: their words, null = the button is not in it */
export type HeaderPillTexts = { languages: string | null, quality: string | null, speed: string | null, settings: string | null }

/**
 * Which labelled buttons show their word in `room` dp (without the X and the gap after it); the others are only their
 * icon. The settings lose theirs first, then the languages, then the quality; the speed always keeps its value.
 */
export function headerPills({ room, title, texts, fontScale = 1 }: { room: number, title: boolean, texts: HeaderPillTexts, fontScale?: number }) {
    const pill = (text: string | null, word: boolean) => text === null ? 0
        : PILL_GAP + PILL_PAD * 2 + 2 + PILL_ICON + (word ? 6 + textRoom(text, PILL_FONT, fontScale) : 0)
    const steps = [
        { settings: true, languages: true, quality: true },
        { settings: false, languages: true, quality: true },
        { settings: false, languages: false, quality: true },
        { settings: false, languages: false, quality: false },
    ]
    const free = room - (title ? TITLE_ROOM : 0)
    return steps.find(step => pill(texts.languages, step.languages) + pill(texts.quality, step.quality) + pill(texts.speed, true)
        + pill(texts.settings, step.settings) <= free) ?? steps[steps.length - 1]
}

/**
 * The row right over the time bar (Nick, 22.12.): "Skip Opening" at the left, "Auto skip" at the right. Which of the two
 * have room for their whole name in `room` dp; a small card always keeps the middle free for the subtitle.
 */
export function skipRow({ room, smallCard, skipLong, autoLong, autoShort }: { room: number, smallCard: boolean, skipLong: number, autoLong: number, autoShort: number }) {
    if (smallCard) return { skipShort: skipLong > room * 0.35, autoShort: true }
    return { skipShort: skipLong + PILL_GAP + autoShort > room, autoShort: skipLong + PILL_GAP + autoLong > room }
}

/** mpv's own side margin of a subtitle line. Unlike the one below, 960 of these units are the picture's whole width */
export const SUB_MARGIN_X = 19

/**
 * The side margin while those two stand beside the subtitle: a long line wraps between them. `side`: how far the wider one
 * reaches in from its edge of the frame. Half of the picture always stays for the line.
 */
export function sideSubtitleMargin({ picture, frameWidth, aspect, cover, side }: { picture: PictureArea, frameWidth: number, aspect: number, cover: boolean, side: number }) {
    if (picture.height <= 0 || side <= 0) return SUB_MARGIN_X
    const width = cover ? frameWidth : Math.min(frameWidth, picture.height * aspect)
    const inside = Math.min(side + 8 - (frameWidth - width) / 2, width / 4)
    return Math.max(SUB_MARGIN_X, Math.ceil(inside / width * 960))
}

/** Beside the two buttons on a small card a line has so little width that it breaks into three */
export const NARROW_SUB_LINES = 3

/**
 * How much smaller those three lines are drawn so that they fit between the play button and the bar. Never under
 * 0.8, which a phone could not show readably: there the last line reaches up to 4dp into the bar's free middle.
 */
export function narrowSubtitleScale({ picture, bars, play, fontSize }: { picture: PictureArea, bars: number, play: number, fontSize: number }) {
    if (picture.height <= 0) return 1
    const room = (picture.height / 2 + picture.strip - play / 2 - 1 - bars) / picture.height * 720
    return Math.min(1, Math.max(0.8, Math.floor(room / (NARROW_SUB_LINES * SUB_LINE * fontSize) * 100) / 100))
}

/** Whether the side margin `marginX` leaves a line under 60 % of the picture's width */
export function narrowSubtitle(marginX: number) {
    return 1 - 2 * marginX / 960 < 0.6
}

/** A bar button drawn under 48dp still takes 48dp of touch: its hit slop makes up the rest. */
export function barButtonHitSlop(size: number) {
    return Math.max(4, Math.ceil((48 - size) / 2))
}

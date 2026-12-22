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

/** The box's bars: 8dp of scrim over the bottom row and under the top row instead of 28/24 (the box is ~214dp high). */
export const BOX_BAR_FADE = 8

/** The time bar's row under the bar buttons (player-screen bottomBarHeight's 44) */
export const TIME_BAR_ROW = 44

/** the normal caption size (5 % of the picture) in mpv's 720-line units */
const NORMAL_SUB_FONT = 36
/** two subtitle lines in font sizes (measured on the S22) */
const TWO_SUB_LINES = 2.1

/** mpv's subtitle margin over the bottom of the video, in its 720-line units, outside the box (fullscreen, mini) */
export const SUB_MARGIN_Y = 34

/**
 * The box's subtitle margin (E-F3, 4.5.0: at 34 the line sat on the box's time bar): the box's bottom bar (scrim, row, time
 * bar, room under it, as player-screen's bottomBarHeight) in mpv's 720-line units, at most half the picture. Fixed, not by
 * the bars' visibility, so the subtitle does not jump when they fade.
 * A phone's compact box (P10, 4.6.0: over the whole bar the line sat in the middle, on the play and seek buttons): only
 * over the time bar's row, low in the picture between the time text and the fullscreen button.
 */
export function boxSubtitleMarginY(width: number, height: number) {
    if (height <= 0) return SUB_MARGIN_Y
    const timeBar = TIME_BAR_ROW + bottomPad(width, false, 0)
    const bar = height < BOX_COMPACT_HEIGHT ? timeBar : BOX_BAR_FADE + boxControlSizes(width, height).button + timeBar
    return Math.max(SUB_MARGIN_Y, Math.round(Math.min(0.5, bar / height) * 720))
}

/**
 * Fullscreen with the bars shown (PL1: the line sat on the time bar and its knob): the subtitle goes over the bottom bar
 * (row, time bar, room under it, `bars` dp) in mpv's 720-line units, at most 40 % up; back to SUB_MARGIN_Y once they fade.
 */
export function barsSubtitleMarginY(height: number, bars: number) {
    if (height <= 0 || bars <= 0) return SUB_MARGIN_Y
    return Math.max(SUB_MARGIN_Y, Math.round(Math.min(0.4, (bars + 8) / height) * 720))
}

/**
 * The box with its bars shown (PL4: the line covered "3:24 / 23:52" in the phone's compact box and touched it in the
 * tablet's): over the bar's row with the time and the time bar (`bars` dp), as in fullscreen; never under the resting
 * margin of boxSubtitleMarginY. Back to that once the bars fade.
 * A font over the normal size (`fontSize` in 720-line units, null = the track's own style) goes up only so far that two
 * lines stay under the centre buttons, which stand in the middle between the bars.
 */
export function boxBarsSubtitleMarginY(width: number, height: number, bars: number, fontSize: number | null = null) {
    const resting = boxSubtitleMarginY(width, height)
    const raised = Math.max(resting, barsSubtitleMarginY(height, bars))
    if (fontSize === null || fontSize <= NORMAL_SUB_FONT || height <= 0) return raised
    const sizes = boxControlSizes(width, height)
    const centreBottom = (topPad(width, true, 0) + sizes.button + height - bars) / 2 + sizes.play / 2
    const room = (height - centreBottom) / height * 720 - TWO_SUB_LINES * fontSize
    return Math.max(resting, Math.min(raised, Math.floor(room)))
}

/** The skip button's height */
export const SKIP_HEIGHT = 48

/** Where the top of two subtitle lines over the bars is, in dp from the picture's bottom edge */
function raisedSubtitleTop(height: number, bars: number, fontSize: number | null) {
    return (barsSubtitleMarginY(height, bars) + TWO_SUB_LINES * Math.max(NORMAL_SUB_FONT, fontSize ?? 0)) / 720 * height
}

/**
 * How far fullscreen's centre row goes up from the middle so that two subtitle lines over the bars stay under the play
 * button (a landscape phone with very large captions: they covered it by 22dp). Never into the top bar (`top` dp).
 * `skipUnder`: upright the skip button stands between the lines and the row (skipPlace), which leaves it its place too.
 */
export function centreLift({ height, top, bars, play, fontSize, skipUnder = false }: {
    height: number, top: number, bars: number, play: number, fontSize: number | null, skipUnder?: boolean
}) {
    const over = height / 2 + play / 2 + (skipUnder ? SKIP_HEIGHT + 17 : 8) - (height - raisedSubtitleTop(height, bars, fontSize))
    const room = height / 2 - play / 2 - top - 4
    return Math.round(Math.max(0, Math.min(over, room)))
}

const MIN_CENTRE_GAP = 12

/** The centre row: back, play, forward; with the episode buttons one more at each end */
export function centreRowWidth(sizes: ControlSizes, episodes: boolean, gap: number) {
    return sizes.play + sizes.seek * 2 + gap * 2 + (episodes ? (sizes.episode + gap) * 2 : 0)
}

/** The gap in the centre row: the size's own, less where the row would not fit `width` or, centred, reach `side` dp at the right. */
export function centreGap(sizes: ControlSizes, episodes: boolean, width: number, side = 0) {
    const room = width - Math.max(sizes.padX, side && side + 8) * 2
    const fits = Math.floor((room - centreRowWidth(sizes, episodes, 0)) / (episodes ? 4 : 2))
    return Math.max(MIN_CENTRE_GAP, Math.min(sizes.centerGap, fits))
}

/** About the width of a semibold text, to choose a layout before it is drawn */
export function textRoom(text: string, fontSize: number, fontScale = 1) {
    return Math.ceil(text.length * fontSize * 0.55 * fontScale)
}

/** The labelled buttons beside the time (languages, quality, speed) */
export const PILL_HEIGHT = 36
export const PILL_FONT = 13
export const PILL_ICON = 16
export const PILL_PAD = 11
export const PILL_GAP = 8

/**
 * What the labelled buttons show in `room` dp: where they do not fit, the names go first (the speed keeps its value),
 * then the quality (`quality` null = nothing to choose).
 */
export function pillLayout({ room, texts, fontScale = 1 }: { room: number, texts: { languages: string, quality: string | null, speed: string }, fontScale?: number }) {
    const pill = (text: string | null) => PILL_PAD * 2 + 2 + PILL_ICON + (text ? 6 + textRoom(text, PILL_FONT, fontScale) : 0)
    const row = (labels: boolean, quality: boolean) => pill(labels ? texts.languages : null) + PILL_GAP + pill(texts.speed)
        + (quality ? pill(labels ? texts.quality : null) + PILL_GAP : 0)
    const quality = texts.quality !== null
    if (row(true, quality) <= room) return { labels: true, quality }
    return { labels: false, quality: quality && row(false, true) <= room }
}

/**
 * The skip button in fullscreen, `right` dp from the edge: over two raised subtitle lines, so it never covers them and does
 * not move when the bars come and go. A landscape phone has it beside the centre row (`row` wide, down to `centreBottom`):
 * where the whole name (`long` dp) would touch the row, the short one stands; without room for either it goes to the bars.
 */
export function skipPlace({ width, height, right, bars, fontSize, row, centreBottom, long, short }: {
    width: number, height: number, right: number, bars: number, fontSize: number | null, row: number, centreBottom: number, long: number, short: number
}) {
    const bottom = Math.ceil(raisedSubtitleTop(height, bars, fontSize)) + 8
    const beside = (pill: number) => (width + row) / 2 + 4 <= width - right - pill
    if (bottom + SKIP_HEIGHT <= height - centreBottom || beside(long)) return { bottom, short: false }
    return beside(short) ? { bottom, short: true } : { bottom: bars + 12, short: true }
}

/** The card's subtitle while the skip button stands there without the bars: over the button (`top` dp up), so it never covers a line. */
export function skipSubtitleMarginY(width: number, height: number, top: number) {
    if (height <= 0) return SUB_MARGIN_Y
    return Math.max(boxSubtitleMarginY(width, height), Math.ceil((top + 2) / height * 720))
}

/** A bar button drawn under 48dp still takes 48dp of touch: its hit slop makes up the rest. */
export function barButtonHitSlop(size: number) {
    return Math.max(4, Math.ceil((48 - size) / 2))
}

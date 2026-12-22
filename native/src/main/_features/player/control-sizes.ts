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
        return { button: 48, icon: 24, play: 88, playIcon: 38, seek: 68, centerGap: 64, padX: 24, padTop: 14, padBottom: 8, timeText: 15, titleText: 15, track: 5, thumb: 16 }
    }
    const wide = width >= 560
    return {
        button: 44,
        icon: wide ? 22 : 20,
        play: wide ? 76 : 60,
        playIcon: wide ? 34 : 27,
        seek: wide ? 60 : 48,
        centerGap: wide ? 40 : 20,
        padX: wide ? 14 : 6,
        padTop: wide ? 10 : 4,
        padBottom: wide ? 6 : 2,
        timeText: wide ? 14 : 12,
        // the title shows from 560dp only (`.vc-title`), at `--vc-text` + 1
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
    return { ...sizes, play: 48, playIcon: 22, seek: 40, centerGap: 16 }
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

/** The smallest bar button: 36dp plus the 4dp hit slop on each side is still a 44dp target. */
export const MIN_BAR_BUTTON = 36

/**
 * A full top row (close, previous, next, settings, quality, subtitles, audio, cast, PiP, volume: up to 11 on an online
 * stream) does not fit 44dp buttons on an upright phone (412dp); the old CSS let flex items shrink, so here the buttons get
 * narrower, never under 36dp. `room` is the row's width inside its padding.
 */
export function fitBarButton(size: number, count: number, room: number) {
    if (count <= 0) return size
    return Math.min(size, Math.max(MIN_BAR_BUTTON, Math.floor(room / count)))
}

/** A bar button drawn under 48dp (44dp, or narrowed by fitBarButton) still takes 48dp of touch: its hit slop makes up the rest. */
export function barButtonHitSlop(size: number) {
    return Math.max(4, Math.ceil((48 - size) / 2))
}

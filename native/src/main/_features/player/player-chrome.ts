/*
 * The player's frame (r21/r22, Nick 11.11.): where the one player shows, how it is left, how fullscreen turns, where the
 * box and the mini player sit. Pure rules, tested in player-chrome.test.ts; player-screen.tsx, player-box.tsx and
 * player-system.ts apply them.
 */

/**
 * r22 (Nick 11.11.): one player in three places, whatever plays (online, library file, torrent, debrid, saved episode).
 * - "full": over the whole window (a phone turns to landscape; a tablet keeps its own orientation, Android 16 ignores
 *   an app's lock there).
 * - "box": in the 16:9 box at the top of the episodes of its own anime page (2.0.x inline player of the online stream page).
 * - "mini": anywhere else, the bar above the navigation (phone) or the card (tablet).
 * `small` is the user's choice (the bottom-right button, Back); `boxShown` whether the page with the box is on screen.
 */
export type PlayerView = "full" | "box" | "mini"

export function playerView(small: boolean, boxShown: boolean): PlayerView {
    if (!small) return "full"
    return boxShown ? "box" : "mini"
}

/** Which box holds a playback: the online stream page's own stream, or any other stream of an anime on its page. */
export function boxOwner(online: boolean, mediaId: number | undefined): string | null {
    if (online) return "online"
    return mediaId ? `media:${mediaId}` : null
}

/** What the orientation lock becomes for a fullscreen target: a phone leaves upright and is held there until it is upright in the hand (MainActivity.holdUprightAfterFullscreen), a tablet stays upright while the player is open. */
export type OrientationTarget = "landscape" | "portrait-hold" | "portrait"

export function orientationTarget(fullscreen: boolean, isTablet: boolean): OrientationTarget {
    if (fullscreen) return "landscape"
    return isTablet ? "portrait" : "portrait-hold"
}

/**
 * The turn that goes with a view: a phone turns to landscape for "full" and upright for the box or the mini player.
 * A tablet is never turned (Android 16 ignores the lock on screens from 600dp, r21; the player fills the window as it is).
 */
export function viewTurn(view: PlayerView, isTablet: boolean): "landscape" | "upright" | "none" {
    if (isTablet) return "none"
    return view === "full" ? "landscape" : "upright"
}

/**
 * PL2 A3: a phone turned to landscape (auto-rotate on) while the page's box plays goes fullscreen; turned upright again it
 * goes back to the box. Only a fullscreen that came from such a turn goes back; a tablet and the mini player stay.
 * Called when the window's orientation changes; `rotated` says whether the current fullscreen came from a turn.
 */
export function rotationStep(view: PlayerView, isTablet: boolean, landscape: boolean, rotated: boolean): { small: boolean, rotated: boolean } | null {
    if (isTablet) return null
    if (landscape && view === "box") return { small: false, rotated: true }
    if (!landscape && view === "full" && rotated) return { small: true, rotated: false }
    return null
}

/** Whether this very turn takes the player from its box to fullscreen: known in the first render of the turned window, so
 * the page never shows sideways with the box on it. */
export function turnsIntoFull(view: PlayerView, isTablet: boolean, landscape: boolean, wasLandscape: boolean) {
    return landscape && !wasLandscape && !!rotationStep(view, isTablet, landscape, false)
}

/**
 * A phone changes between its places under a black cover, the video in its middle, so only whole states show. Going
 * fullscreen the cover comes first, then the turn, then the bars; going back the turn comes first and the cover stays
 * until the page beneath stands. A tablet does not turn and changes at once, as does a window that is upright already.
 */
export function leavesUnderCover(view: PlayerView, isTablet: boolean, landscape: boolean) {
    return !isTablet && view === "full" && landscape
}

/** Frames the cover gets on screen before the window turns: Android turns a picture of what is drawn then */
export const COVER_FRAMES = 3
/** The window has its shape: this long without another change of its size, insets or the measured box */
const COVER_SETTLE_MS = 150
/** A window that does not turn (split screen) */
const COVER_MAX_MS = 1200

/** How long the cover waits for the window as it is now: fullscreen wants it sideways, the way back upright, where a page
 *  that kept its size (turnKeptFromPages) and its measured box has nothing left to settle. */
export function coverWaitMs(leaving: boolean, landscape: boolean, boxKnown = false) {
    if (leaving && !landscape && boxKnown) return 0
    return leaving !== landscape ? COVER_SETTLE_MS : COVER_MAX_MS
}

/** Whether a phone's fullscreen video sits in a 16:9 frame that fits either way of the window by layout alone: the turned
 * window's first frame, drawn before React hears of the turn, then has the video right, and mpv's last picture is not
 * stretched to another shape. A video wider than that, or one filling the screen, gets the whole window once it stands.
 * A tablet changes at once, its card is 16:9 too: a video of that shape keeps it in either window. */
export function pictureKeepsShape(s: { full: boolean, isTablet: boolean, settled: boolean, landscape: boolean, fit: "contain" | "cover" | "fill", aspect: number }) {
    if (s.isTablet) return s.full && s.fit === "contain" && s.aspect >= 1.75 && s.aspect <= 1.8
    return s.full && (!s.settled || (s.landscape && s.fit === "contain" && s.aspect <= 1.8))
}

/** Where the mini player was before it became the mini player: a tap on it goes back there. */
export type MiniOrigin = "box" | "full"

/** What moves the player between its places: Android Back, the bottom-right size button, a tap on the mini player. */
export type PlaceEvent =
    | { kind: "back", overlayOpen: boolean }
    | { kind: "size-button" }
    | { kind: "mini-tap", hasBoxPage: boolean }

/**
 * `handled`: the player took the event (Back is not passed on); `small`: the new value of player_miniAtom;
 * `openBoxPage`: the anime page with the player's box is opened (the box then holds the player).
 */
export type PlaceStep = { handled: boolean, small: boolean, openBoxPage: boolean }

/**
 * r22 + 4.3.1 device test: Back in the full player makes it small (the box on its page, else the mini player) and it plays
 * on, like the bottom-right button; an open menu or sheet answers Back itself (it is passed on); in the box or the mini
 * player Back belongs to the page (leaving the anime page turns the box into the mini player). A tap on the mini player
 * goes back to where it was before: the box on its anime page (the page is opened again) or fullscreen. The player is
 * closed only by the mini player's × (or its error's Close).
 */
export function placeStep(view: PlayerView, origin: MiniOrigin, event: PlaceEvent): PlaceStep {
    const pass: PlaceStep = { handled: false, small: view !== "full", openBoxPage: false }
    switch (event.kind) {
        case "back":
            if (event.overlayOpen || view !== "full") return pass
            return { handled: true, small: true, openBoxPage: false }
        case "size-button":
            return { handled: true, small: view === "full", openBoxPage: false }
        case "mini-tap":
            if (view !== "mini") return pass
            if (origin === "box" && event.hasBoxPage) return { handled: true, small: true, openBoxPage: true }
            return { handled: true, small: false, openBoxPage: false }
    }
}

/** The mini player's origin after a change of place: the place it came from when it appears, else unchanged. */
export function miniOriginAfter(previous: PlayerView, next: PlayerView, origin: MiniOrigin): MiniOrigin {
    if (next === "mini" && previous !== "mini") return previous
    return origin
}

/** The box's place: the page's scroll area in window coordinates, the box in the scroll content. */
export type BoxGeometry = {
    viewport: { x: number, y: number, width: number, height: number }
    content: { x: number, y: number, width: number, height: number }
    /** the status bar's height: the box is never drawn under it (it scrolls away like the page under a clip) */
    topInset: number
}

/**
 * Where the box is for a scroll offset: `clip` is the visible part of the page's scroll area (the box never paints over the
 * status bar, the rail or past the page), `box` the player's frame inside the clip. Runs on the UI thread per frame.
 */
export function boxFrame(g: BoxGeometry, scrollY: number) {
    "worklet"
    const clipTop = Math.max(g.viewport.y, g.topInset)
    const clipBottom = g.viewport.y + g.viewport.height
    return {
        clip: { left: g.viewport.x, top: clipTop, width: g.viewport.width, height: Math.max(0, clipBottom - clipTop) },
        box: { left: g.content.x, top: g.viewport.y + g.content.y - scrollY - clipTop, width: g.content.width, height: g.content.height },
    }
}

type Rect = { x: number, y: number, width: number, height: number }

/** Whether a measured rect is the one already known (nothing to redraw). */
export function sameRect(a: Rect | null | undefined, b: Rect) {
    return !!a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

/**
 * The page's real scroll offset from where its scroll area and its content wrapper are in the window (measured in one go).
 * The offset from the scroll events alone goes stale when the page's ScrollView is mounted again at the top (the page's
 * loading state) or moved without an event: the box then lay over the page's head (4.3.2). Null when not measurable.
 */
export function measuredScroll(viewportPageY: number, contentY: number, contentPageY: number) {
    const y = viewportPageY + contentY - contentPageY
    return Number.isFinite(y) ? Math.max(0, y) : null
}

/** Whether the offset known from the scroll events is off the measured one (more than a rounding). */
export function scrollIsStale(known: number, measured: number | null) {
    return measured !== null && Math.abs(known - measured) > 1
}

/** The layout a measure reads learns of a scroll a moment after the screen: sooner than this the measured offset may be the old one */
export const SCROLL_SETTLED_MS = 300

/**
 * What to do with an offset that was measured: `take` it when it is off the known one and no scroll just happened, and
 * `again` whenever they differ. A measure from before the jump to the box, taken as the page's place, left the player
 * beside its box: sound, but a black card until the page was scrolled by hand (S22).
 */
export function scrollCheck(known: number, measured: number | null, sinceScrollMs: number) {
    const again = scrollIsStale(known, measured)
    return { take: again && sinceScrollMs >= SCROLL_SETTLED_MS, again }
}

/** After the player came to its box: its place is checked again, the page under it settles late (a turn, a jump, a list that fills) */
export const BOX_RECHECK_MS = [400, 1200, 2500] as const

/** After the window changed (a turn), when the box's scroll area is measured again: the turn and the bars settle late. */
export const VIEWPORT_REMEASURE_MS = [0, 450, 1000] as const

/** The box measures its place only while it can show the player: in fullscreen the page behind turns along and the box
 * keeps its upright place for the way back (measured again when fullscreen ends). */
export function boxSlotMeasures(live: boolean, playerFullscreen: boolean) {
    return live && !playerFullscreen
}

/** The pages under the fullscreen player are held at their last size from fullscreen until a phone is upright again:
 * they never lay out in landscape, no image of theirs loads anew for the turn (E-F5). A tablet lets go at once. */
export function pagesHiddenUnderPlayer(hidden: boolean, fullscreen: boolean, width: number, height: number) {
    return fullscreen || (hidden && width > height && Math.min(width, height) < 600)
}

/** Whether a window is a phone's turned one that the pages under the player do not hear of (page-window.ts): they keep their
 * upright size there. */
export function turnKeptFromPages(held: boolean, window: { width: number, height: number }) {
    return pagesHiddenUnderPlayer(held, false, window.width, window.height)
}

/** The width the page is laid out for: under a phone's fullscreen it stays upright (pagesHiddenUnderPlayer), so its box
 * place counts on through the turn back. */
export function boxPageWidth(width: number, height: number) {
    return pagesHiddenUnderPlayer(true, false, width, height) ? height : width
}

/** Whether a measured scroll area belongs to the page as laid out now: right after a turn it can still be the old, wider one. */
export function viewportFits(viewport: { x: number, width: number }, pageWidth: number) {
    return viewport.x + viewport.width <= pageWidth + 1
}

/** Whether any of the box is visible at this scroll offset (fully scrolled away: the bars need not be drawn). */
export function boxVisible(g: BoxGeometry, scrollY: number) {
    const { clip, box } = boxFrame(g, scrollY)
    return box.top + box.height > 0 && box.top < clip.height
}

/** Whether the whole box can be seen at this scroll offset */
export function boxInView(g: BoxGeometry, scrollY: number) {
    const { clip, box } = boxFrame(g, scrollY)
    return box.top >= -1 && box.top + box.height <= clip.height + 1
}

/** Where the page scrolls to show the whole box, its top at the scroll area's or under `top` (the status bar); null while all of it can be seen. */
export function boxShownScroll(g: BoxGeometry, scrollY: number, top: number) {
    if (boxInView(g, scrollY)) return null
    const { clip, box } = boxFrame(g, scrollY)
    return Math.max(0, scrollY + box.top - (Math.max(clip.top, top) - clip.top))
}

/**
 * A vertical drag on the box scrolls the page (the box floats above it, so the page cannot see the finger): the drag
 * counts once it went 10dp more up/down than sideways. Then `scrollTarget` is where the page goes.
 */
export function isScrollDrag(dx: number, dy: number) {
    return Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)
}

export function scrollTarget(startScroll: number, dragged: number, maxScroll: number) {
    return Math.max(0, Math.min(maxScroll, startScroll - dragged))
}

/** The mini player's button acts on what it shows (play or pause), never a blind toggle against a state it did not show. */
export function miniPlayCommand(playing: boolean): "play" | "pause" {
    return playing ? "pause" : "play"
}

export const MINI_BAR = { height: 64, pad: 6, margin: 8, maxWidth: 480 } as const
export const MINI_CARD = { width: 320, pad: 6, edge: 20, rowHeight: 52 } as const

export type MiniFrame =
    | { kind: "bar", right: number, bottom: number, width: number, height: number, video: { width: number, height: number } }
    | { kind: "card", right: number, bottom: number, width: number, height: number, video: { width: number, height: number } }

/**
 * Phone: a bar docked above the navigation bar (video, titles, play/pause, close), as wide as the screen up to 480dp at
 * the right edge. Tablet with the rail: 2.0.33's floating card at 20dp from the right and bottom edges
 * (media-core-drawer.tsx), now 320dp with a row of titles and buttons under the video.
 */
export function miniFrame(s: { width: number, rail: boolean, navBar: number, insets: { bottom: number, left: number, right: number } }): MiniFrame {
    if (s.rail) {
        const videoWidth = MINI_CARD.width - MINI_CARD.pad * 2
        const videoHeight = Math.round(videoWidth * 9 / 16)
        return {
            kind: "card", right: s.insets.right + MINI_CARD.edge, bottom: s.insets.bottom + MINI_CARD.edge, width: MINI_CARD.width,
            height: MINI_CARD.pad + videoHeight + MINI_CARD.rowHeight, video: { width: videoWidth, height: videoHeight },
        }
    }
    const room = s.width - s.insets.left - s.insets.right - MINI_BAR.margin * 2
    const videoHeight = MINI_BAR.height - MINI_BAR.pad * 2
    return {
        kind: "bar", right: s.insets.right + MINI_BAR.margin, bottom: s.insets.bottom + s.navBar + MINI_BAR.margin,
        width: Math.max(0, Math.min(MINI_BAR.maxWidth, room)), height: MINI_BAR.height,
        video: { width: Math.round(videoHeight * 16 / 9), height: videoHeight },
    }
}

/**
 * The bar's width as the layout itself keeps it: a phone turned upright lays the bar out once before React hears of the
 * turn, and 480dp stuck out of the screen's left edge there. The share is the upright window's, the limit the landscape one's.
 */
export function miniBarSpan(frame: MiniFrame, window: { width: number, height: number }): { width: number | `${number}%`, maxWidth?: number } {
    if (frame.kind !== "bar" || window.width <= window.height || frame.width < MINI_BAR.maxWidth) return { width: frame.width }
    return { width: `${(window.height - MINI_BAR.margin * 2) / window.height * 100}%`, maxWidth: frame.width }
}

/** Whether the player shows as the mini player: open (`now` set), small and without its box on the current page. */
export function miniPlayerShown(small: boolean, now: { owner: string | null } | null, boxSlotOwner: string | null | undefined): boolean {
    return !!now && playerView(small, !!now.owner && boxSlotOwner === now.owner) === "mini"
}

/**
 * The running playlist's round button (global-playlist-manager): 16dp over the phone's navigation bar (tablet: over the
 * bottom edge), and 16dp above the mini player while that shows, so the mini player's × stays free.
 */
export function playlistButtonBottom(s: { rail: boolean, navBar: number, insetBottom: number, mini: MiniFrame | null }): number {
    const base = (s.rail ? 0 : s.navBar) + s.insetBottom + 16
    return s.mini ? Math.max(base, s.mini.bottom + s.mini.height + 16) : base
}

/**
 * The room under a page's content: its own (bar, system inset and 32dp) or, while the mini player shows, 32dp above the
 * mini player, so the end of the page can be scrolled out from under it.
 */
export function pageBottomPad(base: number, mini: MiniFrame | null): number {
    return mini ? Math.max(base, mini.bottom + mini.height + 32) : base
}

/**
 * What a loaded file does first. mpv keeps its pause flag across files, so an episode picked while the last one was paused
 * loaded paused (r21 test); with "Auto play" a new episode starts (old `<video autoplay>`) unless a pause came in while it
 * loaded (`playOnLoad` false); without it the file waits paused (2.0.x "Auto play" off).
 */
let playAsked: boolean | string = false

/**
 * A start the user asked to play at once (Continue, fullscreen, previous/next, auto next): it plays when the file loads,
 * also with "Auto play" off. Taken (and cleared) by the next load. `episode` (playEpisodeKey): only that one's load, when
 * something else may open first.
 */
export function askPlayOnLoad(episode?: string): void {
    playAsked = episode ?? true
}

export function takePlayOnLoad(episode?: string): boolean {
    const asked = playAsked
    playAsked = false
    return asked === true || (asked !== false && asked === episode)
}

/** The start was given up (nothing started, the player closed): the next episode opened is not the one asked for */
export function dropPlayOnLoad(): void {
    playAsked = false
}

export function playEpisodeKey(mediaId: number | undefined, progressNumber: number | undefined): string {
    return `${mediaId ?? ""}:${progressNumber ?? ""}`
}

export function loadStart(autoPlay: boolean, playOnLoad: boolean, startPaused = false): "pause" | "play" | "keep" {
    // a stream switched while paused (audio, provider, server, quality) stays paused at the same place
    if (!autoPlay || startPaused) return "pause"
    return playOnLoad ? "play" : "keep"
}

/**
 * A file loaded: what it does first. null = not this episode's: while the next address is still looked up (`source`
 * undefined) mpv goes on opening the last one; its late load took the play asked for, and the episode then stood paused
 * at 0:00 without a picture.
 */
export function startOfLoad({ source, episode, autoPlay, fullscreen, playOnLoad, startPaused, startPlaying = false }: {
    source: string | undefined
    episode: string
    autoPlay: boolean
    fullscreen: boolean
    playOnLoad: boolean
    startPaused: boolean
    /** the stream was switched while it played: it plays on */
    startPlaying?: boolean
}): ReturnType<typeof loadStart> | null {
    if (!source) return null
    const asked = takePlayOnLoad(episode)
    return loadStart(autoPlay || asked || fullscreen || startPlaying, playOnLoad, startPaused)
}

/** Where the long press's 2x text shows: top centre, inside the picture */
export const HUD_PLACE = { top: "12%", alignSelf: "center" } as const

/** 0…1 along the mini player's progress line. */
export function progressFraction(position: number, duration: number) {
    if (!(duration > 0) || !Number.isFinite(position)) return 0
    return Math.max(0, Math.min(1, position / duration))
}

/** How long the skip button shows by itself when an opening or ending begins; after that it comes and goes with the bars */
export const SKIP_ALONE_MS = 8000

/** What is left of that time for the part starting at `start`; `seen` = the part last shown and how long it played with the button. */
export function skipAloneLeft(seen: { start: number, spent: number } | null, start: number): number {
    return Math.max(0, SKIP_ALONE_MS - (seen?.start === start ? seen.spent : 0))
}

/** Waiting for the stream gets its spinner after this long: a short seek shows none */
export const SPINNER_DELAY_MS = 300

/**
 * The episode's picture over the black video while it loads. `started` = the video reported a time since its file opened:
 * with that the picture goes even if the video itself stays black. Picture in picture shows only the video. The mini
 * player keeps it after a failed start (its error stands beside the picture, not on it).
 */
export function loadingPicture({ started, failed, pip, mini }: { started: boolean, failed: boolean, pip: boolean, mini?: boolean }): boolean {
    return !started && (!failed || !!mini) && !pip
}

/**
 * What "Try again" does: the stream's page asks its source again (`page`), a server stream that never started starts anew
 * (`restart`), the same address loads again (`address`), or the anime page opens and starts the episode (`reopen`: the
 * stream's own page is gone and it had no address yet).
 */
export function retryWay(s: { online: boolean, pageGone: boolean, hasUrl: boolean, failedStart: boolean, episodeKnown: boolean }): "page" | "restart" | "address" | "reopen" | null {
    if (s.online && !s.pageGone) return "page"
    if (s.hasUrl) return "address"
    if (s.online) return s.episodeKnown ? "reopen" : null
    return s.failedStart ? "restart" : null
}

/** How often the player asks mpv for its time until the first picture is there, and how long a paused file may stay at 0 */
export const FIRST_PICTURE_MS = 60
export const FIRST_PICTURE_PAUSED_MS = 600

/**
 * Whether mpv shows the opened file. After opening it still shows the last file's last picture, and its time stands: at 0,
 * at that file's time or at the place the new one opens at. Only once pictures come does it run on from look to look
 * (`last`: the look before); a jump is not running. `pausedMs`: how long it has been paused, a paused time never runs.
 */
export function firstPictureShown({ position, last, pausedMs }: { position: number, last: number | null, pausedMs: number }): boolean {
    if (pausedMs >= FIRST_PICTURE_PAUSED_MS) return true
    return last !== null && position > last && position - last < 2
}

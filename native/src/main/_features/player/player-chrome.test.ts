import { describe, expect, it } from "vitest"
import {
    boxPageWidth, boxSlotMeasures, HUD_PLACE, sameRect, VIEWPORT_REMEASURE_MS,
    askPlayOnLoad, dropPlayOnLoad, boxFrame, measuredScroll, scrollCheck, scrollIsStale, type BoxGeometry, boxInView, boxOwner, boxShownScroll, boxVisible, isScrollDrag, loadStart, MINI_BAR, MINI_CARD, miniFrame, type MiniOrigin, miniOriginAfter, miniPlayCommand, miniPlayerShown, takePlayOnLoad,
    loadingPicture, retryWay, pageBottomPad, placeStep, playlistButtonBottom, rotationStep, orientationTarget, type PlayerView, playerView, progressFraction, scrollTarget, SKIP_ALONE_MS, skipAloneLeft, viewportFits, viewTurn, coverWaitMs, leavesUnderCover, pictureKeepsShape, turnsIntoFull, firstPictureShown, FIRST_PICTURE_PAUSED_MS, miniBarSpan, turnKeptFromPages,
    startOfLoad,
} from "./player-chrome"
import { BOX_COMPACT_HEIGHT, boxControlSizes, controlSizes } from "./control-sizes"

describe("player places (r22): full, box, mini", () => {
    it("small plays in the box while its page shows it, else in the mini player; not small is fullscreen", () => {
        expect(playerView(false, false)).toBe("full")
        expect(playerView(false, true)).toBe("full")
        expect(playerView(true, true)).toBe("box")
        expect(playerView(true, false)).toBe("mini")
    })

    it("the online page's box holds its own stream, the anime page's box every other stream of that anime", () => {
        expect(boxOwner(true, 123)).toBe("online")
        expect(boxOwner(false, 123)).toBe("media:123")
        expect(boxOwner(false, undefined)).toBeNull()
        expect(boxOwner(false, 0)).toBeNull()
    })

    it("Back in fullscreen makes the player small, it never closes it; box and mini leave Back to the page", () => {
        const back = { kind: "back", overlayOpen: false } as const
        expect(placeStep("full", "full", back)).toEqual({ handled: true, small: true, openBoxPage: false })
        expect(placeStep("box", "full", back).handled).toBe(false)
        expect(placeStep("mini", "box", back).handled).toBe(false)
        // an open menu or sheet answers Back first: the player passes it on (it steps the menu up or closes it)
        expect(placeStep("full", "full", { kind: "back", overlayOpen: true })).toEqual({ handled: false, small: false, openBoxPage: false })
    })

    it("the size button switches fullscreen and small both ways", () => {
        expect(placeStep("full", "full", { kind: "size-button" })).toEqual({ handled: true, small: true, openBoxPage: false })
        expect(placeStep("box", "full", { kind: "size-button" })).toEqual({ handled: true, small: false, openBoxPage: false })
        expect(placeStep("mini", "box", { kind: "size-button" })).toEqual({ handled: true, small: false, openBoxPage: false })
    })

    it("a tap on the mini player goes back to where it was: the box on its anime page, else fullscreen", () => {
        expect(placeStep("mini", "box", { kind: "mini-tap", hasBoxPage: true })).toEqual({ handled: true, small: true, openBoxPage: true })
        // no anime page for the box (no AniList id): fullscreen
        expect(placeStep("mini", "box", { kind: "mini-tap", hasBoxPage: false })).toEqual({ handled: true, small: false, openBoxPage: false })
        expect(placeStep("mini", "full", { kind: "mini-tap", hasBoxPage: true })).toEqual({ handled: true, small: false, openBoxPage: false })
        expect(placeStep("box", "box", { kind: "mini-tap", hasBoxPage: true }).handled).toBe(false)
    })

    it("the mini player remembers the place it came from", () => {
        expect(miniOriginAfter("box", "mini", "full")).toBe("box")
        expect(miniOriginAfter("full", "mini", "box")).toBe("full")
        expect(miniOriginAfter("mini", "mini", "box")).toBe("box")
        expect(miniOriginAfter("box", "full", "full")).toBe("full")
    })

    it("device path 4.3.1: menu, fullscreen, box, mini and back to the box without a Back that does nothing", () => {
        let view: PlayerView = "full"
        let origin: MiniOrigin = "full"
        let small = false
        const go = (next: PlayerView) => {
            origin = miniOriginAfter(view, next, origin)
            view = next
        }
        // 1. Back with the menu open: the player passes it to the menu, which closes
        expect(placeStep(view, origin, { kind: "back", overlayOpen: true }).handled).toBe(false)
        // 2. Back in fullscreen: small, on the anime page that is the box
        const second = placeStep(view, origin, { kind: "back", overlayOpen: false })
        expect(second.handled).toBe(true)
        small = second.small
        go(playerView(small, true))
        expect(view).toBe("box")
        // 3. Back in the box is the page's: it goes Home, where the box becomes the mini player
        expect(placeStep(view, origin, { kind: "back", overlayOpen: false }).handled).toBe(false)
        go(playerView(small, false))
        expect(view).toBe("mini")
        // a tap on the mini player opens the anime page again, the player stays small: the box
        const tap = placeStep(view, origin, { kind: "mini-tap", hasBoxPage: true })
        expect(tap).toEqual({ handled: true, small: true, openBoxPage: true })
        go(playerView(tap.small, true))
        expect(view).toBe("box")
        // fullscreen from the box, then "Exit fullscreen": the box again
        small = placeStep(view, origin, { kind: "size-button" }).small
        go(playerView(small, true))
        expect(view).toBe("full")
        small = placeStep(view, origin, { kind: "size-button" }).small
        go(playerView(small, true))
        expect(view).toBe("box")
    })

    it("a phone turns landscape for fullscreen and upright for box/mini, a tablet is never turned", () => {
        expect(viewTurn("full", false)).toBe("landscape")
        expect(viewTurn("box", false)).toBe("upright")
        expect(viewTurn("mini", false)).toBe("upright")
        expect(viewTurn("full", true)).toBe("none")
        expect(viewTurn("box", true)).toBe("none")
        expect(orientationTarget(true, false)).toBe("landscape")
        expect(orientationTarget(false, false)).toBe("portrait-hold")
        expect(orientationTarget(false, true)).toBe("portrait")
    })
})

describe("the box follows the page (r22)", () => {
    // S22 upright: the scroll area is the whole window, status bar 40dp, the box 380×214 at 16dp in, 900dp down the content
    const phone: BoxGeometry = { viewport: { x: 0, y: 0, width: 412, height: 915 }, content: { x: 16, y: 900, width: 380, height: 214 }, topInset: 40 }

    it("is clipped to the page under the status bar and moves up by the scroll offset", () => {
        const at0 = boxFrame(phone, 0)
        expect(at0.clip).toEqual({ left: 0, top: 40, width: 412, height: 875 })
        expect(at0.box).toEqual({ left: 16, top: 860, width: 380, height: 214 })
        const at500 = boxFrame(phone, 500)
        expect(at500.box.top).toBe(360)
        // scrolled 1 dp further, 1 dp higher: the box sticks to the page
        expect(boxFrame(phone, 501).box.top).toBe(359)
    })

    it("knows when all of it is on screen", () => {
        expect(boxInView(phone, 500)).toBe(true)
        // its top edge at the clip's top, then above it
        expect(boxInView(phone, 860)).toBe(true)
        expect(boxInView(phone, 870)).toBe(false)
        expect(boxInView(phone, 0)).toBe(false)
    })

    it("knows when it is scrolled out of the page", () => {
        expect(boxVisible(phone, 0)).toBe(true)
        // its bottom edge just above the clip's top
        expect(boxVisible(phone, 900 + 214 - 40)).toBe(false)
        expect(boxVisible(phone, 900 + 214 - 41)).toBe(true)
    })

    it("tablet with the rail: the scroll area starts beside the rail and below nothing", () => {
        const tablet: BoxGeometry = { viewport: { x: 96, y: 0, width: 1184, height: 800 }, content: { x: 24, y: 420, width: 1136, height: 639 }, topInset: 24 }
        const f = boxFrame(tablet, 100)
        expect(f.clip).toEqual({ left: 96, top: 24, width: 1184, height: 776 })
        expect(f.box).toEqual({ left: 24, top: 0 + 420 - 100 - 24, width: 1136, height: 639 })
    })

    it("a vertical drag on the box scrolls the page, a sideways one does not", () => {
        expect(isScrollDrag(0, 11)).toBe(true)
        expect(isScrollDrag(0, -11)).toBe(true)
        expect(isScrollDrag(0, 10)).toBe(false)
        expect(isScrollDrag(30, 20)).toBe(false)
        expect(scrollTarget(500, 120, 2000)).toBe(380)
        expect(scrollTarget(50, 120, 2000)).toBe(0)
        expect(scrollTarget(1950, -120, 2000)).toBe(2000)
    })

    it("a phone's box (214dp high) gets a smaller centre that fits between its bars, a tablet's keeps the width's sizes", () => {
        const phoneBox = boxControlSizes(380, 214)
        expect(phoneBox.button).toBe(controlSizes(380).button)
        expect(phoneBox.play).toBe(48)
        expect(phoneBox.seek).toBe(40)
        // top bar 4 + 44, bottom bar 8 + 44 + 44 + 2: 72dp room, the 48dp play button fits
        expect(214 - (4 + 44) - (44 + 44 + 2)).toBeGreaterThanOrEqual(phoneBox.play)
        expect(boxControlSizes(1136, 639)).toEqual(controlSizes(1136))
        expect(boxControlSizes(700, BOX_COMPACT_HEIGHT)).toEqual(controlSizes(700))
    })
})

describe("player frame (r21)", () => {
    it("the mini player's button does what it shows", () => {
        expect(miniPlayCommand(true)).toBe("pause")
        expect(miniPlayCommand(false)).toBe("play")
    })

    it("the playlist button rises above the mini player so its × stays free", () => {
        const insets = { bottom: 24, left: 0, right: 0 }
        const bar = miniFrame({ width: 412, rail: false, navBar: 56, insets })
        expect(playlistButtonBottom({ rail: false, navBar: 56, insetBottom: 24, mini: null })).toBe(56 + 24 + 16)
        const lifted = playlistButtonBottom({ rail: false, navBar: 56, insetBottom: 24, mini: bar })
        expect(lifted).toBe(bar.bottom + bar.height + 16)
        // no overlap with the bar (the button is 56dp tall and sits at the right like the ×)
        expect(lifted).toBeGreaterThanOrEqual(bar.bottom + bar.height)
        const card = miniFrame({ width: 1280, rail: true, navBar: 0, insets: { bottom: 0, left: 0, right: 0 } })
        expect(playlistButtonBottom({ rail: true, navBar: 0, insetBottom: 0, mini: card })).toBe(card.bottom + card.height + 16)
    })

    it("a page's end scrolls out from under the mini player", () => {
        const base = 56 + 32 + 24
        expect(pageBottomPad(base, null)).toBe(base)
        const bar = miniFrame({ width: 412, rail: false, navBar: 56, insets: { bottom: 24, left: 0, right: 0 } })
        expect(pageBottomPad(base, bar)).toBe(bar.bottom + bar.height + 32)
        expect(pageBottomPad(base, bar)).toBeGreaterThan(base)
        const card = miniFrame({ width: 1280, rail: true, navBar: 0, insets: { bottom: 0, left: 0, right: 0 } })
        expect(pageBottomPad(32, card)).toBe(card.bottom + card.height + 32)
        // a page with more room of its own keeps it
        expect(pageBottomPad(1000, bar)).toBe(1000)
    })

    it("the mini player shows only while open, small and without its box on the page", () => {
        expect(miniPlayerShown(true, null, null)).toBe(false)
        expect(miniPlayerShown(false, { owner: "media:1" }, null)).toBe(false)
        expect(miniPlayerShown(true, { owner: "media:1" }, "media:1")).toBe(false)
        expect(miniPlayerShown(true, { owner: "media:1" }, "media:2")).toBe(true)
        expect(miniPlayerShown(true, { owner: null }, null)).toBe(true)
    })

    it("phone: a bar docked above the navigation bar", () => {
        const f = miniFrame({ width: 412, rail: false, navBar: 56, insets: { bottom: 24, left: 0, right: 0 } })
        expect(f.kind).toBe("bar")
        expect(f.bottom).toBe(24 + 56 + MINI_BAR.margin)
        expect(f.right).toBe(MINI_BAR.margin)
        expect(f.width).toBe(412 - 2 * MINI_BAR.margin)
        expect(f.height).toBe(MINI_BAR.height)
        // a 16:9 picture inside the bar's padding
        expect(f.video).toEqual({ width: 92, height: MINI_BAR.height - 2 * MINI_BAR.pad })
    })

    it("phone landscape: the bar keeps 480dp at the right, clear of the cutout inset", () => {
        const f = miniFrame({ width: 915, rail: false, navBar: 60, insets: { bottom: 0, left: 48, right: 24 } })
        expect(f.width).toBe(MINI_BAR.maxWidth)
        expect(f.right).toBe(24 + MINI_BAR.margin)
    })

    it("tablet: 2.0.33's card 20dp from the edges, video over a row of titles and buttons", () => {
        const f = miniFrame({ width: 1280, rail: true, navBar: 56, insets: { bottom: 0, left: 0, right: 0 } })
        expect(f.kind).toBe("card")
        expect(f).toMatchObject({ right: MINI_CARD.edge, bottom: MINI_CARD.edge, width: MINI_CARD.width })
        expect(f.video).toEqual({ width: 308, height: 173 })
        expect(f.height).toBe(MINI_CARD.pad + 173 + MINI_CARD.rowHeight)
    })

    it("a loaded episode plays with Auto play, unless paused while it loaded", () => {
        expect(loadStart(true, true)).toBe("play")
        expect(loadStart(true, false)).toBe("keep")
        expect(loadStart(false, true)).toBe("pause")
        expect(loadStart(false, false)).toBe("pause")
        // a play the user asked for is taken by one load only
        expect(takePlayOnLoad()).toBe(false)
        askPlayOnLoad()
        expect(takePlayOnLoad()).toBe(true)
        expect(takePlayOnLoad()).toBe(false)
    })

    it("a late load of the last episode does not take the next one's start (H1b-B5)", () => {
        const load = { episode: "21:5", autoPlay: false, fullscreen: false, playOnLoad: true, startPaused: false }
        askPlayOnLoad()
        // the address of the next episode is not there yet: this is the file before it
        expect(startOfLoad({ ...load, source: undefined })).toBeNull()
        expect(startOfLoad({ ...load, source: "http://h/5.m3u8" })).toBe("play")
        expect(startOfLoad({ ...load, source: "http://h/5.m3u8" })).toBe("pause")
    })

    it("a stream switched while it played plays on with \"Auto play\" off, also a second one tapped while the first loads", () => {
        const load = { source: "http://h/5.m3u8", episode: "21:5", autoPlay: false, fullscreen: false, playOnLoad: true, startPaused: false, startPlaying: true }
        expect(startOfLoad(load)).toBe("play")
        expect(startOfLoad(load)).toBe("play")
        expect(startOfLoad({ ...load, startPaused: true })).toBe("pause")
        expect(startOfLoad({ ...load, startPlaying: false })).toBe("pause")
    })

    it("a switch that started nothing leaves no play behind (N4)", () => {
        askPlayOnLoad()
        dropPlayOnLoad()
        expect(takePlayOnLoad()).toBe(false)
        // the torrent sheet picks the episode's torrent: only that episode plays, another one opened instead does not
        askPlayOnLoad("21:5")
        expect(takePlayOnLoad("99:1")).toBe(false)
        expect(takePlayOnLoad("21:5")).toBe(false)
        askPlayOnLoad("21:5")
        expect(takePlayOnLoad("21:5")).toBe(true)
        askPlayOnLoad()
        expect(takePlayOnLoad("99:1")).toBe(true)
    })

    it("a stream switched while paused loads paused, one switched while playing plays on", () => {
        expect(loadStart(true, true, true)).toBe("pause")
        expect(loadStart(true, false, true)).toBe("pause")
        expect(loadStart(true, true, false)).toBe("play")
    })

    it("progress line stays within 0…1", () => {
        expect(progressFraction(10, 40)).toBe(0.25)
        expect(progressFraction(50, 40)).toBe(1)
        expect(progressFraction(-1, 40)).toBe(0)
        expect(progressFraction(5, 0)).toBe(0)
        expect(progressFraction(Number.NaN, 40)).toBe(0)
    })
})

describe("4.3.1 device test: box after fullscreen, level panel place", () => {
    it("sameRect only skips an unchanged measurement", () => {
        const r = { x: 0, y: 120, width: 400, height: 700 }
        expect(sameRect(r, { ...r })).toBe(true)
        expect(sameRect(r, { ...r, y: 20 })).toBe(false)
        expect(sameRect(null, r)).toBe(false)
    })
    it("measures again after a turn until the bars settled", () => {
        expect(VIEWPORT_REMEASURE_MS[0]).toBe(0)
        expect(Math.max(...VIEWPORT_REMEASURE_MS)).toBeGreaterThanOrEqual(1000)
    })
    it("puts the 2x text top centre", () => {
        expect(HUD_PLACE).toEqual({ top: "12%", alignSelf: "center" })
    })
})

describe("4.3.2 device test: the box after the page's ScrollView was mounted again", () => {
    it("reads the real offset from the scroll area and the content wrapper in the window", () => {
        // scroll area at 0, wrapper 24dp into the content: at the top the wrapper is at 24, scrolled 900 at -876
        expect(measuredScroll(0, 24, 24)).toBe(0)
        expect(measuredScroll(0, 24, -876)).toBe(900)
        // the page still rises in (both moved by the same 40dp): the same offset
        expect(measuredScroll(40, 24, -836)).toBe(900)
        expect(measuredScroll(0, 24, 30)).toBe(0)
        expect(measuredScroll(0, 24, Number.NaN)).toBeNull()
    })
    it("the offset kept from the old ScrollView is stale, a rounding is not", () => {
        expect(scrollIsStale(900, 0)).toBe(true)
        expect(scrollIsStale(900.4, 900)).toBe(false)
        expect(scrollIsStale(900, null)).toBe(false)
        // with the stale offset the box lay 900dp too high, over the page's head
        const g: BoxGeometry = { viewport: { x: 0, y: 0, width: 360, height: 700 }, content: { x: 16, y: 1100, width: 328, height: 184.5 }, topInset: 30 }
        expect(boxFrame(g, 900).box.top).toBe(170)
        expect(boxFrame(g, measuredScroll(0, 24, 24) ?? 900).box.top).toBe(1070)
    })
    it("an offset measured right after a scroll is not taken, it is measured again", () => {
        // the jump to the box went to 1270, the layout still says 0: taken, the player stood 1270dp too low, out of sight
        expect(scrollCheck(1270, 0, 40)).toEqual({ take: false, again: true })
        // still off once the page rests: the page was mounted again, and it is checked once more
        expect(scrollCheck(900, 0, 5000)).toEqual({ take: true, again: true })
        expect(scrollCheck(1270, 1270.3, 40)).toEqual({ take: false, again: false })
        expect(scrollCheck(1270, null, 5000)).toEqual({ take: false, again: false })
    })
})

describe("boxSlotMeasures", () => {
    it("measures only while the page is live and the player is not fullscreen", () => {
        expect(boxSlotMeasures(true, false)).toBe(true)
        expect(boxSlotMeasures(true, true)).toBe(false)
        expect(boxSlotMeasures(false, false)).toBe(false)
        expect(boxSlotMeasures(false, true)).toBe(false)
    })
})

describe("rotationStep (PL2 A3)", () => {
    it("turning the phone with the box shown goes fullscreen and back", () => {
        expect(rotationStep("box", false, true, false)).toEqual({ small: false, rotated: true })
        expect(rotationStep("full", false, false, true)).toEqual({ small: true, rotated: false })
    })

    it("a fullscreen the user chose stays when the phone turns upright", () => {
        expect(rotationStep("full", false, false, false)).toBeNull()
    })

    it("a tablet and the mini player do not move", () => {
        expect(rotationStep("box", true, true, false)).toBeNull()
        expect(rotationStep("mini", false, true, false)).toBeNull()
    })
})

describe("a phone changes places under a cover", () => {
    it("the first sideways render with the box is fullscreen already", () => {
        expect(turnsIntoFull("box", false, true, false)).toBe(true)
        // a window that was sideways before keeps its box
        expect(turnsIntoFull("box", false, true, true)).toBe(false)
        expect(turnsIntoFull("box", false, false, false)).toBe(false)
        expect(turnsIntoFull("mini", false, true, false)).toBe(false)
    })

    it("a sideways phone leaves fullscreen under the cover, an upright window at once", () => {
        expect(leavesUnderCover("full", false, true)).toBe(true)
        expect(leavesUnderCover("full", false, false)).toBe(false)
        expect(leavesUnderCover("box", false, true)).toBe(false)
    })

    it("waits longer while the window still has to turn", () => {
        expect(coverWaitMs(false, true)).toBe(coverWaitMs(true, false))
        expect(coverWaitMs(false, false)).toBe(coverWaitMs(true, true))
        expect(coverWaitMs(false, false)).toBeGreaterThan(coverWaitMs(false, true))
    })

    it("uncovers a page that kept its box as soon as the window is upright, never while it is sideways", () => {
        expect(coverWaitMs(true, false, true)).toBe(0)
        expect(coverWaitMs(true, false, false)).toBeGreaterThan(0)
        expect(coverWaitMs(true, true, true)).toBe(coverWaitMs(true, true))
        expect(coverWaitMs(false, true, true)).toBe(coverWaitMs(false, true))
    })

    it("keeps the video 16:9 while the window turns, a window that stays upright is filled", () => {
        const phone = { full: true, isTablet: false, fit: "contain", aspect: 16 / 9 } as const
        expect(pictureKeepsShape({ ...phone, settled: false, landscape: false })).toBe(true)
        expect(pictureKeepsShape({ ...phone, settled: true, landscape: true })).toBe(true)
        expect(pictureKeepsShape({ ...phone, settled: true, landscape: false })).toBe(false)
        expect(pictureKeepsShape({ ...phone, full: false, settled: false, landscape: false })).toBe(false)
        // a cinema picture and a zoomed one use the whole window once it stands
        expect(pictureKeepsShape({ ...phone, settled: true, landscape: true, aspect: 2.39 })).toBe(false)
        expect(pictureKeepsShape({ ...phone, settled: true, landscape: true, fit: "cover" })).toBe(false)
        expect(pictureKeepsShape({ ...phone, settled: false, landscape: true, fit: "cover" })).toBe(true)
    })

    it("never touches a tablet", () => {
        expect(turnsIntoFull("box", true, true, false)).toBe(false)
        expect(leavesUnderCover("full", true, true)).toBe(false)
    })

    it("keeps a 16:9 video's shape on a tablet both ways, any other video gets the whole window", () => {
        const tablet = { full: true, isTablet: true, settled: false, landscape: true, fit: "contain", aspect: 16 / 9 } as const
        expect(pictureKeepsShape(tablet)).toBe(true)
        expect(pictureKeepsShape({ ...tablet, landscape: false })).toBe(true)
        expect(pictureKeepsShape({ ...tablet, full: false })).toBe(false)
        expect(pictureKeepsShape({ ...tablet, aspect: 4 / 3 })).toBe(false)
        expect(pictureKeepsShape({ ...tablet, aspect: 2.39 })).toBe(false)
        expect(pictureKeepsShape({ ...tablet, fit: "cover" })).toBe(false)
    })
})

describe("the card after a tablet's turn", () => {
    // measured on the emulator (1280x800 dp)
    const upright: BoxGeometry = { viewport: { x: 88, y: 0, width: 712, height: 1280 }, content: { x: 24, y: 951, width: 664, height: 374 }, topInset: 24 }
    const wide: BoxGeometry = { viewport: { x: 540, y: 0, width: 740, height: 800 }, content: { x: 0, y: 316, width: 720, height: 405 }, topInset: 24 }

    it("comes up when the page above it grew and the window cuts it off", () => {
        const y = boxShownScroll(upright, 0, 24)
        expect(y).toBe(927)
        expect(boxInView(upright, y ?? 0)).toBe(true)
        expect(boxShownScroll(upright, 927, 24)).toBeNull()
    })

    it("comes back when the page above it got shorter", () => {
        const y = boxShownScroll(wide, 927, 24)
        expect(y).toBe(292)
        expect(boxInView(wide, y ?? 0)).toBe(true)
        expect(boxShownScroll(wide, 0, 24)).toBeNull()
    })

    it("never scrolls above the page's top", () => {
        expect(boxShownScroll({ ...wide, content: { ...wide.content, y: 10 } }, 300, 24)).toBe(0)
    })
})

describe("skip button by itself", () => {
    it("stays eight seconds of playing, a pause does not count", () => {
        expect(SKIP_ALONE_MS).toBe(8000)
        expect(skipAloneLeft(null, 90)).toBe(8000)
        expect(skipAloneLeft({ start: 90, spent: 3000 }, 90)).toBe(5000)
        expect(skipAloneLeft({ start: 90, spent: 9000 }, 90)).toBe(0)
    })

    it("starts again for another part", () => {
        expect(skipAloneLeft({ start: 90, spent: 8000 }, 1300)).toBe(8000)
    })
})

describe("loading picture", () => {
    it("stands until the video's first picture, also while the file is open already", () => {
        expect(loadingPicture({ started: false, failed: false, pip: false })).toBe(true)
        expect(loadingPicture({ started: true, failed: false, pip: false })).toBe(false)
    })

    it("gives way to an error and never shows in picture in picture", () => {
        expect(loadingPicture({ started: false, failed: true, pip: false })).toBe(false)
        expect(loadingPicture({ started: false, failed: false, pip: true })).toBe(false)
    })

    it("stays in the mini player after a failed start, a stream that ran keeps its last picture", () => {
        expect(loadingPicture({ started: false, failed: true, pip: false, mini: true })).toBe(true)
        expect(loadingPicture({ started: true, failed: true, pip: false, mini: true })).toBe(false)
    })
})

describe("retryWay", () => {
    const none = { online: false, pageGone: false, hasUrl: false, failedStart: false, episodeKnown: true }

    it("asks the page of an online stream, and opens it again once it is gone without an address", () => {
        expect(retryWay({ ...none, online: true })).toBe("page")
        expect(retryWay({ ...none, online: true, pageGone: true, hasUrl: true })).toBe("address")
        expect(retryWay({ ...none, online: true, pageGone: true })).toBe("reopen")
        expect(retryWay({ ...none, online: true, pageGone: true, episodeKnown: false })).toBeNull()
    })

    it("starts a failed server stream anew, loads a file again, else offers nothing", () => {
        expect(retryWay({ ...none, failedStart: true })).toBe("restart")
        expect(retryWay({ ...none, hasUrl: true })).toBe("address")
        expect(retryWay(none)).toBeNull()
    })
})

describe("the box after a turn (VT2-3)", () => {
    it("counts for the width the page is laid out for: a phone on its side keeps the upright page", () => {
        expect(boxPageWidth(360, 800)).toBe(360)
        expect(boxPageWidth(800, 360)).toBe(360)
        expect(boxPageWidth(1280, 800)).toBe(1280)
        expect(boxPageWidth(800, 1280)).toBe(800)
    })
    it("drops the wide scroll area that is still measured right after the turn", () => {
        expect(viewportFits({ x: 88, width: 1192 }, 800)).toBe(false)
        expect(viewportFits({ x: 88, width: 712 }, 800)).toBe(true)
        expect(viewportFits({ x: 0, width: 360.5 }, 360)).toBe(true)
    })
})

describe("miniBarSpan", () => {
    const at = (width: number, height: number) => {
        const window = { width, height }
        return miniBarSpan(miniFrame({ width, rail: false, navBar: 0, insets: { bottom: 0, left: 0, right: 0 } }), window)
    }
    it("fits the upright window before React has its size", () => {
        const { width, maxWidth } = at(915, 412)
        const share = parseFloat(String(width)) / 100
        expect(Math.min(share * 915, maxWidth!)).toBe(480)
        // the same style in the turned window: exactly the upright bar
        expect(Math.min(share * 412, maxWidth!)).toBeCloseTo(at(412, 915).width as number, 5)
    })
    it("keeps the plain width upright and for the tablet's card", () => {
        expect(at(412, 915)).toEqual({ width: 396 })
        const card = miniFrame({ width: 1280, rail: true, navBar: 0, insets: { bottom: 0, left: 0, right: 0 } })
        expect(miniBarSpan(card, { width: 1280, height: 800 })).toEqual({ width: card.width })
    })
})

describe("turnKeptFromPages", () => {
    it("keeps a phone's turn under the player from the pages", () => {
        expect(turnKeptFromPages(true, { width: 823, height: 384 })).toBe(true)
    })
    it("lets the upright window, a tablet's and any window without the player through", () => {
        expect(turnKeptFromPages(true, { width: 384, height: 823 })).toBe(false)
        expect(turnKeptFromPages(true, { width: 1280, height: 800 })).toBe(false)
        expect(turnKeptFromPages(false, { width: 823, height: 384 })).toBe(false)
    })
})

describe("firstPictureShown", () => {
    it("waits while mpv still shows the last file", () => {
        expect(firstPictureShown({ position: 0, last: null, pausedMs: 0 })).toBe(false)
        expect(firstPictureShown({ position: 0, last: 0, pausedMs: 0 })).toBe(false)
        expect(firstPictureShown({ position: 172.9, last: 172.9, pausedMs: 0 })).toBe(false)
        // from the last file's time to the place the new one opens at: not yet a picture
        expect(firstPictureShown({ position: 300, last: 172.9, pausedMs: 0 })).toBe(false)
        expect(firstPictureShown({ position: 0, last: 172.9, pausedMs: 0 })).toBe(false)
    })
    it("sees the new file run", () => {
        expect(firstPictureShown({ position: 0.04, last: 0, pausedMs: 0 })).toBe(true)
        expect(firstPictureShown({ position: 300.06, last: 300, pausedMs: 0 })).toBe(true)
    })
    it("does not wait forever for a paused file", () => {
        expect(firstPictureShown({ position: 0, last: 0, pausedMs: 100 })).toBe(false)
        expect(firstPictureShown({ position: 0, last: 0, pausedMs: FIRST_PICTURE_PAUSED_MS })).toBe(true)
    })
})

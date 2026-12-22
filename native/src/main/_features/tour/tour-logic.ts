/*
 * The tour's rules without React (web tour.tsx + tour-overlay.tsx): where a card sits next to its target, which side it
 * takes when the preferred one has no room, which step Back returns to, the cutout's shape. Everything in window dp.
 */

export type Rect = { top: number, left: number, width: number, height: number }
export type Viewport = { width: number, height: number }
export type TourStepPlacement = "top" | "bottom" | "left" | "right"

export const EMPTY_RECT: Rect = { top: 0, left: 0, width: 0, height: 0 }

/** The cards' width: 440 for a centred card, 340 next to a target (tour-overlay.tsx popoverWidth), always 32 short of the window */
export function cardWidth(isModal: boolean, viewport: Viewport, popoverWidth?: number | string) {
    const wanted = typeof popoverWidth === "number" ? popoverWidth
        : typeof popoverWidth === "string" ? parseInt(popoverWidth, 10) || 340
            : isModal ? 440 : 340
    return Math.min(wanted, viewport.width - 32)
}

/** The target's box with the spotlight padding around it */
export function padRect(r: Rect, padding: number): Rect {
    return { top: r.top - padding, left: r.left - padding, width: r.width + padding * 2, height: r.height + padding * 2 }
}

/** The card's place on its side of the target, kept 16dp inside the window */
export function computePopoverPosition(target: Rect, width: number, height: number, placement: TourStepPlacement, viewport: Viewport, gap = 12) {
    let top = 0
    let left = 0
    switch (placement) {
        case "bottom":
            top = target.top + target.height + gap
            left = target.left + target.width / 2 - width / 2
            break
        case "top":
            top = target.top - height - gap
            left = target.left + target.width / 2 - width / 2
            break
        case "left":
            top = target.top + target.height / 2 - height / 2
            left = target.left - width - gap
            break
        case "right":
            top = target.top + target.height / 2 - height / 2
            left = target.left + target.width + gap
            break
    }
    const margin = 16
    if (left < margin) left = margin
    if (left + width > viewport.width - margin) left = viewport.width - margin - width
    if (top < margin) top = margin
    if (top + height > viewport.height - margin) top = viewport.height - margin - height
    return { top, left }
}

/** The preferred side when the card fits there, else the side with the most room */
export function resolvePlacement(target: Rect, width: number, height: number, preferred: TourStepPlacement, viewport: Viewport, gap = 12): TourStepPlacement {
    const spaces: Record<TourStepPlacement, number> = {
        top: target.top - gap,
        bottom: viewport.height - (target.top + target.height + gap),
        left: target.left - gap,
        right: viewport.width - (target.left + target.width + gap),
    }
    const fits = (p: TourStepPlacement) => p === "top" || p === "bottom" ? spaces[p] >= height : spaces[p] >= width
    if (fits(preferred)) return preferred
    // sort without toSorted (Hermes has none); ties keep this order like the web's stable sort
    const order: TourStepPlacement[] = ["bottom", "top", "right", "left"]
    return [...order].sort((a, b) => spaces[b] - spaces[a])[0]
}

/** Where the card goes; `compact` when no side of the anchor has room for the whole card */
export function cardSpot(anchor: Rect, width: number, height: number, compactHeight: number, preferred: TourStepPlacement, viewport: Viewport, insetTop: number, gap = 12)
    : { placement: TourStepPlacement, top: number, left: number, compact: boolean } {
    const spaces: Record<TourStepPlacement, number> = {
        top: anchor.top - gap - insetTop,
        bottom: viewport.height - (anchor.top + anchor.height + gap),
        left: anchor.left - gap,
        right: viewport.width - (anchor.left + anchor.width + gap),
    }
    const fits = (p: TourStepPlacement) => p === "top" || p === "bottom" ? spaces[p] >= height : spaces[p] >= width
    const order: TourStepPlacement[] = ["bottom", "top", "right", "left"]
    const placement = fits(preferred) ? preferred : order.filter(fits).sort((a, b) => spaces[b] - spaces[a])[0]
    if (placement) return { placement, ...computePopoverPosition(anchor, width, height, placement, viewport, gap), compact: false }
    const margin = 16
    const left = Math.max(margin, Math.min(anchor.left + anchor.width / 2 - width / 2, viewport.width - margin - width))
    return { placement: "top", top: Math.max(insetTop + 8, anchor.top - compactHeight - gap), left, compact: true }
}

/** The card would lie on its anchor (no room above it, e.g. the keyboard pushed the sheet up) */
export function cardCoversAnchor(top: number, height: number, anchor: Rect, placement: TourStepPlacement) {
    return placement === "top" && top + height > anchor.top
}

/** Rounded-rect cutout (counter-clockwise against the outer rect, for the even-odd fill) */
export function holePath(r: Rect, radius: number) {
    "worklet"
    if (r.width <= 0 || r.height <= 0) return ""
    const q = Math.min(radius, r.width / 2, r.height / 2)
    const x2 = r.left + r.width, y2 = r.top + r.height
    return `M${r.left + q},${r.top} H${x2 - q} Q${x2},${r.top} ${x2},${r.top + q} V${y2 - q} Q${x2},${y2} ${x2 - q},${y2} `
        + `H${r.left + q} Q${r.left},${y2} ${r.left},${y2 - q} V${r.top + q} Q${r.left},${r.top} ${r.left + q},${r.top} Z`
}

/** The dim layer: the whole window, with the cutout when there is one (also drawn per frame on the UI thread) */
export function spotlightPath(viewport: Viewport, hole: Rect | null) {
    "worklet"
    const outer = `M0,0 H${viewport.width} V${viewport.height} H0 Z`
    const cut = hole ? holePath(hole, 8) : ""
    return cut ? `${outer} ${cut}` : outer
}

/** A cutout on its way (t 0…1); the iris opens from / closes into `irisRect`, a point at the target's centre */
export function mixRect(a: Rect, b: Rect, t: number): Rect {
    "worklet"
    return { top: a.top + (b.top - a.top) * t, left: a.left + (b.left - a.left) * t, width: a.width + (b.width - a.width) * t, height: a.height + (b.height - a.height) * t }
}

export function irisRect(r: Rect): Rect {
    return { top: r.top + r.height / 2, left: r.left + r.width / 2, width: 0, height: 0 }
}

/** Where the card starts on its way out of the target: shifted towards the target, its origin on the edge facing it */
export function cardEnterFrom(placement: TourStepPlacement, shift: number) {
    switch (placement) {
        case "bottom": return { dx: 0, dy: -shift, origin: "50% 0%" }
        case "top": return { dx: 0, dy: shift, origin: "50% 100%" }
        case "left": return { dx: shift, dy: 0, origin: "100% 50%" }
        case "right": return { dx: -shift, dy: 0, origin: "0% 50%" }
    }
}

export const sameRect = (a: Rect | null, b: Rect | null) => a === b || (!!a && !!b
    && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5)

/**
 * The four dim strips around a cutout, which take the taps outside it; the cutout itself lets taps reach the element below
 * (web: the SVG's even-odd path with pointer-events on the painted area only)
 */
export function dimStrips(hole: Rect, viewport: Viewport): Rect[] {
    const top = Math.max(0, hole.top)
    const bottom = Math.min(viewport.height, hole.top + hole.height)
    const left = Math.max(0, hole.left)
    const right = Math.min(viewport.width, hole.left + hole.width)
    return [
        { top: 0, left: 0, width: viewport.width, height: top },
        { top: bottom, left: 0, width: viewport.width, height: Math.max(0, viewport.height - bottom) },
        { top, left: 0, width: left, height: Math.max(0, bottom - top) },
        { top, left: right, width: Math.max(0, viewport.width - right), height: Math.max(0, bottom - top) },
    ].filter(r => r.width > 0 && r.height > 0)
}

/** A step as the order of the tour sees it */
export type TourStepShape = { id: string, target?: string, disableBack?: boolean }

/** Next: the following step, or null for the end of the tour */
export function nextIndex(steps: TourStepShape[], at: number): number | null {
    return at < steps.length - 1 ? at + 1 : null
}

/** Back button: the step before, unless this step is one-way (disableBack) or the first */
export function prevIndex(steps: TourStepShape[], at: number): number | null {
    if (steps[at]?.disableBack) return null
    return at > 0 ? at - 1 : null
}

/**
 * Back mid-tour (fix F2): the target went away for good (Back closed the menu or the sheet, or left the tab). The tour
 * returns to the latest earlier step whose target is on screen; with none it ends (-1).
 */
export function followBackIndex(steps: TourStepShape[], at: number, isShown: (target: string) => boolean): number {
    for (let i = at - 1; i >= 0; i--) {
        const target = steps[i].target
        if (target && isShown(target)) return i
    }
    return -1
}

/**
 * Which buttons a card shows: a step done by tapping its target that fell back to a centred card (target never came)
 * gets Next, or it would be a dead end (fix F5); Back only where it leads somewhere.
 */
export function cardButtons(step: { hideNextButton?: boolean, disableBack?: boolean }, at: number, total: number, isModal: boolean) {
    const hideNext = !!step.hideNextButton && !isModal
    return {
        skip: at !== total - 1,
        back: at > 0 && !step.disableBack && !hideNext,
        next: !hideNext,
    }
}

/**
 * The account card on its own (4.2.0): who finished or skipped the setup tour before it had the account step (an update
 * from 4.1.0) sees that card once. A fresh install sees it inside the setup tour, whose end marks it seen too; a device
 * already signed in to an account needs no card and is marked seen silently. null: wait (or nothing to do).
 */
export function accountTourAction(s: { tutorialSeen: boolean, accountTourSeen: boolean, accountLoaded: boolean, signedIn: boolean }): "show" | "mark-seen" | null {
    if (!s.tutorialSeen || s.accountTourSeen || !s.accountLoaded) return null
    return s.signedIn ? "mark-seen" : "show"
}

/** Is a cutout centre-able on screen, or does its target first have to be scrolled into view */
export function isOffScreen(r: Rect, viewport: Viewport, insetTop: number, insetBottom: number) {
    return r.top < insetTop || r.top + r.height > viewport.height - insetBottom
}

/** How a tour ended: past its last card, by its Skip button, or left by Back or a tap outside */
export type TourEnd = "finished" | "skipped" | "dismissed"

/**
 * Whether an ended setup tour counts as seen: its end and Skip in the middle do. "Later" on the welcome card (its Skip
 * button) and leaving with Back do not, so Home can offer the tour again.
 */
export function tourEndIsSeen(reason: TourEnd, at: number, total: number) {
    if (reason === "finished") return true
    if (reason === "skipped") return at > 0
    return at >= total - 1
}

/**
 * The "Add marketplace" sheet has two cards: "get-link" while its field holds no usable link, "add-link" once it does.
 * Returns the card to move to, or null when the shown one fits (or the tour is elsewhere).
 */
export function linkStepSwitch(stepId: string | undefined, hasLink: boolean): "get-link" | "add-link" | null {
    if (stepId === "get-link" && hasLink) return "add-link"
    if (stepId === "add-link" && !hasLink) return "get-link"
    return null
}

/**
 * The same sheet opened by a link from outside ("Add to app") while the tour shows any other card: the tour moves onto the
 * sheet's card instead of pointing at something the sheet covers. Opened inside the app it follows `linkStepSwitch`.
 * A link that is the marketplace already set, with sources to pick from (`alreadyAdded`), goes straight on to "pick-source".
 */
export function linkSheetStep(stepId: string | undefined, hasLink: boolean, fromOutside: boolean, alreadyAdded = false): "get-link" | "add-link" | "pick-source" | null {
    if (!stepId) return null
    const onSheet = stepId === "get-link" || stepId === "add-link"
    if (alreadyAdded && (onSheet || fromOutside)) return "pick-source"
    if (stepId === "get-link" || stepId === "add-link" || !fromOutside) return linkStepSwitch(stepId, hasLink)
    return hasLink ? "add-link" : "get-link"
}

/** The marketplace step is done already: a marketplace of the user's own is set and has sources to pick from */
export function marketplaceStepDone(stepId: string | undefined, ownMarketplace: boolean, pickable: boolean) {
    return stepId === "add-marketplace" && ownMarketplace && pickable
}

/** How the "Pick your sources" sheet was left while the tour stands on its step */
export type PickSheetExit = "done" | "skip" | "closed" | "other-marketplace"

/**
 * What the tour does then. With a source installed it goes on, however the sheet was left. Without one it is put off:
 * the tour ends unseen and Home keeps its card. "Add another marketplace" leads back to the card for the link.
 */
export function pickSheetExit(how: PickSheetExit, installed: boolean): "next" | "put-off" | "get-link" {
    if (how === "other-marketplace") return "get-link"
    return how === "done" || installed ? "next" : "put-off"
}

/**
 * The first-run tour starts by itself until it counts as seen or was put off ("Later", Back). Put off, it never comes
 * back on an app start: Home offers it instead (setupCardShown).
 */
export function tutorialAutoStarts(state: { seen: boolean, putOff: boolean, loaded: boolean, hasStreamingSource: boolean, screenFree: boolean }) {
    return !state.seen && !state.putOff && state.loaded && !state.hasStreamingSource && state.screenFree
}

/**
 * Home's "No sources yet" card: after the tour was put off or ended without a source, until a streaming or manga source is
 * installed. Who is through with the tour and watches another way (own files, torrents, debrid) does not get it.
 */
export function setupCardShown(state: { putOff: boolean, seen: boolean, tourActive: boolean, loaded: boolean, sources: number, otherWay: boolean }) {
    if (state.tourActive || !state.loaded || state.sources > 0) return false
    return state.putOff || (state.seen && !state.otherWay)
}

/** The AniList sheet after "Get started": it waits for the setup tour and opens on Home once that is over */
export function anilistPromptAction(s: { pending: boolean, loaded: boolean, signedIn: boolean, tourActive: boolean, tutorialWillStart: boolean, onHome: boolean }): "open" | "drop" | null {
    if (!s.pending || !s.loaded) return null
    if (s.signedIn) return "drop"
    if (s.tourActive || s.tutorialWillStart || !s.onHome) return null
    return "open"
}

/** Where a setup tour is started from; without any of these it is the whole tour (first start, Settings) */
export type TutorialRun = {
    /** The Extensions page's menu: it ends there instead of on Home */
    fromExtensions?: boolean
    /** Home's "Set up sources": the user has met the tour, it goes on where something is missing */
    resume?: boolean
    /** An anime without a source: only the way to a source, then back to that anime */
    animeId?: number
    /** The account card was shown before: a resumed tour leaves it out */
    accountSeen?: boolean
}

const TUTORIAL_STEP_IDS = ["welcome", "add-marketplace", "get-link", "add-link", "pick-source", "account", "watch", "done"]
const SOURCE_STEP_IDS = ["add-marketplace", "get-link", "add-link", "pick-source"]

/** The cards of a run, in order. A marketplace that is set already is passed over on screen (marketplaceStepDone). */
export function tutorialStepIds(run: TutorialRun): string[] {
    if (run.animeId) return SOURCE_STEP_IDS
    if (!run.resume) return TUTORIAL_STEP_IDS
    return TUTORIAL_STEP_IDS.filter(id => id !== "welcome" && !(id === "account" && run.accountSeen))
}

/** What the end of a run means: whether the tour and its account card count as seen, and the page it leads to */
export function tutorialEnd(run: TutorialRun, reason: TourEnd, at: number, total: number): { seen: boolean, accountSeen: boolean, goTo: "home" | "anime" | null } {
    // the short run's last card is the source sheet: leaving it without a source is no end
    const seen = run.animeId && reason === "dismissed" ? false : tourEndIsSeen(reason, at, total)
    return {
        seen,
        accountSeen: seen && !run.animeId,
        // the short run came from an anime's page: left without a source it goes back there too, not to the marketplace
        goTo: run.fromExtensions ? null : run.animeId ? "anime" : reason === "finished" ? "home" : null,
    }
}

import { useRouter } from "expo-router"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import type { EdgeInsets } from "react-native-safe-area-context"
import { playerFullscreenAtom, playerLeavingAtom, playerMiniAtom } from "./player.atoms"
import { boxScroll, playerBoxSlotAtom, playerNowAtom } from "../player-box"
import { SHEET_PICTURE_TOP } from "./player-window-layout"
import { useRealWindow } from "./page-window"
import { setVideoFullscreenOrientation, turnForView } from "./player-system"
import {
    boxFrame,
    boxInView,
    boxOwner,
    boxPageWidth,
    COVER_FRAMES,
    coverWaitMs,
    leavesUnderCover,
    turnsIntoFull,
    type MiniOrigin,
    miniOriginAfter,
    type PlaceEvent,
    placeStep,
    rotationStep,
    playerView,
} from "./player-chrome"
import { afterFrames } from "./player-timing"

/** The turn out of fullscreen, the page's own scroll and the measuring of the card */
const BOX_SETTLE_MS = 700

/** Where the player is: full, the box on its anime page, or the mini player */
export function usePlayerPlace({ online, mediaId, small, pip, isTablet, landscape, leaving, window, insets }: {
    online: boolean
    mediaId?: number
    small: boolean
    pip: boolean
    isTablet: boolean
    landscape: boolean
    leaving: boolean
    window: ReturnType<typeof useRealWindow>
    insets: EdgeInsets
}) {
    const owner = boxOwner(!!online, mediaId)
    const setNow = useSetAtom(playerNowAtom)
    React.useEffect(() => {
        setNow({ owner })
    }, [owner, setNow])
    React.useEffect(() => () => setNow(null), [setNow])
    const slot = useAtomValue(playerBoxSlotAtom)
    const boxSlot = slot && owner && slot.owner === owner ? slot : null
    const placed = playerView(small, !!boxSlot)
    const [seenLandscape, setSeenLandscape] = React.useState(landscape)
    const view = turnsIntoFull(placed, isTablet, landscape, seenLandscape) ? "full" : placed
    // picture in picture shows the whole window: the player fills it, whatever its place in the app
    const layoutView = pip ? "full" : view
    const mini = layoutView === "mini"
    const box = layoutView === "box" ? boxSlot : null
    const fullscreen = view === "full"
    // where the mini player came from: a tap on it goes back there (player-chrome placeStep)
    const [place, setPlace] = React.useState<{ view: typeof view, origin: MiniOrigin }>({ view, origin: "full" })
    if (place.view !== view) setPlace({ view, origin: miniOriginAfter(place.view, view, place.origin) })
    // a phone's fullscreen shows its controls once the window stands as it should (player-chrome coverWaitMs)
    const side = landscape ? "landscape" : "upright"
    const [settledSide, setSettledSide] = React.useState<typeof side | null>(null)
    if (!fullscreen && settledSide) setSettledSide(null)
    const settled = settledSide === side && !leaving
    const settling = fullscreen && !isTablet && !settled
    React.useEffect(() => {
        if (!fullscreen || isTablet || leaving) return
        const timer = setTimeout(() => setSettledSide(side), coverWaitMs(false, side === "landscape"))
        return () => clearTimeout(timer)
    }, [fullscreen, isTablet, leaving, side, window.width, window.height, insets.top, insets.bottom, insets.left, insets.right])

    return { owner, boxSlot, placed, view, origin: place.origin, mini, box, fullscreen, settled, settling, setSeenLandscape }
}

/** Moves the player between its places, by its buttons, by Back and by turning the phone; the stream plays on */
export function usePlaceMoves({ place, isTablet, landscape, mediaId, setMenuOpen }: {
    place: ReturnType<typeof usePlayerPlace>
    isTablet: boolean
    landscape: boolean
    mediaId?: number
    setMenuOpen: (open: boolean) => void
}) {
    const { view, placed, origin, boxSlot, setSeenLandscape } = place
    const router = useRouter()
    const setSmall = useSetAtom(playerMiniAtom)
    const setFullscreen = useSetAtom(playerFullscreenAtom)
    const [leaving, setLeaving] = useAtom(playerLeavingAtom)
    // the fullscreen came from turning the phone with the box shown (rotationStep)
    const rotatedRef = React.useRef(false)
    // the bottom-right button, Back and a tap on the mini player (player-chrome placeStep): the frame moves, the stream plays
    // on (no remount of the mpv view); the box of a mini player that came from it is on its anime page, which opens again
    const showBoxNextRef = React.useRef(false)
    const movePlace = (event: PlaceEvent) => {
        const step = placeStep(view, origin, event)
        if (!step.handled) return false
        if (leaving) return true
        setMenuOpen(false)
        rotatedRef.current = false
        if (step.small && leavesUnderCover(view, isTablet, landscape)) {
            // the turn follows once the bars are gone (the effect below); a fullscreen the hand turned in goes upright too
            // and holds there until the phone is upright
            turnBack.current = true
            setLeaving(true)
            return true
        }
        if (!step.small) setFullscreen(true)
        showBoxNextRef.current = !!step.openBoxPage || (step.small && !!boxSlot)
        setSmall(step.small)
        if (step.openBoxPage && mediaId) router.push(`/entry?id=${mediaId}`)
        return true
    }
    // a phone turns to landscape for fullscreen and upright for the box/mini (only after the app turned it); a tablet
    // keeps its orientation (player-chrome viewTurn)
    React.useEffect(() => {
        // a fullscreen the phone was turned into is not locked: turned upright again it goes back to the box
        if (rotatedRef.current && view === "full") return
        if (view !== "full") return turnForView(view, isTablet)
        return afterFrames(COVER_FRAMES, () => turnForView(view, isTablet))
    }, [view, isTablet])
    // whether the way out turns the window itself (the button, Back) or the hand did
    const turnBack = React.useRef(false)
    React.useEffect(() => {
        if (!leaving || !turnBack.current) return
        turnBack.current = false
        return afterFrames(COVER_FRAMES, () => setVideoFullscreenOrientation(false, false))
    }, [leaving])
    // Turning the phone to landscape while the box plays goes fullscreen, upright again back (player-chrome rotationStep)
    const shownLandscape = React.useRef(landscape)
    React.useEffect(() => afterFrames(1, () => setSeenLandscape(landscape)), [landscape, setSeenLandscape])
    const onTurned = React.useEffectEvent(() => {
        if (shownLandscape.current === landscape) return
        shownLandscape.current = landscape
        // turned back again before the box was there
        if (leaving && landscape && rotatedRef.current) return setLeaving(false)
        const step = leaving ? null : rotationStep(placed, isTablet, landscape, rotatedRef.current)
        if (!step) return
        setMenuOpen(false)
        if (step.small) return setLeaving(true)
        rotatedRef.current = true
        setSmall(false)
        setFullscreen(true)
    })
    React.useLayoutEffect(() => onTurned(), [landscape])

    return { movePlace, rotatedRef, showBoxNextRef }
}

/** Scrolls the anime page so the box stands on screen, and ends the way out of fullscreen under its cover */
export function useBoxInView({ boxSlot, inBox, sheetOpen, landscape, window, insets, rotatedRef, showBoxNextRef }: {
    boxSlot: ReturnType<typeof usePlayerPlace>["boxSlot"]
    inBox: boolean
    sheetOpen: boolean
    landscape: boolean
    window: ReturnType<typeof useRealWindow>
    insets: EdgeInsets
    rotatedRef: React.RefObject<boolean>
    showBoxNextRef: React.RefObject<boolean>
}) {
    const setSmall = useSetAtom(playerMiniAtom)
    const setFullscreen = useSetAtom(playerFullscreenAtom)
    const [leaving, setLeaving] = useAtom(playerLeavingAtom)
    const scrollBoxTo = (top: number) => {
        if (!boxSlot) return
        const { clip, box: at } = boxFrame(boxSlot.geometry, boxScroll.get())
        const { scroller } = boxSlot
        scroller.begin()
        scroller.move(Math.max(clip.top, top) - clip.top - at.top)
        // the move is applied with the next frame, an end in the same one would drop it
        requestAnimationFrame(() => scroller.end(0))
    }
    const showBoxOverSheet = React.useEffectEvent(() => scrollBoxTo(Math.max(SHEET_PICTURE_TOP, insets.top)))
    const boxSheet = sheetOpen && inBox
    React.useEffect(() => {
        if (boxSheet) showBoxOverSheet()
    }, [boxSheet])
    // Out of fullscreen and from the mini player the video must be on screen: the page may stand at another place. Once the
    // turn and the page's own scroll are done (anime-entry-page), and only when the user asked for the card
    const showMovedBox = React.useEffectEvent(() => {
        if (!showBoxNextRef.current || !boxSlot) return
        showBoxNextRef.current = false
        if (!sheetOpen && !boxInView(boxSlot.geometry, boxScroll.get())) scrollBoxTo(insets.top)
    })
    // the way out ends: the box is brought into view under the cover, then page, bar and box show in one step
    const uncover = React.useEffectEvent(() => {
        rotatedRef.current = false
        showBoxNextRef.current = false
        setLeaving(false)
        setSmall(true)
        setFullscreen(false)
    })
    // measured on the page as it is now; its small moves afterwards (insets) do not hold the cover longer
    const slotReady = !!boxSlot && boxSlot.pageWidth === boxPageWidth(window.width, window.height)
    const bringBox = React.useEffectEvent(() => {
        if (boxSlot && !boxInView(boxSlot.geometry, boxScroll.get())) scrollBoxTo(insets.top)
    })
    // a page that kept its place with the box in view has nothing to wait for: it shows with the player's first upright picture
    const uncoverStanding = React.useEffectEvent(() => {
        if (boxSlot && boxInView(boxSlot.geometry, boxScroll.get())) uncover()
    })
    const pageStands = leaving && !landscape && slotReady
    React.useLayoutEffect(() => {
        if (pageStands) uncoverStanding()
    }, [pageStands])
    React.useEffect(() => {
        if (!leaving) return
        let cancel = () => {}
        const timer = setTimeout(() => {
            bringBox()
            cancel = afterFrames(COVER_FRAMES, () => uncover())
        }, coverWaitMs(true, landscape, slotReady))
        return () => {
            clearTimeout(timer)
            cancel()
        }
    }, [leaving, landscape, slotReady])
    React.useEffect(() => {
        if (!inBox) return
        const timer = setTimeout(() => showMovedBox(), BOX_SETTLE_MS)
        return () => clearTimeout(timer)
    }, [inBox])

}

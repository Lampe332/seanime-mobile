import { usePanGesture } from "react-native-gesture-handler"
import { scheduleOnRN } from "react-native-worklets"
import { useAtomValue } from "jotai"
import React from "react"
import { createBarsStore } from "./player-time"
import type { GestureResponderEvent, LayoutChangeEvent } from "react-native"
import type { SharedValue } from "react-native-reanimated"
import {
    BOOST_RATE,
    canHold,
    classifyTap,
    DOUBLE_TAP_MS,
    doubleTapSeekSeconds,
    LONG_PRESS_MS,
    sideOf,
    type Side,
    type TapMemory,
} from "./player-logic"
import { playerSeekBackAtom, playerSeekForwardAtom } from "./player.atoms"
import { isScrollDrag } from "./player-chrome"
import { usePlayerPlace } from "./use-player-place"

type SurfaceGesture = {
    x: number, y: number, side: Side, kind: "boost" | "scroll" | null, moved: boolean,
    /** window position at the start and the last two moves (the box scrolls the page by them) */
    pageX: number, pageY: number, last: { y: number, t: number }, previous: { y: number, t: number }
}

/** the 2x text while a long press speeds the video up */
export type Hud = { text: string }

/** Touches on the picture: a tap, a double tap, a long press, and in the box a drag that scrolls the page */
export function usePlayerGestures({ box, bars, showBars, hideBars, overlayOpenRef, pausedOnUi, holding, seekBy }: {
    box: ReturnType<typeof usePlayerPlace>["box"]
    bars: ReturnType<typeof createBarsStore>
    showBars: () => void
    hideBars: () => void
    overlayOpenRef: React.RefObject<boolean>
    pausedOnUi: SharedValue<boolean>
    holding: SharedValue<boolean>
    seekBy: (seconds: number) => void
}) {
    const seekBack = useAtomValue(playerSeekBackAtom)
    const seekForward = useAtomValue(playerSeekForwardAtom)
    const [hud, setHud] = React.useState<Hud | null>(null)
    const [ripple, setRipple] = React.useState<Ripple | null>(null)
    const gesture = React.useRef<SurfaceGesture | null>(null)
    const tapMemory = React.useRef<TapMemory>(null)
    const singleTap = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    React.useEffect(() => () => {
        if (singleTap.current) clearTimeout(singleTap.current)
    }, [])
    const surface = React.useRef({ width: 0, height: 0 })

    // the HUD and the tap logic hear of a hold afterwards; the speed itself changed on the UI thread already
    const onHoldStart = () => {
        if (gesture.current) gesture.current.kind = "boost"
        setHud({ text: `${BOOST_RATE}x` })
    }
    const onHoldEnd = () => setHud(null)
    // recognised natively: a pan that activates after 450 ms still (it fails on movement before, like the old slop),
    // then stays active while the finger moves; a long press would cancel past 10 px and drop 2x mid-hold
    const hold = usePanGesture({
        activateAfterLongPress: LONG_PRESS_MS,
        onActivate: () => {
            "worklet"
            if (!canHold(pausedOnUi.get())) return
            holding.set(true)
            scheduleOnRN(onHoldStart)
        },
        onFinalize: () => {
            "worklet"
            if (!holding.get()) return
            holding.set(false)
            scheduleOnRN(onHoldEnd)
        },
    })

    const onGrant = (e: GestureResponderEvent) => {
        const { locationX: x, locationY: y, pageX, pageY, timestamp } = e.nativeEvent
        const g: SurfaceGesture = { x, y, side: sideOf(x, surface.current.width), kind: null, moved: false,
            pageX, pageY, last: { y: pageY, t: timestamp }, previous: { y: pageY, t: timestamp } }
        gesture.current = g
    }

    const onMove = (e: GestureResponderEvent) => {
        const g = gesture.current
        if (!g || g.kind === "boost") return
        const { locationX: x, locationY: y, pageX, pageY, timestamp } = e.nativeEvent
        // the box: a vertical drag scrolls the page under it (window coordinates, the box moves with the page)
        if (box) {
            g.previous = g.last
            g.last = { y: pageY, t: timestamp }
            if (!g.kind && isScrollDrag(pageX - g.pageX, pageY - g.pageY)) {
                g.kind = "scroll"
                g.moved = true
                g.pageY = pageY
                box.scroller.begin()
            }
            if (g.kind === "scroll") box.scroller.move(pageY - g.pageY)
            else if (Math.abs(pageX - g.pageX) > 10) g.moved = true
            return
        }
        const dx = x - g.x
        const dyUp = g.y - y
        // a moved finger is no tap and no long press; it changes nothing else
        if (Math.abs(dx) > 10 || Math.abs(dyUp) > 10) g.moved = true
    }

    const onEnd = (e: GestureResponderEvent, cancelled: boolean) => {
        const g = gesture.current
        gesture.current = null
        if (!g) return
        // a hold is no tap; its end (HUD, rate) is the long press gesture's onFinalize
        if (g.kind === "boost") return
        if (g.kind === "scroll") {
            const ms = g.last.t - g.previous.t
            box?.scroller.end(!cancelled && ms > 0 ? (g.last.y - g.previous.y) / ms * 1000 : 0)
            return
        }
        // a swipe or long press never toggles the controls; only a real tap does
        if (cancelled || g.moved) return
        const side = sideOf(e.nativeEvent.locationX, surface.current.width)
        // the touch's own time (ms, same clock for every touch): a busy JS thread does not split a double tap
        const { double, memory } = classifyTap(tapMemory.current, e.nativeEvent.timestamp, side)
        tapMemory.current = memory
        if (singleTap.current) clearTimeout(singleTap.current)
        if (double) {
            const seconds = doubleTapSeekSeconds(side, seekBack, seekForward)
            seekBy(seconds)
            setRipple({ side, text: seconds > 0 ? `+${seconds}` : `${seconds}`, key: Date.now() })
            showBars()
            return
        }
        const wasShown = bars.get()
        singleTap.current = setTimeout(() => {
            if (!wasShown) showBars()
            // a button of the bars was quicker than this tap: what it opened keeps them
            else if (!overlayOpenRef.current) hideBars()
        }, DOUBLE_TAP_MS)
    }

    React.useEffect(() => {
        if (!ripple) return
        const timer = setTimeout(() => setRipple(null), 700)
        return () => clearTimeout(timer)
    }, [ripple])

    const onSurfaceLayout = (e: LayoutChangeEvent) => {
        surface.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height }
    }
    
    return { hud, ripple, hold, onSurfaceLayout, onGrant, onMove, onEnd }
}

export type Ripple = { side: Side, text: string, key: number }

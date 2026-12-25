import React from "react"
import { HIDE_DELAY_MS } from "./player-logic"

/** Shows and hides the bars, and hides them by themselves after the last touch */
export function useBarsTimer({ setBars, playingRef, screenReader, screenReaderRef }: {
    setBars: (on: boolean) => void
    playingRef: React.RefObject<boolean>
    screenReader: boolean
    screenReaderRef: React.RefObject<boolean>
}) {
    const hideTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    // an open menu, sheet, cast panel or volume pill keeps the bars (set below, read by the timer)
    const overlayOpenRef = React.useRef(false)
    // the bars go 5 s after the last touch, playing or paused
    const scheduleHide = React.useCallback(() => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        hideTimer.current = setTimeout(() => {
            // Paused, the bars stay (a tap on a button after a few seconds went to the picture)
            if (!overlayOpenRef.current && playingRef.current && !screenReaderRef.current) setBars(false)
        }, HIDE_DELAY_MS)
    }, [playingRef, screenReaderRef, setBars])
    const showBars = React.useCallback(() => {
        setBars(true)
        scheduleHide()
    }, [scheduleHide, setBars])
    const hideBars = React.useCallback(() => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        setBars(false)
    }, [setBars])
    React.useEffect(() => {
        if (screenReader) showBars()
    }, [screenReader, showBars])
    React.useEffect(() => () => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
    }, [])

    // a finger on the time bar: shown until it lets go
    const keepBars = () => {
        if (hideTimer.current) clearTimeout(hideTimer.current)
        setBars(true)
    }
    
    return { overlayOpenRef, scheduleHide, showBars, hideBars, keepBars }
}

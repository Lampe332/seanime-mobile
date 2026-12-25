import React from "react"
import { FIRST_PICTURE_MS, firstPictureShown, SPINNER_DELAY_MS } from "./player-chrome"
import type { MpvRef } from "./player-refs"

/** Waits for the new file's first picture; tells whether a wait lasts long enough for the spinner */
export function usePictureWait({ mpv, loaded, started, setStarted, stalled }: {
    mpv: MpvRef
    loaded: boolean
    started: boolean
    setStarted: (started: boolean) => void
    stalled: boolean
}) {
    const [slow, setSlow] = React.useState(false)
    // the loading picture stays until the new file's own first picture: mpv's ticks (500 ms) also come before it
    React.useEffect(() => {
        if (!loaded || started) return
        let last: number | null = null
        let pausedAt: number | null = null
        let over = false
        const timer = setInterval(() => {
            mpv.current?.getPlaybackInfo().then(({ position, isPlaying }) => {
                if (over) return
                pausedAt = isPlaying ? null : pausedAt ?? Date.now()
                if (firstPictureShown({ position, last, pausedMs: pausedAt === null ? 0 : Date.now() - pausedAt })) setStarted(true)
                last = position
            }).catch(() => {})
        }, FIRST_PICTURE_MS)
        return () => {
            over = true
            clearInterval(timer)
        }
    }, [loaded, mpv, setStarted, started])
    React.useEffect(() => {
        if (!stalled) return
        const timer = setTimeout(() => setSlow(true), SPINNER_DELAY_MS)
        return () => {
            clearTimeout(timer)
            setSlow(false)
        }
    }, [stalled])

    return slow
}

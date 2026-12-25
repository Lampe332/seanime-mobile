import { turnKeptFromPages } from "./player-chrome"
import React from "react"
import { Dimensions, type ScaledSize } from "react-native"

/*
 * A phone's fullscreen player turns the window over pages that keep their upright size anyway. Every page that was opened
 * stays mounted, and each of them reads the window: the turn back rendered them all anew and held the way out of
 * fullscreen up (nine pages: 1.8 s on the S22). While the player holds the window, only the player and the frame hear of
 * the turn (useRealWindow); `Dimensions` keeps the upright window for everyone else.
 */

type Payload = Parameters<typeof Dimensions.set>[0]

const setDimensions = Dimensions.set.bind(Dimensions)
const listeners = new Set<() => void>()
let real: ScaledSize = Dimensions.get("window")
let held = false
/** the turn the pages have not heard of */
let missed: Payload | null = null

function windowOf(payload: Payload): ScaledSize {
    const pixels = payload.windowPhysicalPixels
    if (!pixels) return payload.window ?? real
    return { width: pixels.width / pixels.scale, height: pixels.height / pixels.scale, scale: pixels.scale, fontScale: pixels.fontScale }
}

function sameWindow(a: ScaledSize, b: ScaledSize) {
    return a.width === b.width && a.height === b.height && a.scale === b.scale && a.fontScale === b.fontScale
}

// React Native calls this for each change of the window
Dimensions.set = (payload: Payload) => {
    const next = windowOf(payload)
    const changed = !sameWindow(real, next)
    if (changed) real = next
    if (turnKeptFromPages(held, next)) {
        missed = payload
    } else {
        const back = missed !== null && sameWindow(Dimensions.get("window"), next)
        missed = null
        if (!back) setDimensions(payload)
    }
    if (changed) for (const listener of listeners) listener()
}

/** `on`: a turn into landscape stays with the player. Off again, the pages hear of a turn that is still there. */
export function holdPageWindow(on: boolean) {
    held = on
    if (on || !missed) return
    const payload = missed
    missed = null
    setDimensions(payload)
}

/** The window as it is, also while the pages are held (useWindowDimensions for the player and the frame around the pages) */
export function useRealWindow(): ScaledSize {
    const [window, setWindow] = React.useState(() => real)
    React.useEffect(() => {
        const update = () => setWindow(real)
        listeners.add(update)
        update()
        return () => {
            listeners.delete(update)
        }
    }, [])
    return window
}

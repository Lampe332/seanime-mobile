import React from "react"
import { createBarsStore } from "./player-time"
import { BackHandler } from "react-native"
import { useRealWindow } from "./page-window"
import { usePlayerCast } from "../player-cast-panel"
import type { PlaceEvent } from "./player-chrome"

/** Back, and the bars that stay while a menu, sheet or panel is open */
export function usePlayerBack({ cast, menuOpen, fullscreen, movePlace, bars, scheduleHide, overlayOpenRef, window }: {
    cast: ReturnType<typeof usePlayerCast>
    menuOpen: boolean
    fullscreen: boolean
    movePlace: (event: PlaceEvent) => boolean
    bars: ReturnType<typeof createBarsStore>
    scheduleHide: () => void
    overlayOpenRef: React.RefObject<boolean>
    window: ReturnType<typeof useRealWindow>
}) {
    // Back (player-chrome placeStep): open menus first; fullscreen becomes small (box or mini) and plays on; in the box
    // or the mini player Back is the page's.
    // React Native asks the listener registered last first. Fullscreen turns the phone, and a page listener that registers
    // again on the new window size (the cover flight's, CoverFlightHost after this player in the layout) came before this
    // one: Back went to the page behind the player. So this
    // listener registers after everything of the commit that turned it (and again on each turn); menus and sheets opened
    // later still answer first, and an open one is passed on here.
    // The cast sheet has no Back of its own in the box either: after a turn the page behind it answered
    const onBack = React.useEffectEvent(() => {
        if (cast.open) {
            cast.setOpen(false)
            return true
        }
        return movePlace({ kind: "back", overlayOpen: menuOpen })
    })
    const takesBack = fullscreen || cast.open
    // while a menu, sheet or panel is open the bars stay; once it closes their 5 s start again
    const overlayOpen = menuOpen || cast.open
    const hideAfterOverlay = React.useEffectEvent(() => {
        if (bars.get()) scheduleHide()
    })
    React.useEffect(() => {
        overlayOpenRef.current = overlayOpen
        if (!overlayOpen) hideAfterOverlay()
    }, [overlayOpen, overlayOpenRef])
    React.useEffect(() => {
        if (!takesBack) return
        let sub: { remove: () => void } | null = null
        const timer = setTimeout(() => {
            sub = BackHandler.addEventListener("hardwareBackPress", () => onBack())
        }, 0)
        return () => {
            clearTimeout(timer)
            sub?.remove()
        }
    }, [takesBack, window.width, window.height])

}

import { useLatestFunction } from "@/lib/helpers/debug"
import { boxShownScroll } from "@/features/player/logic/player-chrome"
import { boxScroll, playerBoxSlotAtom } from "@/features/player/player-box"
import { useStore } from "jotai"
import React from "react"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/**
 * An episode picked far down the list plays in the box above it, out of sight: the returned function brings the box into
 * view, at once or as soon as the player has taken it.
 */
export function useShowPlayerBox(owner: string) {
    const store = useStore()
    const top = useSafeAreaInsets().top
    const wanted = React.useRef(false)
    const show = useLatestFunction(() => {
        const slot = store.get(playerBoxSlotAtom)
        if (!wanted.current || slot?.owner !== owner) return
        wanted.current = false
        const y = boxShownScroll(slot.geometry, boxScroll.get(), top)
        if (y !== null) slot.scroller.jump(y)
    })
    React.useEffect(() => store.sub(playerBoxSlotAtom, show), [store, show])
    return React.useCallback(() => {
        wanted.current = true
        show()
    }, [show])
}

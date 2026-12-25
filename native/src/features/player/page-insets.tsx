import { useIsTabletScreen } from "@/lib/device/use-tablet-ui"
import { useAtomValue } from "jotai"
import React from "react"
import { type EdgeInsets, type Rect, SafeAreaFrameContext, SafeAreaInsetsContext, useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context"
import { useRealWindow } from "./logic/page-window"
import { playerBoxLiveAtom } from "./player-box"
import { playerFullscreenAtom, playerLeavingAtom } from "./logic/player.atoms"

/** The bars and the window come back a moment after the player is gone */
const INSETS_SETTLE_MS = 500

const RealInsetsContext = React.createContext<EdgeInsets | null>(null)

function sameInsets(a: EdgeInsets, b: EdgeInsets) {
    return a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right
}

function sameFrame(a: Rect, b: Rect) {
    return a.width === b.width && a.height === b.height && a.x === b.x && a.y === b.y
}

/**
 * The insets of the pages and the frame around them. Under a phone's fullscreen player they keep the ones from before it,
 * as they keep their window (page-window.ts): the turn and the bars changed them two times each way, and every opened page
 * rendered anew for it. The player has the real ones (RealInsets).
 */
export function PageInsets({ children }: { children: React.ReactNode }) {
    const insets = useSafeAreaInsets()
    const frame = useSafeAreaFrame()
    const window = useRealWindow()
    const isTablet = useIsTabletScreen()
    const fullscreen = useAtomValue(playerFullscreenAtom)
    const leaving = useAtomValue(playerLeavingAtom)
    const boxShown = useAtomValue(playerBoxLiveAtom)
    // a phone turned by hand reports its insets before the player is fullscreen
    const turning = boxShown && frame.width > frame.height && window.width <= window.height
    const covered = !isTablet && (fullscreen || leaving || turning)
    const [settling, setSettling] = React.useState(false)
    if (covered && !settling) setSettling(true)
    React.useEffect(() => {
        if (covered || !settling) return
        const timer = setTimeout(() => setSettling(false), INSETS_SETTLE_MS)
        return () => clearTimeout(timer)
    }, [covered, settling])
    const [page, setPage] = React.useState({ insets, frame })
    // a page that stood sideways before the fullscreen (over the mini player) takes the upright ones at once
    const turned = frame.width > frame.height !== page.frame.width > page.frame.height
    if (!covered && (!settling || turned) && !(sameFrame(page.frame, frame) && sameInsets(page.insets, insets))) {
        setPage({ insets: sameInsets(page.insets, insets) ? page.insets : insets, frame: sameFrame(page.frame, frame) ? page.frame : frame })
    }
    return (
        <RealInsetsContext.Provider value={insets}>
            <SafeAreaFrameContext.Provider value={page.frame}>
                <SafeAreaInsetsContext.Provider value={page.insets}>{children}</SafeAreaInsetsContext.Provider>
            </SafeAreaFrameContext.Provider>
        </RealInsetsContext.Provider>
    )
}

/** The insets as they are, for the player inside PageInsets */
export function RealInsets({ children }: { children: React.ReactNode }) {
    return <SafeAreaInsetsContext.Provider value={React.use(RealInsetsContext)}>{children}</SafeAreaInsetsContext.Provider>
}

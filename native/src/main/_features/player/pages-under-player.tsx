import { glassBlurTarget } from "@/components/ui/glass/glass-surface"
import { showNavigationBarAtom, showStatusBarAtom } from "@/lib/status-bar-setting"
import { applySystemBars, systemBarsHidden } from "@/lib/system-bars"
import { useIsTabletScreen } from "@/lib/use-tablet-ui"
import { LibraryStatus } from "@/main/_features/anime-library/_containers/library-status"
import { BlurTargetView } from "expo-blur"
import { useAtomValue } from "jotai"
import React from "react"
import { type LayoutChangeEvent, View } from "react-native"
import { LiquidGlassHost } from "../../../../modules/liquid-glass"
import { NativePlayer } from "./native-player"
import { RealInsets } from "./page-insets"
import { holdPageWindow, useRealWindow } from "./page-window"
import { player_boxLiveAtom } from "./player-box"
import { pagesHiddenUnderPlayer, turnsIntoFull } from "./player-chrome"
import { player_fullscreenAtom, player_leavingAtom } from "./player.atoms"

/** The pages' room. Holding them changes these values and removes none: a width taken away again stayed on this native view,
 * so after fullscreen a turned tablet cut the pages off (PC1) */
const PAGES_FREE = { flexGrow: 1, flexShrink: 1, flexBasis: 0, height: "100%", overflow: "visible" } as const

/**
 * The holders of the pages and the bar, with the one player between them. What the player and its turn change about them is
 * read here and not in the main frame: that renders the navigator with every opened page, which kept the way out of
 * fullscreen black for half a second. `children`, `rail` and `bar` come from the frame and stay the same elements for the
 * turn, so React skips them.
 */
export function PagesUnderPlayer({ ground, blurSource, rail, liquid, bar, barLayer, children }: {
    ground: string | undefined
    /** the pages are what the glass blurs */
    blurSource: boolean
    /** the tablet's rail beside the pages */
    rail: React.ReactNode
    liquid: Omit<React.ComponentProps<typeof LiquidGlassHost>, "children" | "style">
    /** the phone's bar over the pages and the small player */
    bar: React.ReactNode
    /** a plain bar can draw from a hardware layer */
    barLayer: boolean
    children: React.ReactNode
}) {
    const { width: windowWidth, height: windowHeight } = useRealWindow()
    // the fullscreen player covers the pages: they keep their last size (held, clipped) until the phone is upright again,
    // so nothing of theirs lays out, mounts or loads anew for the turn; a hold that outlives fullscreen (the window stays
    // landscape) lets go after a moment
    const playerHolds = useAtomValue(player_fullscreenAtom)
    // on its way out the player's cover stays while the pages come back beneath it
    const playerLeaving = useAtomValue(player_leavingAtom)
    // a phone turned with the box shown is fullscreen from its first sideways render on (player-chrome turnsIntoFull)
    const boxShown = useAtomValue(player_boxLiveAtom)
    const isTablet = useIsTabletScreen()
    const sideways = windowWidth > windowHeight
    const [wasSideways, setWasSideways] = React.useState(sideways)
    React.useEffect(() => {
        // a frame later: by then the player itself says it is fullscreen
        const frame = requestAnimationFrame(() => setWasSideways(sideways))
        return () => cancelAnimationFrame(frame)
    }, [sideways])
    const playerFullscreen = playerHolds || (boxShown && turnsIntoFull("box", isTablet, sideways, wasSideways))
    const playerCovers = playerFullscreen || playerLeaving
    const [pagesHidden, setPagesHidden] = React.useState(false)
    const hidePages = pagesHiddenUnderPlayer(pagesHidden, playerFullscreen && !playerLeaving, windowWidth, windowHeight)
    if (hidePages !== pagesHidden) setPagesHidden(hidePages)
    const [pagesSize, setPagesSize] = React.useState<{ width: number, height: number } | null>(null)
    const onPagesLayout = React.useCallback((e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout
        setPagesSize(old => old && old.width === width && old.height === height ? old : { width, height })
    }, [])
    React.useEffect(() => {
        if (playerCovers || !pagesHidden) return
        const timer = setTimeout(() => setPagesHidden(false), 1500)
        return () => clearTimeout(timer)
    }, [playerCovers, pagesHidden])
    // so they hear nothing of the turn either: all opened pages rendering anew held the way back up by more than a second
    // (page-window.ts, page-insets.tsx). A window that is wide without the player's fullscreen is theirs again
    const pagesHeld = !isTablet && (playerCovers || hidePages || (boxShown && !sideways))
    React.useLayoutEffect(() => holdPageWindow(pagesHeld), [pagesHeld])
    React.useLayoutEffect(() => () => holdPageWindow(false), [])
    // the root's bars listen to the held window (useKeepSystemBarsHidden), a turn can bring a bar back
    const bars = systemBarsHidden(useAtomValue(showStatusBarAtom), useAtomValue(showNavigationBarAtom), playerHolds)
    const keepBars = React.useEffectEvent(() => applySystemBars({ statusBar: bars.statusBar, navigationBar: bars.navigationBar }))
    React.useEffect(() => keepBars(), [sideways])
    // PL5 1: Android draws every view under the fullscreen player each frame, so the bars' fade redrew the whole page
    // (its icon paths) under the video. Once the player has settled full, the pages and rail are not drawn (opacity 0
    // skips them); they come back with the first step out of fullscreen
    const [pagesCovered, setPagesCovered] = React.useState(false)
    React.useEffect(() => {
        if (!playerFullscreen) return
        const timer = setTimeout(() => setPagesCovered(true), 500)
        return () => {
            clearTimeout(timer)
            setPagesCovered(false)
        }
    }, [playerFullscreen])
    const pagesUnseen = playerFullscreen && pagesCovered && !playerLeaving
    // PL5 1: with the player in its box on the page, the page (and a plain bar) draw from a hardware layer, so a frame
    // of the bars' fade composites them as one picture instead of redrawing them
    const boxLive = boxShown && !playerFullscreen
    return (
        <>
            <View className="flex-1 flex-row bg-background" renderToHardwareTextureAndroid={boxLive}
                style={[ground ? { backgroundImage: ground } : undefined, pagesUnseen ? { opacity: 0 } : undefined]}>
                {rail}
                <BlurTargetView ref={blurSource ? glassBlurTarget : undefined} onLayout={hidePages ? undefined : onPagesLayout}
                    style={hidePages && pagesSize ? { ...PAGES_FREE, flexGrow: 0, flexShrink: 0, flexBasis: pagesSize.width, height: pagesSize.height, overflow: "hidden" } : PAGES_FREE}>
                    <LiquidGlassHost {...liquid} active={liquid.active && !playerFullscreen} style={{ flex: 1 }}>
                        {children}
                    </LiquidGlassHost>
                </BlurTargetView>
            </View>
            {/* The one player (E3, r22): full over everything (its own z-order), else the box on its anime page or the mini
                player – both under the bar, menu and sheets that follow */}
            <RealInsets><NativePlayer /></RealInsets>
            <LibraryStatus />
            {/* the fullscreen player's picture lies over the bar by elevation only, yet the S22 drew the bar over the video
                (4.5.0); under fullscreen the bar is not drawn at all. The holder always exists, so only its opacity changes
                (no view moves, nothing lays out) */}
            {bar && <View collapsable={false} pointerEvents="box-none" renderToHardwareTextureAndroid={boxLive && barLayer}
                style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, opacity: playerCovers ? 0 : 1 }}>
                {bar}
            </View>}
        </>
    )
}

import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import React from "react"
import { BackHandler, Pressable, StyleSheet, View } from "react-native"
import Animated, { Easing, Keyframe, ReduceMotion } from "react-native-reanimated"
import { useKeyboardHeight } from "@/components/ui/core/use-keyboard-height"
import { useIsTabletScreen } from "@/lib/device/use-tablet-ui"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useRealWindow } from "./logic/page-window"
import { menuWindow, WINDOW_PAD } from "./logic/player-window-layout"
import type { PlayerMenuProps, PlayerMenuPage, MenuPageProps } from "./menu/menu-props"
import { MenuRoom } from "./menu/menu-rows"
import { LanguagesWindow } from "./menu/languages-page"
import { MainPage } from "./menu/main-page"
import { QualityPage } from "./menu/quality-page"
import { SpeedPage } from "./menu/speed-page"
import { FitPage } from "./menu/fit-page"
import { BoostPage } from "./menu/boost-page"
import { SleepPage } from "./menu/sleep-page"
import { ExternalPage } from "./menu/external-page"
import { AdvancedPage } from "./menu/advanced-page"

// Portrait rises from the bottom edge, landscape grows out of the tapped button; closing is quicker and settles back only a little.
const portraitIn = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 32 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: Easing.bezier(0.32, 0.72, 0, 1) },
}).duration(240).reduceMotion(ReduceMotion.System)

const portraitOut = new Keyframe({
    0: { opacity: 1, transform: [{ translateY: 0 }] },
    100: { opacity: 0, transform: [{ translateY: 24 }], easing: Easing.bezier(0.32, 0.72, 0, 1) },
}).duration(160).reduceMotion(ReduceMotion.System)

const popIn = new Keyframe({
    0: { opacity: 0, transform: [{ scale: 0.94 }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
}).duration(200).reduceMotion(ReduceMotion.System)

const popOut = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: 0.97 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
}).duration(140).reduceMotion(ReduceMotion.System)

/* pages: the first page comes in from the left, the deeper ones from the right */
const pageFromLeft = new Keyframe({ 0: { opacity: 0, transform: [{ translateX: -10 }] }, 100: { opacity: 1, transform: [{ translateX: 0 }] } })
    .duration(150).reduceMotion(ReduceMotion.System)

const pageFromRight = new Keyframe({ 0: { opacity: 0, transform: [{ translateX: 10 }] }, 100: { opacity: 1, transform: [{ translateX: 0 }] } })
    .duration(150).reduceMotion(ReduceMotion.System)

/*
 * The player's two windows, "Subtitles & audio" and "Settings", made of the same blocks: rows on cards, chips, steppers. No
 * backdrop, so the picture and its subtitle stay to be seen; a tap beside it, the X or Back closes (Back in a choice first
 * goes back to the settings). Landscape and tablet: one area at the top (player-window-layout menuWindow); portrait: a
 * sheet at the bottom edge.
 */
export function PlayerMenu(props: PlayerMenuProps) {
    const colors = useThemeColors()
    const { open, onOpenChange, onPageChange, anchor, page } = props
    // the page the menu was opened on: it has nothing above it
    const [entry, setEntry] = React.useState<PlayerMenuPage | null>(null)
    // the subtitle's look opens with its button, anew each time the menu is opened
    const [lookOpen, setLookOpen] = React.useState(false)
    if (open && !entry) {
        setEntry(page)
        setLookOpen(false)
    }
    if (!open && entry) setEntry(null)
    const canGoBack = page !== "main" && page !== (entry ?? page)
    const t = useTr()
    const windowSize = useRealWindow()
    // the size the menu really has: the window's dimensions can still be the portrait ones right after the turn into
    // landscape fullscreen, which docked a portrait sheet taller than the screen (title and Playback above the top)
    const [measured, setMeasured] = React.useState<{ width: number, height: number } | null>(null)
    const window = measured ?? windowSize
    const insets = useSafeAreaInsets()
    // a text field (skip patterns, blacklist) lifts the menu onto the open keyboard
    const keyboard = useKeyboardHeight()
    const landscape = window.width > window.height
    const isTablet = useIsTabletScreen()

    const close = React.useCallback(() => {
        onOpenChange(false)
    }, [onOpenChange])
    const back = React.useCallback(() => {
        if (canGoBack) onPageChange("main")
        else close()
    }, [canGoBack, onPageChange, close])

    // Back steps one page up before it closes. A turn of the device lets the page behind register its own
    // listeners again, and the newest answers first: this one registers after them, as the player's does (player-screen)
    React.useEffect(() => {
        if (!open) return
        let sub: { remove: () => void } | null = null
        const timer = setTimeout(() => {
            sub = BackHandler.addEventListener("hardwareBackPress", () => {
                back()
                return true
            })
        }, 0)
        return () => {
            clearTimeout(timer)
            sub?.remove()
        }
    }, [open, back, windowSize.width, windowSize.height])

    const still = useMotionMode() === "reduced"
    const area = menuWindow({
        screen: window, insets, isTablet, keyboard, languages: page === "languages", look: lookOpen, fontScale: windowSize.fontScale,
        // "More" is the longest column: another player and Advanced are always there
        rows: 2 + [props.onPictureInPicture, props.onCast, props.onSave, props.onKeep].filter(Boolean).length,
    })
    const padTop = area.kind === "sheet" ? 8 : 4
    const padBottom = landscape ? 8 : keyboard ? 12 : Math.max(12, insets.bottom)
    const { left, top, width, height } = area
    const originX = anchor ? Math.min(width, Math.max(0, anchor.x + anchor.width / 2 - left)) : width / 2

    return (
        <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={e => {
            const { width: w, height: h } = e.nativeEvent.layout
            if (w > 0 && h > 0 && (w !== measured?.width || h !== measured?.height)) setMeasured({ width: w, height: h })
        }}>
            {open && (
                <Pressable accessibilityLabel={t("Close", "Schließen")} onPress={close} style={StyleSheet.absoluteFill} />
            )}
            {open && (
                <Animated.View
                    entering={still ? undefined : landscape ? popIn : portraitIn}
                    exiting={still ? undefined : landscape ? popOut : portraitOut}
                    style={[
                        landscape
                            ? { position: "absolute", top, left, width, borderRadius: 20, transformOrigin: `${originX}px 0px` }
                            : { position: "absolute", left: 0, right: 0, bottom: keyboard, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
                        // the window keeps its size from page to page; a sheet is as high as its page, up to its limit
                        landscape || page === "languages" ? { height } : null,
                        { backgroundColor: colors.smSurface, paddingHorizontal: WINDOW_PAD, paddingTop: padTop, paddingBottom: padBottom, elevation: 16 },
                    ]}
                >
                    {/* each page brings its own scroll area under its head (MenuScroll): a page opens at its top with its
                        title and Back in view, never at the scroll position of the page before */}
                    <MenuRoom value={height - padTop - padBottom}>
                        <Animated.View key={page} entering={still ? undefined : page === "main" ? pageFromLeft : pageFromRight}>
                            {page === "languages"
                                ? <LanguagesWindow {...props} close={close} area={area} lookOpen={lookOpen} onLook={setLookOpen} still={still} />
                                : <MenuPage {...props} back={canGoBack ? back : undefined} close={close} wide={area.kind === "wide"} width={width} />}
                        </Animated.View>
                    </MenuRoom>
                </Animated.View>
            )}
        </View>
    )
}

/** Shows the page's own component. */
function MenuPage(props: MenuPageProps) {
    switch (props.page) {
        case "main": return <MainPage {...props} />
        case "quality": return <QualityPage {...props} />
        case "speed": return <SpeedPage {...props} />
        case "fit": return <FitPage {...props} />
        case "boost": return <BoostPage {...props} />
        case "sleep": return <SleepPage {...props} />
        case "external": return <ExternalPage {...props} />
        case "advanced": return <AdvancedPage {...props} />
        default: return null
    }
}

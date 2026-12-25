import React from "react"
import { ScrollView } from "react-native"
import { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { DISTANCE, DRAWER_EASE, DURATION, LIQUID, MOTION_EASE_OUT, PHONE_EASE, SCALE, SHEET_EASE_IN, SHEET_EASE_OUT, type SheetMotion } from "@/lib/theme/motion"

/** The panel's unfold and fold, as menuIn/menuOut (animations.ts) did on mount and unmount */
const MENU_OUT_MS = 160
/** the sheet's rows start at this share of its progress, so the liquid glass (it leads, LiquidGlassView GLASS_LEAD) is under them first and still under them as they go */
const SHEET_ROWS_LAG = 0.12
/** leaving, the rows reach 0 at this share of the progress (the glass stays full down to 0.35) */
const SHEET_ROWS_OUT_END = 0.5
const MENU_PREBUILD_MS = 2500
const MENU_RISE = DISTANCE.menuRise
const MENU_ENTER_SCALE = SCALE.menuEnter
const menuEase = { tablet: Easing.bezier(...DRAWER_EASE), phone: Easing.bezier(...PHONE_EASE), out: Easing.bezier(...MOTION_EASE_OUT),
    sheetIn: Easing.bezier(...SHEET_EASE_IN), sheetOut: Easing.bezier(...SHEET_EASE_OUT) }

/** `sheet` (part "more" New): grows from the More button and leaves as a whole (sheetMotion), the glass in step */
export function useMenuPanelMotion(open: boolean, rail: boolean, sheet?: SheetMotion) {
    // built once the app has settled (or at the first open), then only shown and hidden
    const [built, setBuilt] = React.useState(open)
    if (open && !built) setBuilt(true)
    React.useEffect(() => {
        const timer = setTimeout(() => setBuilt(true), MENU_PREBUILD_MS)
        return () => clearTimeout(timer)
    }, [])
    const shown = useSharedValue(open ? 1 : 0)
    const motion = useMotionMode()
    const leaving = useSharedValue(false)
    const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    // the state the last move ended in; while it differs from `open` the panel moves (and is one GPU layer)
    const [settled, setSettled] = React.useState(open)
    React.useEffect(() => {
        const curveMs = sheet ? (open ? sheet.inMs : sheet.outMs) : open ? (rail ? DURATION.menuInTablet : DURATION.menuInPhone) : MENU_OUT_MS
        // Liquid: the panel opens on a spring; Reduced (the app's setting too) at once
        const spring = !sheet && motion === "liquid" && open
        const ms = spring ? LIQUID.panel.duration : curveMs
        // every open starts at the profile head, as the panel built anew did
        if (open) scrollRef.current?.scrollTo({ y: 0, animated: false })
        leaving.value = !open
        const reduceMotion = motion === "reduced" ? ReduceMotion.Always : ReduceMotion.System
        // the sheet keeps its short fade under Reduced (sheetMotion), so the glass drawn natively fades with it
        shown.value = sheet
            ? withTiming(open ? 1 : 0, { duration: ms, easing: open ? menuEase.sheetIn : menuEase.sheetOut, reduceMotion: ReduceMotion.Never })
            : spring
            ? withSpring(1, { ...LIQUID.panel, reduceMotion })
            : withTiming(open ? 1 : 0, { duration: ms, easing: open ? (rail ? menuEase.tablet : menuEase.phone) : menuEase.out, reduceMotion })
        const timer = setTimeout(() => setSettled(open), ms + 32)
        return () => clearTimeout(timer)
    }, [open, rail, shown, leaving, motion, sheet])
    const sheetIn = sheet?.scaleIn ?? 1
    const sheetOut = sheet?.scaleOut ?? 1
    const panelMotion = useAnimatedStyle(() => {
        const rest = 1 - shown.value
        if (sheet) return {
            // leaving, the rows are gone by half way, while the glass (GLASS_OUT_HOLD) still stands full: no ghost text
            opacity: leaving.value
                ? Math.min(1, Math.max(0, (shown.value - SHEET_ROWS_OUT_END) / (1 - SHEET_ROWS_OUT_END)))
                : Math.min(1, Math.max(0, (shown.value - SHEET_ROWS_LAG) / (1 - SHEET_ROWS_LAG))),
            transform: [{ scale: leaving.value ? 1 - (1 - sheetOut) * rest : 1 - (1 - sheetIn) * rest }],
        }
        return {
            opacity: shown.value,
            transform: leaving.value
                ? [{ translateY: 8 * rest }, { scale: 1 - 0.02 * rest }]
                : [{ translateY: MENU_RISE * rest }, { scale: 1 - (1 - MENU_ENTER_SCALE) * rest }],
        }
    })
    // the layer is let go only once the panel stands open: kept while it is closed, it is there before the open's first frame
    // (allocated at the prebuild, not on the tap: S22 atrace, allocateImageMemory 16 ms in the open's first frame)
    return { scrollRef, panelMotion, built, layer: !open || open !== settled, shown }
}

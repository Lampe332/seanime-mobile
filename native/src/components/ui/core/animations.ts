import { BAR_GROW, barGrowDelay, DISTANCE, DRAWER_EASE, DURATION, LIQUID, MOTION_EASE_OUT, type MotionModeName, PHONE_EASE, SCALE } from "@/lib/motion"
import {
    Easing,
    type EntryAnimationsValues,
    type ExitAnimationsValues,
    FadeIn,
    FadeOut,
    Keyframe,
    type LayoutAnimation,
    ReduceMotion,
    type SharedValue,
    withSpring,
    withTiming,
} from "react-native-reanimated"

/*
 * Enter/exit animations of the overlay building blocks, with the web app's values (lib/motion.ts). Opacity and transform
 * only. Every one follows the system's reduced-motion setting (ReduceMotion.System: they end at once).
 */
const phoneEase = Easing.bezier(...PHONE_EASE)
const outEase = Easing.bezier(...MOTION_EASE_OUT)
const drawerEase = Easing.bezier(...DRAWER_EASE)

/** The dimmed backdrop under sheets and dialogs */
export const scrimIn = FadeIn.duration(DURATION.revealFade).reduceMotion(ReduceMotion.System)
export const scrimOut = FadeOut.duration(DURATION.popoverOut + 40).reduceMotion(ReduceMotion.System)

/** Phone bottom sheet: rises 2rem from the bottom edge on the phone curve in 320 ms (motion.css), leaves quicker (160 ms) */
export const sheetInPhone = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 32 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: phoneEase },
}).duration(DURATION.sheetPhone).reduceMotion(ReduceMotion.System)

export const sheetOutPhone = new Keyframe({
    0: { opacity: 1, transform: [{ translateY: 0 }] },
    100: { opacity: 0, transform: [{ translateY: 24 }], easing: outEase },
}).duration(160).reduceMotion(ReduceMotion.System)

/** Tablet side sheet: 2rem in from the right edge on the drawer curve in 260 ms (tablet.css), out in 170 ms */
export const sheetInSide = new Keyframe({
    0: { opacity: 0, transform: [{ translateX: 32 }] },
    100: { opacity: 1, transform: [{ translateX: 0 }], easing: drawerEase },
}).duration(260).reduceMotion(ReduceMotion.System)

export const sheetOutSide = new Keyframe({
    0: { opacity: 1, transform: [{ translateX: 0 }] },
    100: { opacity: 0, transform: [{ translateX: 32 }], easing: outEase },
}).duration(170).reduceMotion(ReduceMotion.System)

/** Liquid sheet (package 6): rises (phone) or slides in (tablet side sheet) on a spring and fades in quickly */
function liquidSheetIn(side: boolean) {
    return (_values: EntryAnimationsValues): LayoutAnimation => {
        "worklet"
        const spring = { ...LIQUID.sheet, reduceMotion: ReduceMotion.System }
        const fade = { duration: DURATION.revealFade, easing: outEase, reduceMotion: ReduceMotion.System }
        return side
            ? { initialValues: { opacity: 0, transform: [{ translateX: LIQUID.sheetRise }] }, animations: { opacity: withTiming(1, fade), transform: [{ translateX: withSpring(0, spring) }] } }
            : { initialValues: { opacity: 0, transform: [{ translateY: LIQUID.sheetRise }] }, animations: { opacity: withTiming(1, fade), transform: [{ translateY: withSpring(0, spring) }] } }
    }
}
const sheetInLiquidPhone = liquidSheetIn(false)
const sheetInLiquidSide = liquidSheetIn(true)
const fadeOnlyIn = FadeIn.duration(DURATION.revealFade).reduceMotion(ReduceMotion.System)

/** A sheet's way in and out in each motion mode: Liquid on a spring, Standard on the curves above, Reduced a fade only */
export function sheetMotion(mode: MotionModeName, side: boolean) {
    if (mode === "reduced") return { entering: fadeOnlyIn, exiting: scrimOut, layerMs: DURATION.revealFade }
    if (mode === "liquid") return { entering: side ? sheetInLiquidSide : sheetInLiquidPhone, exiting: side ? sheetOutSide : sheetOutPhone, layerMs: LIQUID.sheet.duration }
    return { entering: side ? sheetInSide : sheetInPhone, exiting: side ? sheetOutSide : sheetOutPhone, layerMs: side ? 260 : DURATION.sheetPhone }
}

/** Dialog: zooms in from 95 % with a fade (the modal's zoom-in-95, 200 ms) */
export const dialogIn = new Keyframe({
    0: { opacity: 0, transform: [{ scale: SCALE.popoverEnter }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: outEase },
}).duration(200).reduceMotion(ReduceMotion.System)

export const dialogOut = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: SCALE.popoverEnter }], easing: outEase },
}).duration(160).reduceMotion(ReduceMotion.System)

/** A phone's long-press menu, docked above the bar: rises 1rem in 220 ms on the sheet curve (mobile-surface.css `[data-phone-menu]`) */
export const actionSheetIn = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 16 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: phoneEase },
}).duration(220).reduceMotion(ReduceMotion.System)

/** The same on a tablet, on the sheet curve of `[data-phone-menu]` itself (motion.css slows only phones) */
export const actionSheetInTablet = new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 16 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: drawerEase },
}).duration(220).reduceMotion(ReduceMotion.System)

/** Popovers and menus open out of what was tapped from 95 % in 180 ms and settle back to 97 % in 120 ms (mobile-surface.css) */
export const popoverIn = new Keyframe({
    0: { opacity: 0, transform: [{ scale: SCALE.popoverEnter }] },
    100: { opacity: 1, transform: [{ scale: 1 }], easing: outEase },
}).duration(DURATION.popoverIn).reduceMotion(ReduceMotion.System)

export const popoverOut = new Keyframe({
    0: { opacity: 1, transform: [{ scale: 1 }] },
    100: { opacity: 0, transform: [{ scale: SCALE.popoverExit }], easing: outEase },
}).duration(DURATION.popoverOut).reduceMotion(ReduceMotion.System)

/** The bar's menu panel unfolds from the menu button: 18dp below and 94 % (UIBottomNav.kt seanime-menu-in) */
export function menuIn(isTablet: boolean) {
    return new Keyframe({
        0: { opacity: 0, transform: [{ translateY: DISTANCE.menuRise }, { scale: SCALE.menuEnter }] },
        100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: isTablet ? drawerEase : phoneEase },
    }).duration(isTablet ? DURATION.menuInTablet : DURATION.menuInPhone).reduceMotion(ReduceMotion.System)
}

export const menuOut = new Keyframe({
    0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
    100: { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.98 }], easing: outEase },
}).duration(160).reduceMotion(ReduceMotion.System)

/*
 * A toast moves like sonner 2.0.7's (styles.css): it comes down from one toast height above (up from below at the
 * bottom) and fades in with the CSS transition `transform 400ms, opacity 400ms` (timing `ease`). Removed, the front one
 * runs the same way back, but it
 * is taken away after 200 ms (TIME_BEFORE_UNMOUNT), about 80% of the way; one behind the front fades in 200 ms and
 * sinks 40% of its height (500 ms) until then.
 */
const sonnerEase = Easing.bezier(0.25, 0.1, 0.25, 1)
const TOAST_MOVE = { duration: 400, easing: sonnerEase, reduceMotion: ReduceMotion.System }
const TOAST_GONE = 200

/** -1 for the phone's toasts at the top (they come from above), 1 for the tablet's at the bottom (from below) */
function toastSide(edge: "top" | "bottom") {
    "worklet"
    return edge === "top" ? -1 : 1
}

function toastEntry(values: EntryAnimationsValues, edge: "top" | "bottom"): LayoutAnimation {
    "worklet"
    return {
        initialValues: { opacity: 0, transform: [{ translateY: toastSide(edge) * values.targetHeight }] },
        animations: { opacity: withTiming(1, TOAST_MOVE), transform: [{ translateY: withTiming(0, TOAST_MOVE) }] },
    }
}

export function toastIn(values: EntryAnimationsValues): LayoutAnimation {
    "worklet"
    return toastEntry(values, "top")
}

/** The tablet's toasts at the bottom right: the same move, up from one toast height below */
export function toastInFromBottom(values: EntryAnimationsValues): LayoutAnimation {
    "worklet"
    return toastEntry(values, "bottom")
}

/** Liquid toast (package 6): the same way in as sonner's, the move on a spring */
function liquidToastEntry(values: EntryAnimationsValues, edge: "top" | "bottom"): LayoutAnimation {
    "worklet"
    return {
        initialValues: { opacity: 0, transform: [{ translateY: toastSide(edge) * values.targetHeight }] },
        animations: { opacity: withTiming(1, TOAST_MOVE), transform: [{ translateY: withSpring(0, { ...LIQUID.toast, reduceMotion: ReduceMotion.System }) }] },
    }
}

/** A toast's way in for each motion mode and edge; Reduced only fades */
export function toastInFor(mode: MotionModeName, edge: "top" | "bottom") {
    if (mode === "reduced") return fadeOnlyIn
    if (mode === "liquid") return edge === "top"
        ? (values: EntryAnimationsValues): LayoutAnimation => {
            "worklet"
            return liquidToastEntry(values, "top")
        }
        : (values: EntryAnimationsValues): LayoutAnimation => {
            "worklet"
            return liquidToastEntry(values, "bottom")
        }
    return edge === "top" ? toastIn : toastInFromBottom
}

/** `front` tells at removal whether the toast was the one in front of the stack; `edge` which edge the toasts sit at */
export function toastOut(front: SharedValue<boolean>, edge: "top" | "bottom" = "top", reduced = false) {
    return (values: ExitAnimationsValues): LayoutAnimation => {
        "worklet"
        const isFront = front.get()
        // Reduced (the app's setting): fade where it stands
        const side = reduced ? 0 : toastSide(edge)
        const fade = { duration: TOAST_GONE, easing: sonnerEase, reduceMotion: ReduceMotion.System }
        return {
            initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
            animations: isFront
                ? { opacity: withTiming(0.2, fade), transform: [{ translateY: withTiming(side * 0.8 * values.currentHeight, fade) }] }
                // 200 of the 500 ms `ease` towards 40%: about a quarter of its height, further back into the stack
                : { opacity: withTiming(0, fade), transform: [{ translateY: withTiming(-side * 0.25 * values.currentHeight, fade) }] },
        }
    }
}

/** The stack moving when a toast comes or goes (sonner's 400 ms transform/opacity transition) */
export const TOAST_STACK_MOVE = TOAST_MOVE

/** Content replaced in place (a new sort order) rises in 6dp instead of jumping in one frame (usePhoneSwap) */
export function swapIn(isTablet: boolean) {
    return new Keyframe({
        0: { opacity: 0, transform: [{ translateY: SWAP_RISE }] },
        100: { opacity: 1, transform: [{ translateY: 0 }], easing: isTablet ? outEase : phoneEase },
    }).duration(isTablet ? DURATION.swapTablet : DURATION.swapPhone).reduceMotion(ReduceMotion.System)
}

/** How far swapIn rises */
export const SWAP_RISE = 6

/** swapIn's timing for a shared value (0 → 1), when the content stays mounted and only fades in again */
export function swapInTiming(isTablet: boolean) {
    return { duration: isTablet ? DURATION.swapTablet : DURATION.swapPhone, easing: isTablet ? outEase : phoneEase, reduceMotion: ReduceMotion.System }
}

/** A statistics bar grows from its start (m-grow), the first five 30 ms apart; give the bar `transformOrigin: "left"` */
export function barGrow(isTablet: boolean, index: number) {
    const { duration, ease } = isTablet ? BAR_GROW.tablet : BAR_GROW.phone
    return new Keyframe({
        0: { transform: [{ scaleX: 0 }] },
        100: { transform: [{ scaleX: 1 }], easing: Easing.bezier(...ease) },
    }).duration(duration).delay(barGrowDelay(index)).reduceMotion(ReduceMotion.System)
}

/** The next or previous week / month slides in 24dp from its side (usePhoneStep, the calendar); the pager row stays. */
export function stepIn(isTablet: boolean, forward: boolean) {
    const from = forward ? DISTANCE.step : -DISTANCE.step
    return new Keyframe({
        0: { opacity: 0, transform: [{ translateX: from }] },
        100: { opacity: 1, transform: [{ translateX: 0 }], easing: isTablet ? outEase : phoneEase },
    }).duration(isTablet ? DURATION.swapTablet : DURATION.swapPhone).reduceMotion(ReduceMotion.System)
}

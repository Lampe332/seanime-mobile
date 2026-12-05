import { DURATION, LIQUID, MOTION_EASE_OUT, pressMotion, SCALE } from "@/lib/motion"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated"

const PRESS_EASING = Easing.bezier(...MOTION_EASE_OUT)

/**
 * A press gives way (motion.css: `transform: scale(.97)` over 160 ms on the strong ease-out) and springs back the same
 * way. Transform only, so the phone's compositor does it without a new raster. Liquid (package 6): a `glass` button or
 * tab swells to 1.05 in 120 ms instead, and every press springs back (about 0.55 s). Reduced motion: no scale.
 */
export function usePressScale(scale: number = SCALE.press, glass = false) {
    const motion = pressMotion(useMotionMode(), scale, glass)
    const value = useSharedValue(1)
    const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: value.get() }] }))
    const config = { duration: motion.inMs || DURATION.press, easing: PRESS_EASING, reduceMotion: ReduceMotion.System }
    return {
        animatedStyle,
        pressIn: () => {
            if (motion.release === "none") return
            value.set(withTiming(motion.scale, config))
        },
        pressOut: () => {
            if (motion.release === "none") return
            value.set(motion.release === "spring" ? withSpring(1, { ...LIQUID.release, reduceMotion: ReduceMotion.System }) : withTiming(1, config))
        },
    }
}

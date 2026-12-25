import { FAR_RIDGE, NEAR_RIDGE, NIGHT, shootAt } from "@/features/settings/logic/thousand-stars"
import React from "react"
import { StyleSheet, View } from "react-native"
import Animated, { interpolate, type SharedValue, useAnimatedStyle } from "react-native-reanimated"
import Svg, { Path } from "react-native-svg"

// geschrieben nach: eigener Entwurf (Easter Egg "Tausend Lichter")

/*
 * The night behind the lights (thousand-stars.tsx): sky, a warm horizon that gets brighter with the number, two
 * ridges, and once everything stands a shooting star now and then. Only the horizon and the shooting star move.
 */
export const NightSky = React.memo(function NightSky({ glow, clock, width, height, still }: {
    glow: SharedValue<number>, clock: SharedValue<number>, width: number, height: number, still: boolean
}) {
    const horizon = useAnimatedStyle(() => ({ opacity: 0.2 + 0.8 * glow.get() }))
    const ridge = Math.round(Math.min(height * 0.2, 200))
    return <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, { overflow: "hidden", backgroundColor: "#02040d", experimental_backgroundImage: NIGHT.sky }]}>
        <Animated.View style={[{ position: "absolute", left: -width * 0.2, right: -width * 0.2, bottom: 0, height: height * 0.46, experimental_backgroundImage: NIGHT.horizon }, horizon]} />
        {!still && <ShootingStar clock={clock} width={width} height={height} />}
        <View style={{ position: "absolute", left: 0, bottom: 0 }}>
            <Svg width={width} height={ridge} viewBox="0 0 100 40" preserveAspectRatio="none">
                <Path d={FAR_RIDGE} fill={NIGHT.farRidge} />
                <Path d={NEAR_RIDGE} fill={NIGHT.nearRidge} />
            </Svg>
        </View>
    </View>
})

const SHOOT_LENGTH = 130

/** Crosses the upper sky from right to left, the first time shortly after the last star has landed, then every few seconds. */
function ShootingStar({ clock, width, height }: { clock: SharedValue<number>, width: number, height: number }) {
    const travel = Math.min(width * 0.62, 460)
    const style = useAnimatedStyle(() => {
        const v = shootAt(clock.get())
        return {
            opacity: interpolate(v, [0, 0.15, 0.55, 1], [0, 0.9, 0.7, 0]),
            transform: [{ translateX: -travel * v }, { translateY: travel * 0.42 * v }, { rotate: "67.2deg" }, { scaleY: interpolate(v, [0, 0.4, 1], [0.3, 1, 0.6]) }],
        }
    })
    return <Animated.View style={[{
        position: "absolute", left: width * 0.86, top: height * 0.035, width: 2, height: SHOOT_LENGTH, borderRadius: 1,
        transformOrigin: "50% 0%", experimental_backgroundImage: NIGHT.trail,
    }, style]} />
}

import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { Text } from "@/components/ui/text/text"
import type { Translate } from "@/lib/app-language"
import { haptic, playSound } from "@/lib/feedback"
import { enterEase, MOTION_EASE_OUT, POP_EASE } from "@/lib/motion"
import { useThemeColors } from "@/lib/theme/appearance"
import { buildPalette } from "@/lib/theme/palette"
import { STARDUST_ACCENT } from "@/lib/theme/stardust"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import {
    type CrownStar,
    crownStars,
    SPARK_PATH,
    stageEvents,
    stageLayout,
    STARS_TIME,
    thousandDots,
    VIEW,
    wavePath,
} from "@/main/settings/_lib/thousand-stars"
import { Portal } from "@rn-primitives/portal"
import React from "react"
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, {
    cancelAnimation,
    Easing,
    interpolate,
    ReduceMotion,
    type SharedValue,
    useAnimatedStyle,
    useReducedMotion,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Path } from "react-native-svg"

// geschrieben nach: eigener Entwurf (Easter Egg "Tausend Lichter"), Bauart wie sakura-burst.tsx

/*
 * The thanks for 1,000 downloads and 20 stars (20 taps on the version, settings-phone.tsx): 1,000 dots form the number
 * in ten waves, 20 stars fly in above it, then a few words and the Stardust card. Opacity and transform only, all on the
 * UI thread; the dots are ten SVG paths. Unlike the petals the layer takes touches and stays until it is closed. With
 * the system's reduced motion everything starts finished and only the layer fades in.
 */
const easeOut = Easing.bezier(...MOTION_EASE_OUT)
const NBSP = " "

type Counter = number | "peak" | "crowned" | null

export function ThousandStars({ t, firstTime, accentActive, onUseAccent, onClose }: {
    t: Translate
    /** just unlocked: the card says "Unlocked" */
    firstTime: boolean
    /** Stardust is already the accent: "Use it" is off */
    accentActive: boolean
    onUseAccent: () => void
    onClose: () => void
}) {
    const reduceMotion = useReducedMotion()
    const { width, height } = useWindowDimensions()
    const { isTablet } = useTabletLayout()
    const insets = useSafeAreaInsets()
    const [waves] = React.useState(() => thousandDots().map(wavePath))
    const layout = React.useMemo(() => stageLayout(width, height, isTablet), [width, height, isTablet])
    const stars = React.useMemo(() => crownStars(layout, isTablet, height), [layout, isTablet, height])
    const [counter, setCounter] = React.useState<Counter>(reduceMotion ? "crowned" : null)

    // the whole layer: in once, out on closing
    const layer = useSharedValue(0)
    React.useEffect(() => {
        layer.set(withTiming(1, { duration: STARS_TIME.backdrop, easing: easeOut, reduceMotion: ReduceMotion.Never }))
    }, [layer])
    const layerStyle = useAnimatedStyle(() => ({ opacity: layer.get() }))

    const [closing, setClosing] = React.useState(false)
    const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    React.useEffect(() => () => {
        if (closeTimer.current) clearTimeout(closeTimer.current)
    }, [])
    const close = () => {
        if (closing) return
        setClosing(true)
        layer.set(withTiming(0, { duration: STARS_TIME.close, easing: easeOut, reduceMotion: ReduceMotion.Never }))
        closeTimer.current = setTimeout(onClose, STARS_TIME.close)
    }
    useCloseOnBack(!closing, close)

    React.useEffect(() => {
        AccessibilityInfo.announceForAccessibility(firstTime
            ? t("Thank you. Seanime Mobile reached 1,000 downloads and 20 stars on GitHub. You unlocked the Stardust accent color.",
                "Danke. Seanime Mobile hat 1.000 Downloads und 20 Sterne auf GitHub erreicht. Du hast die Akzentfarbe Sternenstaub freigeschaltet.")
            : t("Thank you. Seanime Mobile reached 1,000 downloads and 20 stars on GitHub.",
                "Danke. Seanime Mobile hat 1.000 Downloads und 20 Sterne auf GitHub erreicht."))
    }, [firstTime, t])

    // the JS side: a tick per wave, the sound at the peak; with reduced motion one confirm and the sound only
    React.useEffect(() => {
        const timers = stageEvents(reduceMotion).map(event => setTimeout(() => {
            if (event.kind === "wave") {
                haptic("tick")
                setCounter(event.count)
            }
            else if (event.kind === "peak") {
                haptic("confirm")
                playSound("success")
                setCounter(now => now === "crowned" ? now : "peak")
            }
            else {
                if (!reduceMotion) haptic("long")
                setCounter("crowned")
            }
        }, event.at))
        return () => timers.forEach(clearTimeout)
    }, [reduceMotion])

    const peakText = t("1,000 downloads", "1.000 Downloads")
    const crownedText = t("1,000 downloads · 20 stars", "1.000 Downloads · 20 Sterne")
    const counterText = counter === null ? NBSP
        : counter === "crowned" ? crownedText
        : counter === "peak" || counter >= 1000 ? peakText
        : String(counter)
    const textWidth = Math.max(0, Math.min(360, width - 48 - insets.left - insets.right - (layout.side ? layout.emblemWidth + 24 : 0)))

    return <Portal name="thousand-stars">
        <Animated.View style={[StyleSheet.absoluteFill, layerStyle]} accessibilityViewIsModal importantForAccessibility="yes">
            <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0, 0, 0, 0.92)" }]} />
            <ScrollView style={StyleSheet.absoluteFill} contentContainerStyle={{ flexGrow: 1 }}>
                {/* a tap beside the content closes; the screen reader only offers "Close" */}
                <Pressable accessible={false} onPress={close} style={{
                    flexGrow: 1, justifyContent: "center", alignItems: "center",
                    paddingTop: 24 + insets.top, paddingBottom: 24 + insets.bottom, paddingLeft: 24 + insets.left, paddingRight: 24 + insets.right,
                }}>
                    <View onStartShouldSetResponder={() => true}
                        style={{ flexDirection: layout.side ? "row" : "column", alignItems: "center", gap: 24 }}>
                        <View style={{ alignItems: "center", gap: 8 }}>
                            <Emblem t={t} layout={layout} waves={waves} stars={stars} still={reduceMotion} isTablet={isTablet} />
                            <Text importantForAccessibility={counter === "crowned" ? "auto" : "no"}
                                className="text-sm font-semibold text-brand-300" style={{ fontVariant: ["tabular-nums"] }}>
                                {counterText}
                            </Text>
                        </View>
                        <View style={{ width: textWidth, alignItems: "center", gap: 24 }}>
                            <View style={{ maxWidth: 360, alignItems: "center", gap: 8 }}>
                                <Rise at={STARS_TIME.headline} distance={12} still={reduceMotion} isTablet={isTablet}>
                                    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3}
                                        className="text-center text-[34px] font-bold leading-[40px] text-white">
                                        {t("Thank you.", "Danke.")}
                                    </Text>
                                </Rise>
                                <Rise at={STARS_TIME.body} distance={12} still={reduceMotion} isTablet={isTablet}>
                                    <Text className="text-center text-base leading-[22px] text-gray-300">
                                        {t("1,000 downloads and 20 stars on GitHub. Every dot up there is one download. One of them is yours.",
                                            "1.000 Downloads und 20 Sterne auf GitHub. Jeder Punkt da oben ist ein Download. Einer davon ist deiner.")}
                                    </Text>
                                </Rise>
                            </View>
                            <Rise at={STARS_TIME.card} distance={16} still={reduceMotion} isTablet={isTablet} fill>
                                <StardustCard t={t} firstTime={firstTime} accentActive={accentActive} onUseAccent={onUseAccent} onClose={close} />
                            </Rise>
                        </View>
                    </View>
                </Pressable>
            </ScrollView>
        </Animated.View>
    </Portal>
}

/** The number of dots and the arc of stars above it, one image for the screen reader. */
function Emblem({ t, layout, waves, stars, still, isTablet }: {
    t: Translate
    layout: ReturnType<typeof stageLayout>
    waves: string[]
    stars: CrownStar[]
    still: boolean
    isTablet: boolean
}) {
    const colors = useThemeColors()
    const pulse = useSharedValue(1)
    React.useEffect(() => {
        if (still) return
        const half = STARS_TIME.pulse / 2
        const ease = Easing.bezier(...POP_EASE)
        pulse.set(withDelay(STARS_TIME.peak, withSequence(withTiming(1.05, { duration: half, easing: ease }), withTiming(1, { duration: half, easing: ease }))))
    }, [pulse, still])
    const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }))
    const { emblemWidth, emblemHeight, numberTop, numberHeight } = layout
    return <View accessible accessibilityRole="image" style={{ width: emblemWidth, height: emblemHeight }}
        accessibilityLabel={t("The number 1,000 made of 1,000 dots, with 20 stars above it", "Die Zahl 1.000 aus 1.000 Punkten, darüber 20 Sterne")}>
        <Animated.View style={[{ position: "absolute", left: 0, top: numberTop, width: emblemWidth, height: numberHeight }, pulseStyle]}>
            {waves.map((d, k) => <Wave key={k} index={k} d={d} width={emblemWidth} height={numberHeight} color={colors.brand300} still={still} />)}
        </Animated.View>
        {stars.map((star, i) => <FlyingStar key={i} star={star} still={still} isTablet={isTablet} />)}
    </View>
}

function Wave({ index, d, width, height, color, still }: { index: number, d: string, width: number, height: number, color: string, still: boolean }) {
    const shown = useSharedValue(still ? 1 : 0)
    React.useEffect(() => {
        if (still) return
        shown.set(withDelay(STARS_TIME.waveStart + index * STARS_TIME.waveStep,
            withTiming(1, { duration: STARS_TIME.waveFade, easing: Easing.out(Easing.cubic) })))
    }, [index, shown, still])
    const style = useAnimatedStyle(() => ({ opacity: shown.get() }))
    return <Animated.View style={[StyleSheet.absoluteFill, style]}>
        <Svg width={width} height={height} viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}>
            <Path d={d} stroke={color} strokeWidth={1.5} strokeLinecap="round" fill="none" />
        </Svg>
    </Animated.View>
}

/** Flies in from below, turning, lands on the arc and twinkles from then on. Turning the device only moves its place. */
function FlyingStar({ star, still, isTablet }: { star: CrownStar, still: boolean, isTablet: boolean }) {
    const p = useSharedValue(still ? 1 : 0)
    const tw = useSharedValue(1)
    const { delay, twinkleDelay } = star
    React.useEffect(() => {
        if (still) return
        p.set(withDelay(delay, withTiming(1, { duration: STARS_TIME.starFlight, easing: Easing.bezier(...enterEase(isTablet)) })))
        tw.set(withDelay(delay + STARS_TIME.starFlight + twinkleDelay, withRepeat(withSequence(
            withTiming(0.55, { duration: STARS_TIME.twinkle }), withTiming(1, { duration: STARS_TIME.twinkle })), -1)))
        return () => {
            cancelAnimation(p)
            cancelAnimation(tw)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening: a new layout must not restart the flight
    }, [])
    const { fromX, fromY } = star
    const style = useAnimatedStyle(() => {
        const v = p.get()
        return {
            opacity: interpolate(v, [0, 0.15, 1], [0, 1, 1]) * tw.get(),
            transform: [
                { translateX: (1 - v) * fromX },
                { translateY: (1 - v) * fromY },
                { rotate: `${(1 - v) * -120}deg` },
                { scale: interpolate(v, [0, 0.8, 1], [0.3, 1.15, 1]) },
            ],
        }
    })
    return <Animated.View style={[{ position: "absolute", left: star.x - star.size / 2, top: star.y - star.size / 2, width: star.size, height: star.size }, style]}>
        <Svg width={star.size} height={star.size} viewBox="0 0 24 24">
            <Path d={SPARK_PATH} fill={star.color} />
        </Svg>
    </Animated.View>
}

/** Opacity in and a small rise, at `at` ms; with reduced motion already there. */
function Rise({ at, distance, still, isTablet, fill, children }: {
    at: number
    distance: number
    still: boolean
    isTablet: boolean
    fill?: boolean
    children: React.ReactNode
}) {
    const shown = useSharedValue(still ? 1 : 0)
    React.useEffect(() => {
        if (still) return
        shown.set(withDelay(at, withTiming(1, { duration: STARS_TIME.rise, easing: Easing.bezier(...enterEase(isTablet)) })))
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening, also when the device turns
    }, [])
    const style = useAnimatedStyle(() => riseStyle(shown, distance))
    return <Animated.View style={[fill ? { width: "100%", alignItems: "center" } : undefined, style]}>{children}</Animated.View>
}

function riseStyle(shown: SharedValue<number>, distance: number) {
    "worklet"
    const v = shown.get()
    return { opacity: v, transform: [{ translateY: (1 - v) * distance }] }
}

function StardustCard({ t, firstTime, accentActive, onUseAccent, onClose }: {
    t: Translate
    firstTime: boolean
    accentActive: boolean
    onUseAccent: () => void
    onClose: () => void
}) {
    const swatch = buildPalette(STARDUST_ACCENT, false).swatch
    return <View className="w-full max-w-[360px] gap-3 rounded-surface bg-sm-surface-raised px-5 py-4"
        style={{ borderWidth: 1, borderColor: "rgba(247, 201, 72, 0.5)" }}>
        <View className="flex-row items-center gap-3">
            <View importantForAccessibility="no" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: swatch }} />
            <View className="flex-1 gap-0.5">
                <Text className="text-base font-semibold">
                    {firstTime ? t("Unlocked: Stardust", "Freigeschaltet: Sternenstaub") : t("Stardust", "Sternenstaub")}
                </Text>
                <Text className="text-sm text-gray-400">
                    {firstTime
                        ? t("A secret accent color, only for those who found this.", "Eine geheime Akzentfarbe, nur für alle, die das hier gefunden haben.")
                        : t("Your secret accent color.", "Deine geheime Akzentfarbe.")}
                </Text>
            </View>
        </View>
        <View className="flex-row flex-wrap items-center justify-end gap-2">
            <Pressable accessibilityRole="button" onPress={onClose}
                className="min-h-12 min-w-12 items-center justify-center rounded-full px-3 active:bg-gray-800">
                <Text className="text-sm font-medium text-gray-400">{t("Close", "Schließen")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: accentActive }} disabled={accentActive} onPress={onUseAccent}
                style={accentActive ? { opacity: 0.5 } : undefined}
                className="min-h-12 items-center justify-center rounded-full bg-brand-500 px-5 active:bg-brand-600">
                <Text className="text-sm font-semibold text-white">{accentActive ? t("In use", "Aktiv") : t("Use it", "Verwenden")}</Text>
            </Pressable>
        </View>
    </View>
}

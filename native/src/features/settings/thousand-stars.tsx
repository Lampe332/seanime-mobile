import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { Text } from "@/components/ui/text/text"
import { type Translate, useAppLanguage } from "@/lib/language/app-language"
import { haptic, playSound } from "@/lib/device/feedback"
import { formatNumber } from "@/lib/i18n/format"
import { enterEase, MOTION_EASE_OUT } from "@/lib/theme/motion"
import { buildPalette } from "@/lib/theme/palette"
import { STARDUST_ACCENT } from "@/lib/theme/stardust"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { Emblem } from "@/features/settings/thousand-emblem"
import { NightSky } from "@/features/settings/thousand-sky"
import {
    cardSparks,
    crownStars,
    DOWNLOADS,
    glowSteps,
    lightScatter,
    numberPicture,
    SPARK_PATH,
    stageEvents,
    stageLayout,
    starFlights,
    STARS_TIME,
} from "@/features/settings/logic/thousand-stars"
import { announcement, downloadsText, milestoneText, pictureText, thanksText } from "@/features/settings/logic/thousand-text"
import { Portal } from "@rn-primitives/portal"
import React from "react"
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, {
    cancelAnimation,
    Easing,
    interpolate,
    ReduceMotion,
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
 * The thanks for the downloads and stars (20 taps on the version, settings-phone.tsx): one light per download hangs over a
 * night sky, they gather into the number in ten waves and light it up, the stars crown it (thousand-emblem.tsx,
 * thousand-sky.tsx), then a few words and the Stardust card. Both numbers stand in thousand-stars.ts. Opacity and transform
 * only, all on the UI thread; the counter and the card keep their own state, so the picture renders once. Unlike the petals
 * the layer takes touches and stays until it is closed. With the system's reduced motion everything starts finished and only
 * the layer fades in. The night is the same in the light theme, so the colours here are fixed.
 */
const easeOut = Easing.bezier(...MOTION_EASE_OUT)
const SPARKS = cardSparks()
const NBSP = " "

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
    const layout = React.useMemo(() => stageLayout(width, height, isTablet), [width, height, isTablet])
    const scatter = React.useMemo(() => lightScatter(width, height), [width, height])
    const stars = React.useMemo(() => crownStars(layout), [layout])
    const flights = React.useMemo(() => starFlights(stars, layout, width, height), [stars, layout, width, height])
    const low = height < 720
    const [closing, setClosing] = React.useState(false)

    // the whole layer: in once, out on closing
    const layer = useSharedValue(0)
    React.useEffect(() => {
        layer.set(withTiming(1, { duration: STARS_TIME.backdrop, easing: easeOut, reduceMotion: ReduceMotion.Never }))
    }, [layer])
    const layerStyle = useAnimatedStyle(() => ({ opacity: layer.get() }))

    // how bright the scene is: a step with every wave that lands, full at the peak, then a little calmer
    const glow = useSharedValue(reduceMotion ? 0.85 : 0)
    React.useEffect(() => {
        if (reduceMotion) return
        const [first, ...steps] = glowSteps().map(level => withTiming(level, { duration: STARS_TIME.gatherStep, easing: easeOut }))
        const landed = STARS_TIME.gatherStart + STARS_TIME.waveLand
        glow.set(withSequence(
            withDelay(landed, first!), ...steps,
            withDelay(STARS_TIME.peak - landed - (steps.length + 1) * STARS_TIME.gatherStep, withTiming(1, { duration: 160, easing: easeOut })),
            withTiming(0.85, { duration: STARS_TIME.flash, easing: Easing.inOut(Easing.sin) })))
    }, [glow, reduceMotion])

    // everything that goes on at rest runs on this one clock; closing stops it
    const clock = useSharedValue(0)
    React.useEffect(() => {
        if (reduceMotion || closing) return
        clock.set(withDelay(STARS_TIME.topStart + STARS_TIME.topFlight, withRepeat(withTiming(1, { duration: STARS_TIME.idle, easing: Easing.linear }), -1)))
        return () => cancelAnimation(clock)
    }, [clock, closing, reduceMotion])

    const closeTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)
    React.useEffect(() => () => {
        if (closeTimer.current) clearTimeout(closeTimer.current)
    }, [])
    const close = React.useCallback(() => {
        if (closeTimer.current) return
        setClosing(true)
        layer.set(withTiming(0, { duration: STARS_TIME.close, easing: easeOut, reduceMotion: ReduceMotion.Never }))
        closeTimer.current = setTimeout(onClose, STARS_TIME.close)
    }, [layer, onClose])
    useCloseOnBack(!closing, close)
    // it opens under a finger that still taps (the version seven times): those taps must not close it again
    const [openedAt] = React.useState(() => Date.now())

    React.useEffect(() => {
        AccessibilityInfo.announceForAccessibility(announcement(t, firstTime))
    }, [firstTime, t])

    const textWidth = Math.max(0, Math.min(360, width - 48 - insets.left - insets.right - (layout.side ? layout.emblemWidth + 24 : 0)))

    return <Portal name="thousand-stars">
        <Animated.View style={[StyleSheet.absoluteFill, layerStyle]} accessibilityViewIsModal importantForAccessibility="yes">
            <NightSky glow={glow} clock={clock} width={width} height={height} still={reduceMotion} />
            <ScrollView style={StyleSheet.absoluteFill} contentContainerStyle={{ flexGrow: 1 }}>
                {/* a tap beside the content closes; the screen reader only offers "Close" */}
                <Pressable accessible={false} onPress={() => {
                    if (Date.now() - openedAt > 700) close()
                }} style={{
                    flexGrow: 1, justifyContent: "center", alignItems: "center",
                    paddingTop: (low ? 12 : 24) + insets.top, paddingBottom: (low ? 12 : 24) + insets.bottom, paddingLeft: 24 + insets.left, paddingRight: 24 + insets.right,
                }}>
                    <View onStartShouldSetResponder={() => true}
                        style={{ flexDirection: layout.side ? "row" : "column", alignItems: "center", gap: low && !layout.side ? 14 : 24 }}>
                        <View style={{ alignItems: "center", gap: 8 }}>
                            <Emblem label={pictureText(t)} layout={layout} picture={numberPicture()} scatter={scatter} stars={stars} flights={flights}
                                glow={glow} clock={clock} still={reduceMotion} isTablet={isTablet} />
                            <Counter t={t} still={reduceMotion} closing={closing} />
                        </View>
                        <View style={{ width: textWidth, alignItems: "center", gap: low ? 16 : 24 }}>
                            <View style={{ maxWidth: 360, alignItems: "center", gap: 8 }}>
                                <Rise at={STARS_TIME.headline} distance={12} still={reduceMotion} isTablet={isTablet}>
                                    <Text accessibilityRole="header" maxFontSizeMultiplier={1.3}
                                        className="text-center text-[34px] font-bold leading-[40px]" style={{ color: "#fffaf0" }}>
                                        {t("Thank you.", "Danke.")}
                                    </Text>
                                </Rise>
                                <Rise at={STARS_TIME.body} distance={12} still={reduceMotion} isTablet={isTablet}>
                                    <Text className="text-center text-base leading-[22px]" style={{ color: "#d3d8e8" }}>
                                        {thanksText(t)}
                                    </Text>
                                </Rise>
                            </View>
                            <Rise at={STARS_TIME.card} distance={28} still={reduceMotion} isTablet={isTablet} card>
                                <StardustCard t={t} side={layout.side} low={low} still={reduceMotion} firstTime={firstTime} accentActive={accentActive} onUseAccent={onUseAccent} onClose={close} />
                            </Rise>
                        </View>
                    </View>
                </Pressable>
            </ScrollView>
        </Animated.View>
    </Portal>
}

type Count = number | "peak" | "crowned" | null

/**
 * The line under the number, which counts the waves as they land, and what the JS side does along with it: a tick per wave,
 * the sound at the peak; with reduced motion one confirm and the sound only. Nothing of it happens after closing.
 */
function Counter({ t, still, closing }: { t: Translate, still: boolean, closing: boolean }) {
    const language = useAppLanguage()
    const [count, setCount] = React.useState<Count>(still ? "crowned" : null)
    React.useEffect(() => {
        if (closing) return
        const timers = stageEvents(still).map(event => setTimeout(() => {
            if (event.kind === "wave") {
                haptic("tick")
                setCount(event.count)
            }
            else if (event.kind === "peak") {
                haptic("confirm")
                playSound("success")
                setCount(now => now === "crowned" ? now : "peak")
            }
            else {
                if (!still) haptic("long")
                setCount("crowned")
            }
        }, event.at))
        return () => timers.forEach(clearTimeout)
    }, [closing, still])
    const text = count === null ? NBSP
        : count === "crowned" ? milestoneText(t)
        : count === "peak" || count >= DOWNLOADS ? downloadsText(t)
        : formatNumber(count, language)
    return <Text importantForAccessibility={count === "crowned" ? "auto" : "no"}
        className="text-center text-base font-semibold" style={{ color: "#ffdf91", fontVariant: ["tabular-nums"] }}>
        {text}
    </Text>
}

/** Opacity in and a small rise, at `at` ms; the card also grows a little. With reduced motion already there. */
function Rise({ at, distance, still, isTablet, card = false, children }: {
    at: number
    distance: number
    still: boolean
    isTablet: boolean
    card?: boolean
    children: React.ReactNode
}) {
    const p = useSharedValue(still ? 1 : 0)
    React.useEffect(() => {
        if (still) return
        p.set(withDelay(at, withTiming(1, { duration: card ? STARS_TIME.cardIn : STARS_TIME.rise, easing: Easing.bezier(...enterEase(isTablet)) })))
        return () => cancelAnimation(p)
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening, also when the device turns
    }, [])
    // the card takes no touches while it is still invisible
    const [touchable, setTouchable] = React.useState(!card || still)
    React.useEffect(() => {
        if (touchable) return
        const timer = setTimeout(() => setTouchable(true), at)
        return () => clearTimeout(timer)
    }, [at, touchable])
    const style = useAnimatedStyle(() => {
        const v = p.get()
        return { opacity: v, transform: [{ translateY: (1 - v) * distance }, { scale: card ? 0.92 + 0.08 * v : 1 }] }
    })
    return <Animated.View pointerEvents={touchable ? "auto" : "none"} style={[card ? { width: "100%", alignItems: "center" } : undefined, style]}>{children}</Animated.View>
}

/** The reward: a field of the real Stardust gold, and "Use it" already wears it. Beside the number the field stands on the left. */
const StardustCard = React.memo(function StardustCard({ t, side, low, still, firstTime, accentActive, onUseAccent, onClose }: {
    t: Translate
    side: boolean
    /** little height: a flatter field, so the buttons stay in view */
    low: boolean
    still: boolean
    firstTime: boolean
    accentActive: boolean
    onUseAccent: () => void
    onClose: () => void
}) {
    const palette = buildPalette(STARDUST_ACCENT, false)
    const { swatch } = palette
    const { brand300, brand500 } = palette.js
    return <View style={{
        width: "100%", maxWidth: 360, borderRadius: 20, overflow: "hidden", flexDirection: side ? "row" : "column",
        backgroundColor: "rgba(9, 15, 36, 0.94)", borderWidth: 1, borderColor: "rgba(230, 180, 85, 0.55)",
    }}>
        <GoldField side={side} low={low} still={still}
            gradient={`linear-gradient(115deg, ${brand500} 0%, ${swatch} 34%, ${brand300} 52%, ${swatch} 70%, ${brand500} 100%)`} />
        <View style={{ flexGrow: 1, flexShrink: 1, gap: 12, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12 }}>
            <View style={{ gap: 2 }}>
                <Text className="text-lg font-semibold" style={{ color: "#fffaf0" }}>
                    {firstTime ? t("Unlocked: Stardust", "Freigeschaltet: Sternenstaub") : t("Stardust", "Sternenstaub")}
                </Text>
                <Text className="text-sm" style={{ color: "#b9c0d6" }}>
                    {firstTime
                        ? t("A secret accent color, only for those who found this.", "Eine geheime Akzentfarbe, nur für alle, die das hier gefunden haben.")
                        : t("Your secret accent color.", "Deine geheime Akzentfarbe.")}
                </Text>
            </View>
            <View className="flex-row flex-wrap items-center justify-end gap-2">
                <Pressable accessibilityRole="button" onPress={onClose} className="min-h-12 min-w-12 items-center justify-center rounded-full px-4 active:opacity-70">
                    <Text className="text-sm font-medium" style={{ color: "#d3d8e8" }}>{t("Close", "Schließen")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: accentActive }} disabled={accentActive} onPress={onUseAccent}
                    className="min-h-12 items-center justify-center rounded-full px-6 active:opacity-80"
                    style={{ borderWidth: 1, borderColor: swatch, backgroundColor: accentActive ? "transparent" : swatch }}>
                    <Text className="text-sm font-semibold" style={{ color: accentActive ? swatch : "#271c06" }}>
                        {accentActive ? t("In use", "Aktiv") : t("Use it", "Verwenden")}
                    </Text>
                </Pressable>
            </View>
        </View>
    </View>
})

/** Stardust as a piece of metal with sparks in it; one sweep of light runs over it when the card has arrived. */
function GoldField({ side, low, still, gradient }: { side: boolean, low: boolean, still: boolean, gradient: string }) {
    const sweep = useSharedValue(0)
    React.useEffect(() => {
        if (still) return
        sweep.set(withDelay(STARS_TIME.sheenStart, withTiming(1, { duration: STARS_TIME.sheen, easing: Easing.inOut(Easing.cubic) })))
        return () => cancelAnimation(sweep)
    }, [still, sweep])
    const style = useAnimatedStyle(() => ({
        opacity: interpolate(sweep.get(), [0, 0.1, 0.9, 1], [0, 1, 1, 0]),
        transform: [{ translateX: -120 + 500 * sweep.get() }, { rotate: "18deg" }],
    }))
    return <View importantForAccessibility="no-hide-descendants" style={[{ overflow: "hidden", experimental_backgroundImage: gradient }, side ? { width: 64 } : { height: low ? 48 : 76 }]}>
        {/* the places are the top left corners: room on the right and below keeps every spark whole */}
        <View style={{ position: "absolute", left: 0, top: 0, right: 12, bottom: 12 }}>
            {SPARKS.map((spark, i) => <View key={i} style={{ position: "absolute", left: `${spark.left}%`, top: `${spark.top}%`, opacity: spark.opacity }}>
                <Svg width={spark.size} height={spark.size} viewBox="0 0 24 24"><Path d={SPARK_PATH} fill="#fffdf5" /></Svg>
            </View>)}
        </View>
        <Animated.View style={[{
            position: "absolute", left: 0, top: -60, bottom: -60, width: 70,
            experimental_backgroundImage: "linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.75) 50%, rgba(255, 255, 255, 0) 100%)",
        }, style]} />
    </View>
}

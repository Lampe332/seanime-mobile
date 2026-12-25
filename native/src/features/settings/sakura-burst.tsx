import { Text } from "@/components/ui/text/text"
import { haptic, playSound } from "@/lib/device/feedback"
import { MOTION_EASE_OUT, POP_EASE } from "@/lib/theme/motion"
import { usePalette } from "@/lib/theme/appearance"
import {
    ANTHERS,
    BLOSSOM_PETALS,
    BRANCH_BARK,
    BRANCH_LIGHT,
    BUD_CUPS,
    BUD_STEMS,
    BUD_TIPS,
    PETAL,
    PETAL_CREASE,
    STAMENS,
} from "@/features/settings/logic/sakura-art"
import { useDrawSteps } from "@/features/settings/logic/sakura-steps"
import {
    type Blossom,
    BLOSSOMS,
    BRANCH_VIEW,
    branchSize,
    branchSway,
    GUST_AT,
    type Petal,
    petalPose,
    SAKURA_MS,
    sakuraPetals,
    secretLines,
} from "@/features/settings/logic/version-taps"
import { Portal } from "@rn-primitives/portal"
import React from "react"
import { AccessibilityInfo, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, {
    Easing,
    interpolate,
    ReduceMotion,
    type SharedValue,
    useAnimatedStyle,
    useDerivedValue,
    useReducedMotion,
    useSharedValue,
    withTiming,
} from "react-native-reanimated"
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg"

// geschrieben nach: Android's build-number easter egg (Settings → About phone), own design

/*
 * The About page's secret (version-taps.ts): a cherry branch grows in from the corner and blooms, a gust tears petals off
 * it and carries them across the page past a card with two lines. One clock on the UI thread drives everything, with
 * transform and opacity only; the shapes are drawn once (sakura-art.ts). The layer takes no touches, so whoever keeps
 * tapping the version gets on. Every shape lies in a layer of its own (renderToHardwareTextureAndroid), or Android would
 * draw its paths anew in every frame, and they are drawn a few per frame before they are seen. With the system's reduced motion the scene stands still in full bloom and only fades.
 */
const easeOut = Easing.bezierFn(...MOTION_EASE_OUT)
const pop = Easing.bezierFn(...POP_EASE)

const FADE_IN = 260
const FADE_OUT = 650
const GROW_MS = 1100
const OPEN_MS = 560
const CARD_AT = 800
const CARD_MS = 420
/** The moment reduced motion shows: everything open, the petals spread over the page */
const STILL_AT = 3300
const PETALS_PER_STEP = 2
const PREPARE_AT = 400

type Tones = {
    veil: string
    bark: string, barkLight: string, stem: string, cup: string, bud: string
    /** a blossom from its middle to its edge, the line around its petals, its threads and their dots */
    heart: string, blush: string, edge: string, line: string, thread: string, anther: string
    /** loose petals: tip and base of the three pinks, and the crease */
    petals: readonly { tip: string, base: string }[]
    crease: string
    cardLine: string
}

const TONES: Record<"dark" | "light", Tones> = {
    dark: {
        veil: "linear-gradient(200deg, rgba(48, 18, 34, 0.9) 0%, rgba(20, 10, 17, 0.8) 45%, rgba(8, 5, 8, 0.7) 100%)",
        bark: "#6d4a50", barkLight: "#a0777a", stem: "#a3705f", cup: "#a94a63", bud: "#f58fb3",
        heart: "#ee6f9b", blush: "#ffc4d8", edge: "#fff1f5", line: "#ee9dbb", thread: "#d64f80", anther: "#ffdf94",
        petals: [{ tip: "#ffe6ee", base: "#f59cbc" }, { tip: "#ffd3e1", base: "#ee84aa" }, { tip: "#fff3f6", base: "#f8b3cb" }],
        crease: "#e87ba2",
        cardLine: "rgba(248, 179, 203, 0.38)",
    },
    light: {
        veil: "linear-gradient(200deg, rgba(255, 219, 231, 0.94) 0%, rgba(255, 238, 243, 0.86) 45%, rgba(255, 250, 251, 0.78) 100%)",
        bark: "#5d3b41", barkLight: "#94696c", stem: "#8a5a4a", cup: "#9c3b56", bud: "#ee6f9b",
        heart: "#e4558a", blush: "#ffb3cd", edge: "#fff6f9", line: "#e583a7", thread: "#c23a6d", anther: "#f3b94a",
        petals: [{ tip: "#ffc9da", base: "#ec7aa4" }, { tip: "#ffb8ce", base: "#e2638f" }, { tip: "#ffdbe6", base: "#f193b4" }],
        crease: "#d9588a",
        cardLine: "rgba(226, 99, 143, 0.36)",
    },
}

export function SakuraBurst({ message, onDone }: { message: string, onDone: () => void }) {
    const reduceMotion = useReducedMotion()
    const tones = TONES[usePalette().mode]
    const { width, height } = useWindowDimensions()
    const [petals] = React.useState(() => sakuraPetals(width, height))
    // the first petals first
    const [turns] = React.useState(() => petals.map(petal => petals.filter(other => other.born < petal.born).length))
    const step = useDrawSteps(Math.max(BLOSSOMS.length, Math.ceil(petals.length / PETALS_PER_STEP)), reduceMotion)

    // real time for the fades, the scene's own time for everything that moves (it stands still with reduced motion)
    const clock = useSharedValue(0)
    const scene = useSharedValue(reduceMotion ? STILL_AT : 0)
    React.useEffect(() => {
        const run = { duration: SAKURA_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }
        clock.set(withTiming(SAKURA_MS, run))
        if (!reduceMotion) scene.set(withTiming(SAKURA_MS, run))
    }, [clock, scene, reduceMotion])
    React.useEffect(() => {
        const timer = setTimeout(onDone, SAKURA_MS)
        return () => clearTimeout(timer)
    }, [onDone])
    React.useEffect(() => {
        const timers = [setTimeout(() => playSound("success"), CARD_AT)]
        if (!reduceMotion) timers.push(setTimeout(() => haptic("tick"), GUST_AT))
        return () => timers.forEach(clearTimeout)
    }, [reduceMotion])

    // whoever taps on gets to the thousand lights: have their module and the places of the lights ready by then
    React.useEffect(() => {
        const timer = setTimeout(() => {
            void import("@/features/settings/thousand-stars")
            void import("@/features/settings/logic/thousand-stars").then(m => m.numberPicture())
        }, PREPARE_AT)
        return () => clearTimeout(timer)
    }, [])

    const layerStyle = useAnimatedStyle(() => ({
        opacity: interpolate(clock.get(), [0, FADE_IN, SAKURA_MS - FADE_OUT - 60, SAKURA_MS - 60], [0, 1, 1, 0], "clamp"),
    }))
    const layer = (depth: Petal["depth"]) => petals.map((petal, i) =>
        petal.depth === depth && <LoosePetal key={i} petal={petal} scene={scene} tones={tones} drawn={turns[i]! < step * PETALS_PER_STEP} />)

    return <Portal name="sakura-burst">
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }, layerStyle]}>
            <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: tones.veil }]} />
            <Scenery>{layer("far")}<Branch width={width} height={height} scene={scene} tones={tones} step={step} />{layer("mid")}</Scenery>
            {/* near petals drift past in front of the card; standing still they would cover its words */}
            {reduceMotion && <Scenery>{layer("near")}</Scenery>}
            <SecretCard message={message} scene={scene} tones={tones} />
            {!reduceMotion && <Scenery>{layer("near")}</Scenery>}
        </Animated.View>
    </Portal>
}

/** Drawn for the eye only: the screen reader gets the card. */
function Scenery({ children }: { children: React.ReactNode }) {
    return <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{children}</View>
}

const LoosePetal = React.memo(function LoosePetal({ petal, scene, tones, drawn }: { petal: Petal, scene: SharedValue<number>, tones: Tones, drawn: boolean }) {
    // stands still, and so costs nothing, until it is born
    const time = useDerivedValue(() => Math.max(petal.born, scene.get()))
    const style = useAnimatedStyle(() => {
        const pose = petalPose(petal, time.get())
        return {
            opacity: pose.opacity,
            transform: [
                { translateX: pose.x },
                { translateY: pose.y },
                { rotate: `${pose.rotate}deg` },
                { scaleX: pose.wide },
                { scaleY: pose.tall },
            ],
        }
    })
    const { tip, base } = tones.petals[petal.tint] ?? tones.petals[0]!
    const near = petal.depth === "near"
    const id = `petal-${petal.tint}`
    return <Animated.View renderToHardwareTextureAndroid style={[{ position: "absolute", top: 0, left: 0, width: petal.size, height: petal.size * 1.25 }, style]}>
        {drawn && <Svg width="100%" height="100%" viewBox={near ? "-10 -10 60 70" : "0 0 40 50"}>
            <Defs>
                <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={tip} />
                    <Stop offset="1" stopColor={base} />
                </LinearGradient>
            </Defs>
            {/* near ones are out of focus: the same shape in many sizes, faint and on top of each other */}
            {near
                ? SOFT_SIZES.map(k => <G key={k} scale={k} origin="20, 26">
                    <Path d={PETAL} fill={`url(#${id})`} fillOpacity={0.17} />
                </G>)
                : <Path d={PETAL} fill={`url(#${id})`} />}
            {petal.depth === "mid" && <Path d={PETAL_CREASE} fill="none" stroke={tones.crease} strokeWidth={1} strokeOpacity={0.5} strokeLinecap="round" />}
        </Svg>}
    </Animated.View>
})

const SOFT_SIZES = [1.3, 1.22, 1.14, 1.06, 0.98, 0.9, 0.82, 0.74, 0.64] as const

/**
 * The branch in the top right corner. It is uncovered from the corner to its tips by a window that slides over it while
 * the drawing stays in place, so no path has to change; the blossoms lie outside that window and swing along.
 */
function Branch({ width, height, scene, tones, step }: { width: number, height: number, scene: SharedValue<number>, tones: Tones, step: number }) {
    const size = branchSize(width, height)
    const unit = size.width / BRANCH_VIEW.width
    const hidden = useDerivedValue(() => size.width * (1 - easeOut(Math.min(1, scene.get() / GROW_MS))))
    const swayStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${branchSway(scene.get())}deg` }] }))
    const windowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: hidden.get() }] }))
    const drawingStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -hidden.get() }] }))
    return <Animated.View style={[{ position: "absolute", top: 0, left: width - size.width, ...size, transformOrigin: "100% 10%" }, swayStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, { overflow: "hidden" }, windowStyle]}>
            <Animated.View renderToHardwareTextureAndroid style={[StyleSheet.absoluteFill, drawingStyle]}>
                <Svg width="100%" height="100%" viewBox={`0 0 ${BRANCH_VIEW.width} ${BRANCH_VIEW.height}`}>
                    <Path d={BUD_STEMS} fill="none" stroke={tones.stem} strokeWidth={1.6} strokeLinecap="round" />
                    <Path d={BUD_TIPS} fill={tones.bud} />
                    <Path d={BUD_CUPS} fill={tones.cup} />
                    <Path d={BRANCH_BARK} fill={tones.bark} />
                    <Path d={BRANCH_LIGHT} fill={tones.barkLight} fillOpacity={0.55} />
                </Svg>
            </Animated.View>
        </Animated.View>
        {BLOSSOMS.map((blossom, i) => <OpeningBlossom key={blossom.opens} blossom={blossom} unit={unit} scene={scene} tones={tones} drawn={i < step} />)}
    </Animated.View>
}

const OpeningBlossom = React.memo(function OpeningBlossom({ blossom, unit, scene, tones, drawn }: {
    blossom: Blossom, unit: number, scene: SharedValue<number>, tones: Tones, drawn: boolean
}) {
    const size = blossom.size * unit
    const opening = useDerivedValue(() => Math.min(1, Math.max(0, (scene.get() - blossom.opens) / OPEN_MS)))
    const style = useAnimatedStyle(() => {
        const p = opening.get()
        const open = 0.35 + 0.65 * pop(p)
        return {
            opacity: Math.min(1, p * 4),
            transform: [{ rotate: `${blossom.turn - 50 * (1 - easeOut(p))}deg` }, { scaleX: open }, { scaleY: open * blossom.tilt }],
        }
    })
    return <Animated.View renderToHardwareTextureAndroid style={[{
        position: "absolute", left: blossom.x * unit - size / 2, top: blossom.y * unit - size / 2, width: size, height: size,
    }, style]}>
        {drawn && <BlossomDrawing tones={tones} turn={blossom.turn * 2} />}
    </Animated.View>
})

function BlossomDrawing({ tones, turn }: { tones: Tones, turn: number }) {
    return <Svg width="100%" height="100%" viewBox="0 0 100 100">
        <Defs>
            <RadialGradient id="blossom" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={tones.heart} />
                <Stop offset="0.36" stopColor={tones.blush} />
                <Stop offset="0.85" stopColor={tones.edge} />
            </RadialGradient>
        </Defs>
        <G rotation={turn} origin="50, 50">
            <Path d={BLOSSOM_PETALS} fill="url(#blossom)" stroke={tones.line} strokeWidth={1.3} strokeLinejoin="round" />
            <Path d={STAMENS} fill="none" stroke={tones.thread} strokeWidth={1.1} strokeLinecap="round" />
            <Path d={ANTHERS} fill={tones.anther} />
            <Circle cx={50} cy={50} r={3.4} fill={tones.thread} />
        </G>
    </Svg>
}

/** Comes in once the first blossoms are open (a small rise from 0.96) and goes with the layer. */
const SecretCard = React.memo(function SecretCard({ message, scene, tones }: { message: string, scene: SharedValue<number>, tones: Tones }) {
    const { title, note } = secretLines(message)
    React.useEffect(() => {
        AccessibilityInfo.announceForAccessibility(note ? `${title} ${note}` : title)
    }, [title, note])
    const rise = useDerivedValue(() => easeOut(Math.min(1, Math.max(0, (scene.get() - CARD_AT) / CARD_MS))))
    const style = useAnimatedStyle(() => {
        const p = rise.get()
        return { opacity: p, transform: [{ translateY: 10 * (1 - p) }, { scale: 0.96 + 0.04 * p }] }
    })
    return <View style={StyleSheet.absoluteFill} className="items-center justify-center px-8">
        <Animated.View style={[style, { borderWidth: 1, borderColor: tones.cardLine,
            elevation: 12, shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } }]}
            className="max-w-[360px] rounded-surface-lg bg-sm-surface-raised px-7 pb-5 pt-9">
            <View style={{ position: "absolute", top: -30, left: 0, right: 0, alignItems: "center" }}>
                <View renderToHardwareTextureAndroid style={{ width: 60, height: 60 }}><BlossomDrawing tones={tones} turn={8} /></View>
            </View>
            <Text className="text-center text-lg font-semibold leading-[25px]">{title}</Text>
            {!!note && <Text className="mt-1 text-center text-[15px] leading-[22px] text-sm-text-muted">{note}</Text>}
        </Animated.View>
    </View>
})

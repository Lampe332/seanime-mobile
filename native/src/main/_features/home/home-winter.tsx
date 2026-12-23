// geschrieben nach: eigener Entwurf (Winter-Special "Erster Schnee")
import { useAtom, useAtomValue } from "jotai"
import React from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg"
import { scheduleOnRN } from "react-native-worklets"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { useMiniPlayerFrame } from "@/components/shared/phone-screen"
import { PageFocusContext } from "@/components/ui/core/page-focus"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { haptic } from "@/lib/feedback"
import { NAV_PILL, navPillFrame, useNavPillCompact, useNavPillShown } from "@/lib/nav/nav-pill"
import { INTRO_LONGEST_MS, startAnimationEnabled } from "@/lib/start-intro/start-intro"
import { startAnimationAtom } from "@/lib/start-intro/start-intro-setting"
import { usePalette } from "@/lib/theme/appearance"
import { firstSnowUnlockedAtom, homeTapAtom } from "@/lib/theme/first-snow"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { useToday } from "@/lib/use-clock"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import {
    BLANKET_AIR, BLANKET_INK, type BlanketEnds, type BlanketInk, blanketPlace, CRYSTAL_ARM, type FarLayer, farPose, type Flake, flakePose, GLINT_STAR, POWDER_HEIGHT, powderPose,
    SNOW_INK, type SnowBlanket, snowBlanket, type SnowInk, type SnowPowder, snowPowder, snowScene, STIR_MS,
} from "@/lib/winter/snow-shapes"
import { isFirstSnow, shouldSnow, snowDepth, type SnowGate, snowfallMs, winterSeason, winterSeenAtom, winterSnowAtom, winterTestDayAtom, winterTurn } from "@/lib/winter/winter-season"
import { tourAtom } from "@/main/_features/tour/tour"

/** The start animation belongs to the start of the app, not to when Home is shown */
const LOADED_AT = Date.now()
const SETTLE_MS = 600
const GREETING_AT_MS = 2000

/** The winter's day today; null out of season and with the switch off */
function useWinter() {
    const enabled = useAtomValue(winterSnowAtom)
    const testDay = useAtomValue(winterTestDayAtom)
    const today = useToday()
    return enabled ? winterSeason(testDay ?? today) : null
}

/**
 * The first snow (December 21 to January 6): once a day it snows on Home for a few seconds, the first time with a greeting.
 * A blanket of snow lies on the bar all day; a tap on Home's entry stirs it up.
 */
export function HomeWinter() {
    const winter = useWinter()
    return winter && <WinterDay season={winter.id} day={winter.day} />
}

type Run = { day: number, first: boolean, falls: boolean }

function WinterDay({ season, day }: { season: string, day: number }) {
    const t = useTr()
    const inFront = React.useContext(PageFocusContext)
    const miniPlayer = !!useMiniPlayerFrame()
    const tour = useAtomValue(tourAtom).active
    const motion = useMotionMode()
    const mode = usePalette().mode
    const introOver = useIntroOver(motion === "reduced")
    const [seen, setSeen] = useAtom(winterSeenAtom)
    const [run, setRun] = React.useState<Run | null>(null)

    const gate: SnowGate = { season, day, enabled: true, motion, seen, inFront, miniPlayer, tour, introOver }
    if (winterTurn(gate) && run?.day !== day) setRun({ day, first: isFirstSnow(season, seen), falls: shouldSnow(gate) })
    else if (run && (!inFront || miniPlayer || tour)) setRun(null)

    const greet = React.useEffectEvent(() => toast(t("Happy holidays. The first snow is here.", "Frohe Feiertage. Der erste Schnee ist da.")))
    React.useEffect(() => {
        if (!run) return
        // at the start already: an app closed in the middle does not snow again
        setSeen({ season, day: run.day })
        if (!run.first) return
        let greeted = false
        const timer = setTimeout(() => {
            greeted = true
            greet()
        }, GREETING_AT_MS)
        return () => {
            clearTimeout(timer)
            // cut off before the greeting (another page, the tour): the first snow still comes
            if (!greeted) setSeen(null)
        }
    }, [run, season, setSeen])

    return <>
        <Blanket falling={!!run?.falls} />
        {run?.falls && <SnowLayer key={run.day} ms={snowfallMs(run.first)} seed={Number(season) * 100 + run.day} ink={SNOW_INK[mode]} onDone={() => setRun(null)} />}
    </>
}

export type SnowPlace = {
    /** the bar's top edge: from the bottom of Home's page (the page runs under the bar) */
    bottom: number
    /** the blanket's ends, from the left and the right of Home's page */
    left: number
    right: number
    ends: BlanketEnds
    /** the snow's mean depth today in dp; the exact height at a place: snowTop(snowBlanket(width, depth, seed, ends), x) */
    depth: number
    seed: number
    /** false while it is out of sight: the mini player, the tour, the floating bar small */
    lies: boolean
}

/** Where the snow lies on Home, for whatever stands on it; null when there is none (out of season, switch off) */
export function useSnowPlace(): SnowPlace | null {
    const winter = useWinter()
    const insets = useSafeAreaInsets()
    const barHeight = useNavBarHeight()
    const floating = useNavPillShown()
    const compact = useNavPillCompact()
    const { rail, window } = useTabletLayout()
    const miniPlayer = !!useMiniPlayerFrame()
    const tour = useAtomValue(tourAtom).active
    if (!winter) return null
    const pill = floating && !rail ? { ...navPillFrame(window.width), height: NAV_PILL.height, gap: NAV_PILL.gap } : null
    return {
        ...blanketPlace({ windowWidth: window.width, inset: insets.bottom, barHeight, rail, pill }),
        // the season's name is its year: the same mounds all winter, a little higher every day
        depth: snowDepth(winter.day), seed: Number(winter.id),
        lies: !miniPlayer && !tour && !(pill && compact),
    }
}

const SOFT_STROKES = [11, 9.4, 7.8, 6.2, 4.6, 3, 1.6]

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1)

/** The snow on the bar: a still picture. A tap on Home's entry stirs it up, the first one uncovers an accent color. */
function Blanket({ falling }: { falling: boolean }) {
    const t = useTr()
    const place = useSnowPlace()
    const lies = !!place?.lies
    const inFront = React.useContext(PageFocusContext)
    const still = useMotionMode() === "reduced"
    const ink = BLANKET_INK[usePalette().mode]
    const [unlocked, setUnlocked] = useAtom(firstSnowUnlockedAtom)
    const [pageWidth, setPageWidth] = React.useState(0)
    const [stir, setStir] = React.useState<{ id: number, groups: number } | null>(null)

    const shown = useSharedValue(lies ? 1 : 0)
    React.useEffect(() => {
        const to = lies ? 1 : 0
        const timing = { duration: lies ? 240 : 140, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }
        // the floating bar is back at its full height before the snow is
        shown.set(still ? to : withDelay(lies ? 120 : 0, withTiming(to, timing), ReduceMotion.Never))
    }, [lies, still, shown])

    const pressed = useSharedValue(0)
    const taps = useAtomValue(homeTapAtom)
    const answered = React.useRef(taps)
    const onTap = React.useEffectEvent(() => {
        if (!lies || !inFront) return
        if (!unlocked) {
            setUnlocked(true)
            toast(t("You found First Snow. It is now in your accent colors.", "Du hast Erster Schnee gefunden. Die Farbe liegt jetzt bei deinen Akzentfarben."))
        }
        if (still) return
        haptic("tick")
        // from where it is: a second tap presses it down again, without a jump
        pressed.set(withSequence(
            withTiming(1, { duration: 150, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }),
            withTiming(0, { duration: STIR_MS - 150, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.Never }),
        ))
        // while it snows 15 surfaces move already: then the whole cloud is one
        setStir({ id: taps, groups: falling ? 1 : 3 })
    })
    React.useEffect(() => {
        if (taps === answered.current) return
        answered.current = taps
        onTap()
    }, [taps])

    const layer = useAnimatedStyle(() => ({ opacity: shown.get() }))
    const snow = useAnimatedStyle(() => ({ transform: [{ scaleY: 1 - 0.4 * pressed.get() }] }))
    if (!place) return null
    const width = Math.round(pageWidth - place.left - place.right)
    return (
        <Animated.View pointerEvents="none" style={[styles.layer, layer]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            onLayout={event => setPageWidth(event.nativeEvent.layout.width)}>
            {pageWidth > 0 && width > 0 && <View style={{ position: "absolute", left: place.left, bottom: place.bottom, width }}>
                {stir && <Powder key={stir.id} width={width} groups={stir.groups} seed={place.seed + stir.id} color={ink.powder} onDone={() => setStir(null)} />}
                <Animated.View style={[styles.blanket, snow]}>
                    <BlanketPicture blanket={snowBlanket(width, place.depth, place.seed, place.ends)} ink={ink} />
                </Animated.View>
            </View>}
        </Animated.View>
    )
}

function BlanketPicture({ blanket, ink }: { blanket: SnowBlanket, ink: BlanketInk }) {
    const { width, height, body, back, crest, folds, grain, glints } = blanket
    const across = width + 2 * BLANKET_AIR
    return (
        <Svg width={across} height={height} viewBox={`${-BLANKET_AIR} 0 ${across} ${height}`}>
            <Defs>
                <LinearGradient id="snowBack" gradientUnits="userSpaceOnUse" x1={0} y1={6} x2={0} y2={height}>
                    <Stop offset="0" stopColor={ink.back} stopOpacity={1} />
                    <Stop offset="1" stopColor={ink.backFoot} stopOpacity={1} />
                </LinearGradient>
                <LinearGradient id="snowFoot" gradientUnits="userSpaceOnUse" x1={0} y1={height - 4} x2={0} y2={height}>
                    <Stop offset="0" stopColor={ink.foot} stopOpacity={0} />
                    <Stop offset="1" stopColor={ink.foot} stopOpacity={0.55} />
                </LinearGradient>
            </Defs>
            {/* its soft shadow on the page behind it: strokes that add up towards the edge */}
            {SOFT_STROKES.map(stroke => <Path key={stroke} d={crest} stroke={ink.cast} strokeOpacity={ink.castOpacity} strokeWidth={stroke} fill="none" />)}
            <Path d={back} fill="url(#snowBack)" />
            <Path d={crest} stroke={ink.edge} strokeOpacity={ink.edgeOpacity} strokeWidth={1.4} fill="none" />
            <Path d={body} fill={ink.light} />
            {folds.map((fold, i) => <Path key={i} d={fold} fill={ink.shade} fillOpacity={ink.shadeOpacity} />)}
            <Path d={body} fill="url(#snowFoot)" />
            <Path d={grain} stroke="#ffffff" strokeOpacity={0.6} strokeWidth={0.55} strokeLinecap="round" fill="none" />
            {glints.map(({ x, y, r, star }, i) => star
                ? <Path key={i} d={GLINT_STAR} transform={`translate(${x} ${y}) scale(${r})`} fill="#ffffff" />
                : <Circle key={i} cx={x} cy={y} r={r} fill="#ffffff" />)}
        </Svg>
    )
}

/** The snow in the air after a tap, behind the blanket: each group is one picture on the shared clock */
function Powder({ width, groups, seed, color, onDone }: { width: number, groups: number, seed: number, color: string, onDone: () => void }) {
    const [powder] = React.useState(() => snowPowder(width, groups, seed))
    const clock = useSharedValue(0)
    const done = React.useEffectEvent(onDone)
    React.useEffect(() => {
        const finish = () => done()
        clock.set(withTiming(1, { duration: STIR_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, finished => {
            "worklet"
            if (finished) scheduleOnRN(finish)
        }))
    }, [clock])
    return powder.map((group, i) => <PowderGroup key={i} id={`powder${i}`} group={group} width={width} clock={clock} color={color} />)
}

function PowderGroup({ id, group, width, clock, color }: { id: string, group: SnowPowder, width: number, clock: SharedValue<number>, color: string }) {
    const { rise, drift, delay, dots, dust, puffs } = group
    const style = useAnimatedStyle(() => {
        const pose = powderPose({ rise, drift, delay }, clock.get())
        return { opacity: pose.opacity, transform: [{ translateX: pose.x }, { translateY: pose.y }] }
    })
    return (
        <Animated.View style={[styles.powder, style]}>
            <Svg width={width} height={POWDER_HEIGHT}>
                <Defs>
                    <RadialGradient id={id} cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor={color} stopOpacity={0.75} />
                        <Stop offset="0.5" stopColor={color} stopOpacity={0.3} />
                        <Stop offset="1" stopColor={color} stopOpacity={0} />
                    </RadialGradient>
                </Defs>
                {puffs.map((puff, i) => <Ellipse key={i} cx={puff.x} cy={puff.y} rx={puff.r} ry={puff.r * 0.36} fill={`url(#${id})`} fillOpacity={puff.opacity} />)}
                <Path d={dust} stroke={color} strokeOpacity={0.8} strokeWidth={0.9} strokeLinecap="round" fill="none" />
                {dots.map((dot, i) => <Circle key={i} cx={dot.x} cy={dot.y} r={dot.r} fill={color} fillOpacity={dot.opacity} />)}
            </Svg>
        </Animated.View>
    )
}

/** False until the start animation is certainly over and Home has stood for a moment */
function useIntroOver(reduced: boolean): boolean {
    const intro = startAnimationEnabled(useAtomValue(startAnimationAtom)) && !reduced
    const [over, setOver] = React.useState(false)
    React.useEffect(() => {
        const wait = intro ? LOADED_AT + INTRO_LONGEST_MS + 400 - Date.now() : 0
        const timer = setTimeout(() => setOver(true), Math.max(SETTLE_MS, wait))
        return () => clearTimeout(timer)
    }, [intro])
    return over
}

/** The layer over Home's content; it takes no touches. Turning the device ends the snowfall. */
function SnowLayer({ onDone, ...fall }: { ms: number, seed: number, ink: SnowInk, onDone: () => void }) {
    const [size, setSize] = React.useState<{ width: number, height: number } | null>(null)
    return (
        <View pointerEvents="none" style={styles.layer} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            onLayout={event => {
                const { width, height } = event.nativeEvent.layout
                if (!size) setSize({ width, height })
                else if (Math.abs(size.width - width) > 1) onDone()
            }}>
            {size && <Snowfall {...fall} width={size.width} height={size.height} onDone={onDone} />}
        </View>
    )
}

/** One snowfall of `ms`: one clock, two far pictures and at most twelve flakes, moved by transform and opacity only. */
export function Snowfall({ width, height, ms, seed, ink, onDone }: {
    width: number
    height: number
    ms: number
    seed: number
    ink: SnowInk
    onDone: () => void
}) {
    const seconds = ms / 1000
    const [scene] = React.useState(() => snowScene(width, height, seconds, seed))
    const clock = useSharedValue(0)
    const done = React.useEffectEvent(onDone)
    React.useEffect(() => {
        const finish = () => done()
        clock.set(withTiming(seconds, { duration: ms, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, finished => {
            "worklet"
            if (finished) scheduleOnRN(finish)
        }))
    }, [clock, ms, seconds])
    return <>
        {scene.far.map((layer, i) => <FarSnow key={i} layer={layer} seconds={seconds} clock={clock} color={ink.far} />)}
        {scene.flakes.map((flake, i) => <NearFlake key={i} id={`snow${i}`} flake={flake} seconds={seconds} height={height} clock={clock} ink={ink} />)}
    </>
}

function FarSnow({ layer, seconds, clock, color }: { layer: FarLayer, seconds: number, clock: SharedValue<number>, color: string }) {
    const { width, height, travel, sway, dots } = layer
    const style = useAnimatedStyle(() => {
        const pose = farPose({ travel, sway }, clock.get(), seconds)
        return { opacity: pose.opacity, transform: [{ translateX: pose.x }, { translateY: pose.y }] }
    })
    return (
        <Animated.View style={[styles.item, { width, height }, style]}>
            <Svg width={width} height={height}>
                {dots.map((dot, i) => <Circle key={i} cx={dot.x} cy={dot.y} r={dot.r} fill={color} fillOpacity={dot.opacity} />)}
            </Svg>
        </Animated.View>
    )
}

function NearFlake({ id, flake, seconds, height, clock, ink }: {
    id: string
    flake: Flake
    seconds: number
    height: number
    clock: SharedValue<number>
    ink: SnowInk
}) {
    const { kind, r, lobes, ...path } = flake
    const style = useAnimatedStyle(() => {
        const pose = flakePose({ r, ...path }, clock.get(), seconds, height)
        return { opacity: pose.opacity, transform: [{ translateX: pose.x - r }, { translateY: pose.y - r }, { rotate: `${pose.rotate}deg` }] }
    })
    return (
        <Animated.View style={[styles.item, { width: r * 2, height: r * 2 }, style]}>
            <Svg width={r * 2} height={r * 2} viewBox="0 0 24 24">
                <Defs>
                    <RadialGradient id={id} cx="50%" cy="50%" r="50%">
                        {/* a bell, so no edge shows; the flakes in focus are fuller in the middle */}
                        <Stop offset="0" stopColor={ink.body} stopOpacity={1} />
                        <Stop offset="0.35" stopColor={ink.body} stopOpacity={kind === "blur" ? 0.8 : 0.95} />
                        <Stop offset="0.6" stopColor={ink.rim} stopOpacity={kind === "blur" ? 0.38 : 0.62} />
                        <Stop offset="0.8" stopColor={ink.rim} stopOpacity={kind === "blur" ? 0.11 : 0.2} />
                        <Stop offset="1" stopColor={ink.rim} stopOpacity={0} />
                    </RadialGradient>
                </Defs>
                {kind === "crystal" && <>
                    <Circle cx={12} cy={12} r={12} fill={`url(#${id})`} fillOpacity={0.16} />
                    {[0, 60, 120, 180, 240, 300].map(angle => (
                        <G key={angle} rotation={angle} origin="12, 12">
                            <Path d={CRYSTAL_ARM} stroke={ink.crystal} strokeWidth={1.3} strokeLinecap="round" fill="none" />
                        </G>
                    ))}
                </>}
                {kind !== "crystal" && <Circle cx={12} cy={12} r={kind === "blur" ? 12 : 9.4} fill={`url(#${id})`} />}
                {kind === "clump" && lobes.map((lobe, i) => (
                    <Circle key={i} cx={12 + lobe.x * 12} cy={12 + lobe.y * 12} r={lobe.r * 12} fill={`url(#${id})`} />
                ))}
            </Svg>
        </Animated.View>
    )
}

const styles = StyleSheet.create({
    layer: { ...StyleSheet.absoluteFill, overflow: "hidden" },
    item: { position: "absolute", left: 0, top: 0 },
    // presses down onto the bar
    blanket: { position: "absolute", left: -BLANKET_AIR, bottom: 0, transformOrigin: "bottom" },
    powder: { position: "absolute", left: 0, bottom: 0 },
})

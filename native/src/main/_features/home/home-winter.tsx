// geschrieben nach: eigener Entwurf (Winter-Special "Erster Schnee")
import { useAtom, useAtomValue } from "jotai"
import React from "react"
import { StyleSheet, View } from "react-native"
import Animated, { Easing, ReduceMotion, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from "react-native-svg"
import { scheduleOnRN } from "react-native-worklets"
import { useMiniPlayerFrame } from "@/components/shared/phone-screen"
import { PageFocusContext } from "@/components/ui/core/page-focus"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { INTRO_LONGEST_MS, startAnimationEnabled } from "@/lib/start-intro/start-intro"
import { startAnimationAtom } from "@/lib/start-intro/start-intro-setting"
import { usePalette } from "@/lib/theme/appearance"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { useToday } from "@/lib/use-clock"
import { CRYSTAL_ARM, type FarLayer, farPose, type Flake, flakePose, SNOW_INK, type SnowInk, snowScene } from "@/lib/winter/snow-shapes"
import { isFirstSnow, shouldSnow, type SnowGate, snowfallMs, winterSeason, winterSeenAtom, winterSnowAtom, winterTestDayAtom, winterTurn } from "@/lib/winter/winter-season"
import { tourAtom } from "@/main/_features/tour/tour"

/** The start animation belongs to the start of the app, not to when Home is shown */
const LOADED_AT = Date.now()
const SETTLE_MS = 600
const GREETING_AT_MS = 2000

/** The first snow (December 21 to January 6): once a day it snows on Home for a few seconds, the first time with a greeting. */
export function HomeWinter() {
    const enabled = useAtomValue(winterSnowAtom)
    const testDay = useAtomValue(winterTestDayAtom)
    const today = useToday()
    const winter = enabled ? winterSeason(testDay ?? today) : null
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

    if (!run?.falls) return null
    return <SnowLayer key={run.day} ms={snowfallMs(run.first)} seed={Number(season) * 100 + run.day} ink={SNOW_INK[mode]} onDone={() => setRun(null)} />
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
})

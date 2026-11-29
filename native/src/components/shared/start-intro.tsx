import { Text } from "@/components/ui/text/text"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { haptic } from "@/lib/feedback"
import {
    appIsReady, FILM_START, homeQueriesDone, INTRO_LOGO_SIZE, INTRO_TIMELINE, introAlreadyRan, introStep, markIntroRan, nextIntroPhase, nextQuietSince,
    querySettled, shouldHoldSplash, shouldPlayIntro, shouldPlaySound, SPLASH_BACKGROUND, SPLASH_LOGO_WIDTH, START_ANIMATION_KEY, START_SOUND_KEY,
    startAnimationEnabled, T_HIT, type FilmEvent, type FilmState, type IntroPhase,
} from "@/lib/start-intro/start-intro"
import { queryClient } from "@/main/client-providers"
import { readStoredJSON } from "@/lib/storage"
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio"
import { Image } from "expo-image"
import * as SplashScreen from "expo-splash-screen"
import React from "react"
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, {
    cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
    type SharedValue,
} from "react-native-reanimated"
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop, Circle } from "react-native-svg"
import { scheduleOnRN } from "react-native-worklets"

/*
 * start-intro.tsx: the film after the system splash on a cold start, "Press Play" (rules and times:
 * lib/start-intro/start-intro.ts). It lies over the whole app, which loads below it meanwhile, and begins as the
 * splash's own picture. The logo darkens and draws in, only its play triangle glows and is pressed; on the hit (T_HIT,
 * with the sound's impact) the logo springs open bright, a streak of light and speed lines shoot out, SEANIME sets
 * letter by letter; then the picture breathes until the app is ready and the camera moves through the logo into it.
 * Only opacity and transform move, all of it on the UI thread, started in one JS step (start). Worklet callbacks only
 * hand over to the JS thread with scheduleOnRN (an imported function called there crashed every cold start once).
 */

const storedEnabled = () => startAnimationEnabled(readStoredJSON<unknown>(START_ANIMATION_KEY, true))

/*
 * The system splash stays until the film's logo is drawn (expo-router would let it go on the first layout, a frame or
 * two before the picture is decoded: a blink of an empty screen). Asked once per process, before the first render.
 */
const holdsSplash = shouldHoldSplash({ alreadyRan: introAlreadyRan(), enabled: storedEnabled() })
if (holdsSplash) SplashScreen.preventAutoHideAsync().catch(() => {})
let splashReleased = false
function releaseSplash() {
    if (!holdsSplash || splashReleased) return
    splashReleased = true
    SplashScreen.hide()
}

/*
 * The sound: loaded with the module (before the first render), played in the same JS step as the animations so a busy
 * JS thread moves picture and sound together. Not loaded by then = no sound this start, never a late one. Mixed with
 * whatever else plays (music goes on), released after it ended, at the latest STING_RELEASE after its start.
 */
const STING_VOLUME = 0.7
const STING_RELEASE = 3000
const STING_FADE_STEPS = 6
const soundSwitch = startAnimationEnabled(readStoredJSON<unknown>(START_SOUND_KEY, true))
let sting: AudioPlayer | null = null
let stingTimer: ReturnType<typeof setTimeout> | undefined
if (holdsSplash && soundSwitch) {
    try {
        setAudioModeAsync({ interruptionMode: "mixWithOthers", shouldPlayInBackground: false }).catch(() => {})
        sting = createAudioPlayer(require("../../../assets/sounds/intro-sting.mp3"))
        sting.volume = STING_VOLUME
    }
    catch {
        sting = null
    }
}

function releaseSting() {
    const player = sting
    sting = null
    clearTimeout(stingTimer)
    if (!player) return
    try {
        player.pause()
        player.remove()
    }
    catch {
        // already gone
    }
}

function playSting() {
    const player = sting
    if (!player) return
    if (!player.isLoaded) {
        releaseSting()
        return
    }
    try {
        player.addListener("playbackStatusUpdate", status => {
            if (status.didJustFinish) releaseSting()
        })
        player.play()
        stingTimer = setTimeout(releaseSting, STING_RELEASE)
    }
    catch {
        releaseSting()
    }
}

/** A tap: the sound goes down in a few steps on the JS thread, never cut hard */
function fadeSting(duration: number) {
    const player = sting
    if (!player) return
    clearTimeout(stingTimer)
    let k = 0
    const tick = () => {
        k += 1
        if (sting !== player) return
        if (k >= STING_FADE_STEPS) {
            releaseSting()
            return
        }
        try {
            player.volume = STING_VOLUME * (1 - k / STING_FADE_STEPS)
        }
        catch {
            releaseSting()
            return
        }
        stingTimer = setTimeout(tick, duration / STING_FADE_STEPS)
    }
    stingTimer = setTimeout(tick, duration / STING_FADE_STEPS)
}

const BG = SPLASH_BACKGROUND
const VIOLET = "#6D4DFF"
const PINK = "#FF45C4"
/** measured on splash-icon.png (92 %/92 %): more than 8 per channel off the plan's #FF7A59 */
const ORANGE = "#FB7164"
const WHITE = "#FFFFFF"
const TEXT = "#F2F2F5"

const E_STD = Easing.bezier(0.4, 0, 0.2, 1)
const E_EMPH = Easing.bezier(0.05, 0.7, 0.1, 1)
const E_EXPO = Easing.bezier(0.16, 1, 0.3, 1)
const E_ACC = Easing.bezier(0.3, 0, 1, 1)
const E_SINE = Easing.bezier(0.37, 0, 0.63, 1)

const START_SCALE = SPLASH_LOGO_WIDTH / INTRO_LOGO_SIZE
const LOGO_RADIUS = INTRO_LOGO_SIZE * 0.216
/** The play triangle's centroid in the logo, in dp from its top left corner (grid 100 × 100: 49.5, 74.7) */
const TRI_X = INTRO_LOGO_SIZE * 0.495
const TRI_Y = INTRO_LOGO_SIZE * 0.747
const TRI_BOX = 40
const GLOW_BOX = 56
/** The triangle's svg shows this much of the logo's 100 grid */
const TRI_GRID = TRI_BOX / INTRO_LOGO_SIZE * 100
const AURA_BOX = 260
const WORD = "SEANIME".split("")
const LETTER_GAP = 38
const LETTER_IN = 400
const WORD_TOP = 68 + 28
const WORD_LINE = 24
const BREATH = 2600

/** Angle (deg), length (dp), delay in the burst (0..1), colour: uneven on purpose, a hand-drawn look */
const SPEEDLINES: readonly [number, number, number, string][] = [
    [8, 46, 0, WHITE], [37, 28, 0.08, PINK], [63, 62, 0.16, VIOLET], [98, 34, 0, ORANGE],
    [124, 52, 0.08, WHITE], [151, 26, 0.16, PINK], [187, 58, 0, VIOLET], [214, 30, 0.08, ORANGE],
    [242, 44, 0.16, WHITE], [276, 66, 0, PINK], [303, 32, 0.08, VIOLET], [334, 50, 0.16, ORANGE],
]

/** E_EMPH as a worklet of this file, for the letters that all hang on one value */
function emph(x: number) {
    "worklet"
    if (x <= 0) return 0
    if (x >= 1) return 1
    // cubic-bezier(0.05, 0.7, 0.1, 1): find t for x (Newton, then bisection), return y(t)
    const ax = 1 + 3 * 0.05 - 3 * 0.1, bx = 3 * 0.1 - 6 * 0.05, cx = 3 * 0.05
    const ay = 1 + 3 * 0.7 - 3 * 1, by = 3 * 1 - 6 * 0.7, cy = 3 * 0.7
    let t = x
    for (let i = 0; i < 6; i++) {
        const fx = ((ax * t + bx) * t + cx) * t - x
        const d = (3 * ax * t + 2 * bx) * t + cx
        if (Math.abs(fx) < 1e-5 || Math.abs(d) < 1e-6) break
        t -= fx / d
    }
    if (t < 0 || t > 1) {
        let lo = 0, hi = 1
        t = x
        for (let i = 0; i < 20; i++) {
            const fx = ((ax * t + bx) * t + cx) * t
            if (fx < x) lo = t
            else hi = t
            t = (lo + hi) / 2
        }
    }
    return ((ay * t + by) * t + cy) * t
}

/** Last child of the root layout, above the navigator. Renders nothing unless this start plays the film. */
export function StartIntro() {
    const reducedMotion = useReducedMotion()
    const [play] = React.useState(() => shouldPlayIntro({ alreadyRan: introAlreadyRan(), enabled: storedEnabled(), reducedMotion }))
    const [over, setOver] = React.useState(false)
    React.useEffect(() => {
        markIntroRan()
        if (!shouldPlaySound({ play, soundEnabled: soundSwitch })) releaseSting()
        // held for a film that reduced motion then ruled out
        if (!play) releaseSplash()
    }, [play])
    const end = React.useCallback(() => setOver(true), [])
    const ready = useAppReady(play && !over)
    if (!play || over) return null
    return <IntroFilm onEnd={end} ready={ready} />
}

const STATUS_KEY = [API_ENDPOINTS.STATUS.GetStatus.key]
/** What Home shows its skeleton for (home-screen.tsx: library collection and home items) */
const HOME_KEYS = [[API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key], [API_ENDPOINTS.STATUS.GetHomeItems.key]]

function homeQueryState(cache: ReturnType<typeof queryClient.getQueryCache>, key: string[]) {
    const query = cache.find({ queryKey: key, exact: true })
    return query && { active: query.isActive(), status: query.state.status, fetchStatus: query.state.fetchStatus }
}

/** The app below has loaded its first page (lib/start-intro/start-intro.ts nextQuietSince, homeQueriesDone): watched in the query cache */
function useAppReady(active: boolean) {
    const [ready, setReady] = React.useState(false)
    React.useEffect(() => {
        if (!active || ready) return
        const cache = queryClient.getQueryCache()
        let quietSince: number | null = null
        let timer: ReturnType<typeof setTimeout> | undefined
        let unsubscribe = () => {}
        const check = () => {
            const now = Date.now()
            quietSince = nextQuietSince(quietSince, {
                statusSettled: querySettled(queryClient.getQueryState(STATUS_KEY)?.status),
                fetching: queryClient.isFetching(),
                home: homeQueriesDone(HOME_KEYS.map(key => homeQueryState(cache, key))),
            }, now)
            clearTimeout(timer)
            if (quietSince === null) return
            if (appIsReady(quietSince, now)) {
                unsubscribe()
                setReady(true)
                return
            }
            timer = setTimeout(check, quietSince + INTRO_TIMELINE.readyQuiet - now)
        }
        unsubscribe = cache.subscribe(check)
        check()
        return () => {
            unsubscribe()
            clearTimeout(timer)
        }
    }, [active, ready])
    return ready
}

const timing = (to: number, duration: number, easing = E_STD) => withTiming(to, { duration, easing })

function IntroFilm({ onEnd, ready }: { onEnd: () => void, ready: boolean }) {
    const { width } = useWindowDimensions()
    const phase = React.useRef<IntroPhase>("waiting")
    const startedAt = React.useRef(0)
    const logoScale = useSharedValue(START_SCALE)
    const dim = useSharedValue(0)
    const flash = useSharedValue(0)
    const tri = useSharedValue(1)
    const triGlow = useSharedValue(0)
    const triGlowScale = useSharedValue(0.6)
    const auraScale = useSharedValue(0.9)
    const auraOpacity = useSharedValue(0)
    const flare = useSharedValue(0)
    const burst = useSharedValue(0)
    const stage = useSharedValue(1)
    const word = useSharedValue(0)
    const sheen = useSharedValue(0)
    const bar = useSharedValue(0)
    const breath = useSharedValue(0)
    const breathA = useSharedValue(0)
    const breathB = useSharedValue(0)
    const triPulse = useSharedValue(0)
    const leave = useSharedValue(0)
    const film = useSharedValue<FilmState>(FILM_START)
    const mainClock = useSharedValue(0)
    const latestClock = useSharedValue(0)
    const hitClock = useSharedValue(0)

    const faded = React.useCallback(() => {
        phase.current = nextIntroPhase(phase.current, "faded")
        if (phase.current === "done") onEnd()
    }, [onEnd])

    // On the JS thread (see the top): the animations it starts still run on the UI thread
    const step = React.useCallback((event: FilmEvent) => {
        const { state, action } = introStep(film.get(), event)
        film.set(state)
        if (action === "idle") {
            // the quiet "still loading": the triangle's glow breathes, a sheen passes the logo every 3.2 s
            triPulse.set(withRepeat(timing(1, 1300, E_SINE), -1, true))
            sheen.set(withDelay(800, withRepeat(withSequence(
                withTiming(0, { duration: 0 }), timing(1, 600, E_STD), withDelay(2600, withTiming(1, { duration: 0 })),
            ), -1, false)))
        } else if (action === "leave" || action === "skipLeave") {
            // from where the fade stands: a tap during the normal fade only makes it faster
            const normal = action === "leave"
            leave.set(withTiming(1, { duration: normal ? INTRO_TIMELINE.leave : INTRO_TIMELINE.skipLeave, easing: normal ? E_ACC : E_STD }, finished => {
                "worklet"
                if (finished) scheduleOnRN(faded)
            }))
        }
    }, [faded, film, leave, sheen, triPulse])

    // The hit's pulse, on the JS thread: left out when it comes too late or the film was skipped
    const hit = React.useCallback(() => {
        if (film.get().stage === "skipped") return
        if (Date.now() - startedAt.current - (T_HIT - 30) > 120) return
        haptic("confirm")
    }, [film])

    const start = React.useCallback(() => {
        if (phase.current !== "waiting") return
        phase.current = nextIntroPhase(phase.current, "drawn")
        startedAt.current = Date.now()
        releaseSplash()
        if (shouldPlaySound({ play: true, soundEnabled: soundSwitch })) playSting()
        const h = T_HIT
        const press = h - 580
        logoScale.set(withDelay(press, withSequence(
            timing(0.515, 460), timing(0.5, 120, E_ACC), timing(1.06, 220, E_EMPH), timing(1, 320),
        )))
        dim.set(withDelay(press, withSequence(timing(0.62, 460), withDelay(120, withTiming(0, { duration: 60, easing: Easing.linear })))))
        flash.set(withDelay(h, withSequence(withTiming(0.95, { duration: 50, easing: Easing.linear }), timing(0, 380))))
        tri.set(withDelay(h - 120, withSequence(timing(0.72, 120, E_ACC), timing(1.35, 140, E_EMPH), timing(1, 300))))
        triGlow.set(withDelay(press, withSequence(timing(0.9, 460), withDelay(120, timing(0, 400, E_EXPO)))))
        triGlowScale.set(withDelay(press, withSequence(timing(1, 460), withDelay(120, timing(2.2, 400, E_EXPO)))))
        auraScale.set(withDelay(press, withSequence(timing(0.45, 460), timing(0.3, 120, E_ACC), timing(1.15, 420, E_EMPH), timing(1, 700))))
        auraOpacity.set(withDelay(press, withSequence(timing(0.4, 460), timing(0.55, 120, E_ACC), timing(0.85, 420, E_EMPH), timing(0.55, 700))))
        flare.set(withDelay(h, withSequence(timing(1, 70, E_EXPO), timing(2, 520))))
        burst.set(withDelay(h, timing(1, 520, E_EXPO)))
        stage.set(withDelay(h, withSequence(timing(1.035, 80, E_EXPO), timing(1, 370))))
        // linear: each letter takes its own part of it and eases it (emph)
        word.set(withDelay(h + 180, withTiming(1, { duration: LETTER_GAP * (WORD.length - 1) + LETTER_IN, easing: Easing.linear })))
        sheen.set(withDelay(h + 300, timing(1, 600)))
        bar.set(withDelay(h + 560, timing(1, 340, E_EMPH)))
        // the breathing starts within the main part and simply goes on while idle: no seam between the two
        const breathe = () => withRepeat(timing(1, BREATH, E_SINE), -1, true)
        breath.set(withDelay(h + 1120, breathe()))
        breathA.set(withDelay(h + 1120, breathe()))
        breathB.set(withDelay(h + 1120 + BREATH / 2, breathe()))
        // the clocks end on the UI thread and hand over to the JS thread
        hitClock.set(withDelay(h - 30, withTiming(1, { duration: 1 }, finished => {
            "worklet"
            if (finished) scheduleOnRN(hit)
        })))
        mainClock.set(withDelay(INTRO_TIMELINE.leaveStart, withTiming(1, { duration: 1 }, finished => {
            "worklet"
            if (finished) scheduleOnRN(step, "mainEnd")
        })))
        latestClock.set(withDelay(INTRO_TIMELINE.leaveLatest, withTiming(1, { duration: 1 }, finished => {
            "worklet"
            if (finished) scheduleOnRN(step, "latest")
        })))
    }, [auraOpacity, auraScale, bar, breath, breathA, breathB, burst, dim, flare, flash, hit, hitClock, latestClock, logoScale, mainClock, sheen, stage,
        step, tri, triGlow, triGlowScale, word])

    React.useEffect(() => {
        if (ready) step("ready")
    }, [ready, step])

    // the endless values and the clocks stop with the film
    React.useEffect(() => () => {
        for (const value of [breath, breathA, breathB, triPulse, sheen, mainClock, latestClock, hitClock]) cancelAnimation(value)
    }, [breath, breathA, breathB, hitClock, latestClock, mainClock, sheen, triPulse])

    // The logo's first frame starts the film (Image onDisplay); without that report the film starts by itself
    React.useEffect(() => {
        const fallback = setTimeout(start, INTRO_TIMELINE.splashFallback)
        return () => clearTimeout(fallback)
    }, [start])

    const skip = React.useCallback(() => {
        const next = nextIntroPhase(phase.current, "skip")
        if (next === phase.current) return
        const beforeHit = phase.current === "waiting" || Date.now() - startedAt.current < T_HIT
        phase.current = next
        if (next === "done") {
            releaseSting()
            releaseSplash()
            onEnd()
            return
        }
        if (beforeHit) cancelAnimation(hitClock)
        fadeSting(beforeHit ? 120 : 250)
        step("skip")
    }, [hitClock, onEnd, step])

    const veilStyle = useAnimatedStyle(() => ({ opacity: interpolate(leave.get(), [0, 0.3, 1], [1, 1, 0]) }))
    const stageStyle = useAnimatedStyle(() => ({ transform: [{ scale: stage.get() }] }))
    const logoStyle = useAnimatedStyle(() => ({
        opacity: interpolate(leave.get(), [0, 0.7], [1, 0], "clamp"),
        transform: [{ scale: logoScale.get() * (1 + 0.025 * breath.get()) * (1 + 0.6 * leave.get()) }],
    }))
    const dimStyle = useAnimatedStyle(() => ({ opacity: dim.get() }))
    const flashStyle = useAnimatedStyle(() => ({ opacity: flash.get() }))
    const triStyle = useAnimatedStyle(() => ({ transform: [{ scale: tri.get() }] }))
    const glowStyle = useAnimatedStyle(() => ({
        opacity: Math.min(1, triGlow.get() + 0.5 * triPulse.get()),
        transform: [{ scale: triGlowScale.get() }],
    }))
    const sheenStyle = useAnimatedStyle(() => {
        const s = sheen.get()
        return { opacity: s > 0 && s < 1 ? 1 : 0, transform: [{ translateX: -130 + 260 * s }, { rotate: "20deg" }] }
    })
    const flareStyle = useAnimatedStyle(() => {
        const p = flare.get()
        if (p <= 1) return { opacity: p, transform: [{ scaleX: 0.05 + 0.95 * p }, { scaleY: 1 }] }
        const q = p - 1
        return { opacity: 1 - q, transform: [{ scaleX: 1 + 0.25 * q }, { scaleY: 1 - 0.7 * q }] }
    })
    const textOut = useAnimatedStyle(() => ({
        opacity: interpolate(leave.get(), [0, 0.35], [1, 0], "clamp"),
        transform: [{ translateY: 8 * leave.get() }],
    }))
    const barStyle = useAnimatedStyle(() => ({ opacity: bar.get(), transform: [{ scaleX: bar.get() }] }))

    const flareWidth = width + 80
    return (
        <Animated.View style={[styles.veil, veilStyle]} renderToHardwareTextureAndroid
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Pressable style={styles.fill} onPressIn={skip}>
                <Animated.View style={[styles.fill, styles.center, stageStyle]}>
                    {/* C: the screen's centre = the logo's centre; every layer hangs on this point */}
                    <View style={styles.anchor}>
                        <Aura id="a" dx={-36} dy={-28} scale={auraScale} opacity={auraOpacity} breath={breathA} leave={leave}
                            stops={[[0, PINK, 0.5], [0.4, VIOLET, 0.24], [1, VIOLET, 0]]} />
                        <Aura id="b" dx={36} dy={28} scale={auraScale} opacity={auraOpacity} breath={breathB} leave={leave}
                            stops={[[0, ORANGE, 0.38], [0.45, PINK, 0.16], [1, PINK, 0]]} />
                        {SPEEDLINES.map(([angle, len, delay, color]) =>
                            <Speedline key={angle} angle={angle} len={len} delay={delay} color={color} burst={burst} />)}
                        <Animated.View style={[styles.flare, { width: flareWidth, left: -flareWidth / 2 }, flareStyle]} renderToHardwareTextureAndroid>
                            <Svg width={flareWidth} height={3}>
                                <Defs>
                                    <LinearGradient id="flare" x1="0" y1="0" x2="1" y2="0">
                                        <Stop offset="0" stopColor={WHITE} stopOpacity={0} />
                                        <Stop offset="0.35" stopColor={PINK} stopOpacity={0.9} />
                                        <Stop offset="0.5" stopColor={WHITE} stopOpacity={1} />
                                        <Stop offset="0.65" stopColor={ORANGE} stopOpacity={0.9} />
                                        <Stop offset="1" stopColor={WHITE} stopOpacity={0} />
                                    </LinearGradient>
                                </Defs>
                                <Rect width={flareWidth} height={3} fill="url(#flare)" />
                            </Svg>
                        </Animated.View>
                        <Animated.View style={[styles.logoBox, logoStyle]}>
                            <Image source={require("../../../assets/images/splash-icon.png")} style={styles.logo} contentFit="contain"
                                priority="high" onDisplay={start} onError={start} />
                            <Animated.View style={[styles.logoCover, { backgroundColor: BG }, dimStyle]} />
                            <Animated.View style={[styles.logoCover, { backgroundColor: WHITE }, flashStyle]} />
                            <View style={[styles.logoCover, styles.clip]}>
                                <Animated.View style={[styles.sheen, sheenStyle]} renderToHardwareTextureAndroid>
                                    <Svg width={52} height={220}>
                                        <Defs>
                                            <LinearGradient id="sheen" x1="0" y1="0" x2="1" y2="0">
                                                <Stop offset="0" stopColor={WHITE} stopOpacity={0} />
                                                <Stop offset="0.5" stopColor={WHITE} stopOpacity={0.5} />
                                                <Stop offset="1" stopColor={WHITE} stopOpacity={0} />
                                            </LinearGradient>
                                        </Defs>
                                        <Rect width={52} height={220} fill="url(#sheen)" />
                                    </Svg>
                                </Animated.View>
                            </View>
                            <Animated.View style={[styles.glow, glowStyle]} renderToHardwareTextureAndroid>
                                <Svg width={GLOW_BOX} height={GLOW_BOX}>
                                    <Defs>
                                        <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
                                            <Stop offset="0" stopColor={WHITE} stopOpacity={0.9} />
                                            <Stop offset="0.4" stopColor={PINK} stopOpacity={0.45} />
                                            <Stop offset="1" stopColor={PINK} stopOpacity={0} />
                                        </RadialGradient>
                                    </Defs>
                                    <Circle cx={GLOW_BOX / 2} cy={GLOW_BOX / 2} r={GLOW_BOX / 2} fill="url(#glow)" />
                                </Svg>
                            </Animated.View>
                            <Animated.View style={[styles.tri, triStyle]}>
                                <Svg width={TRI_BOX} height={TRI_BOX} viewBox={`${49.5 - TRI_GRID / 2} ${74.7 - TRI_GRID / 2} ${TRI_GRID} ${TRI_GRID}`}>
                                    <Path d="M46.6 69.3 L46.6 80.1 L55.9 74.7 Z" fill={WHITE} stroke={WHITE} strokeWidth={2} strokeLinejoin="round" />
                                </Svg>
                            </Animated.View>
                        </Animated.View>
                        <Animated.View style={[styles.word, textOut]}>
                            {WORD.map((letter, i) => <Letter key={i} index={i} letter={letter} word={word} />)}
                        </Animated.View>
                        <Animated.View style={[styles.barBox, textOut]}>
                            <Animated.View style={[styles.bar, barStyle]}>
                                <Svg width={28} height={2}>
                                    <Defs>
                                        <LinearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
                                            <Stop offset="0" stopColor={VIOLET} />
                                            <Stop offset="0.5" stopColor={PINK} />
                                            <Stop offset="1" stopColor={ORANGE} />
                                        </LinearGradient>
                                    </Defs>
                                    <Rect width={28} height={2} rx={1} fill="url(#bar)" />
                                </Svg>
                            </Animated.View>
                        </Animated.View>
                    </View>
                </Animated.View>
            </Pressable>
        </Animated.View>
    )
}

type AuraProps = {
    id: string, dx: number, dy: number, stops: [number, string, number][],
    scale: SharedValue<number>, opacity: SharedValue<number>, breath: SharedValue<number>, leave: SharedValue<number>,
}

/** A soft colour cloud behind the logo: a static 260 dp texture, scaled up twice */
function Aura({ id, dx, dy, stops, scale, opacity, breath, leave }: AuraProps) {
    const style = useAnimatedStyle(() => ({
        opacity: opacity.get() * (1 + 0.35 * breath.get()) * (1 - leave.get()),
        transform: [{ scale: 2 * scale.get() * (1 + 0.12 * breath.get()) * (1 + 0.8 * leave.get()) }],
    }))
    return (
        <Animated.View style={[styles.aura, { left: dx - AURA_BOX / 2, top: dy - AURA_BOX / 2 }, style]} renderToHardwareTextureAndroid>
            <Svg width={AURA_BOX} height={AURA_BOX}>
                <Defs>
                    <RadialGradient id={`aura-${id}`} cx="50%" cy="50%" r="50%">
                        {stops.map(([offset, color, alpha]) => <Stop key={offset} offset={offset} stopColor={color} stopOpacity={alpha} />)}
                    </RadialGradient>
                </Defs>
                <Circle cx={AURA_BOX / 2} cy={AURA_BOX / 2} r={AURA_BOX / 2} fill={`url(#aura-${id})`} />
            </Svg>
        </Animated.View>
    )
}

function Speedline({ angle, len, delay, color, burst }: { angle: number, len: number, delay: number, color: string, burst: SharedValue<number> }) {
    const style = useAnimatedStyle(() => {
        const p = Math.min(1, Math.max(0, (burst.get() - delay) / (1 - delay)))
        return {
            opacity: interpolate(p, [0, 0.15, 0.6, 1], [0, 0.9, 0.5, 0]),
            transform: [{ translateY: -(78 + (60 + 1.6 * len) * p) }, { scaleY: interpolate(p, [0, 0.3, 1], [0.4, 1, 0.15]) }],
        }
    })
    return (
        <View style={[styles.hull, { transform: [{ rotate: `${angle}deg` }] }]}>
            <Animated.View style={[styles.line, { height: len, top: -len / 2, backgroundColor: color }, style]} />
        </View>
    )
}

function Letter({ index, letter, word }: { index: number, letter: string, word: SharedValue<number> }) {
    const style = useAnimatedStyle(() => {
        const total = LETTER_GAP * (WORD.length - 1) + LETTER_IN
        const p = emph((word.get() * total - LETTER_GAP * index) / LETTER_IN)
        return { opacity: p, transform: [{ translateY: 16 * (1 - p) }] }
    })
    return (
        <Animated.View style={style}>
            <Text style={styles.letter} allowFontScaling={false}>{letter}</Text>
        </Animated.View>
    )
}

const styles = StyleSheet.create({
    veil: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: BG },
    fill: { flex: 1 },
    center: { alignItems: "center", justifyContent: "center" },
    anchor: { width: 0, height: 0 },
    aura: { position: "absolute", width: AURA_BOX, height: AURA_BOX },
    hull: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
    line: { position: "absolute", left: -1.25, width: 2.5, borderRadius: 1.25 },
    flare: { position: "absolute", top: -1.5, height: 3 },
    logoBox: { position: "absolute", left: -INTRO_LOGO_SIZE / 2, top: -INTRO_LOGO_SIZE / 2, width: INTRO_LOGO_SIZE, height: INTRO_LOGO_SIZE },
    logo: { width: INTRO_LOGO_SIZE, height: INTRO_LOGO_SIZE },
    logoCover: { position: "absolute", left: 0, top: 0, width: INTRO_LOGO_SIZE, height: INTRO_LOGO_SIZE, borderRadius: LOGO_RADIUS },
    clip: { overflow: "hidden" },
    sheen: { position: "absolute", left: (INTRO_LOGO_SIZE - 52) / 2, top: (INTRO_LOGO_SIZE - 220) / 2, width: 52, height: 220 },
    glow: { position: "absolute", left: TRI_X - GLOW_BOX / 2, top: TRI_Y - GLOW_BOX / 2, width: GLOW_BOX, height: GLOW_BOX },
    tri: { position: "absolute", left: TRI_X - TRI_BOX / 2, top: TRI_Y - TRI_BOX / 2, width: TRI_BOX, height: TRI_BOX },
    word: { position: "absolute", left: -160, top: WORD_TOP, width: 320, height: WORD_LINE, flexDirection: "row", justifyContent: "center", gap: 10 },
    letter: { color: TEXT, fontSize: 18, lineHeight: WORD_LINE, fontWeight: "700" },
    barBox: { position: "absolute", left: -14, top: WORD_TOP + WORD_LINE + 12, width: 28, height: 2 },
    bar: { width: 28, height: 2 },
})

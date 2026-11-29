import { Text } from "@/components/ui/text/text"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import {
    appIsReady, FILM_START, homeQueriesDone, INTRO_LOGO_SIZE, INTRO_TIMELINE, introAlreadyRan, introStep, markIntroRan, nextIntroPhase, nextQuietSince,
    querySettled, shouldHoldSplash, shouldPlayIntro, SPLASH_BACKGROUND, SPLASH_LOGO_WIDTH, START_ANIMATION_KEY, startAnimationEnabled,
    type FilmEvent, type FilmState, type IntroPhase,
} from "@/lib/start-intro/start-intro"
import { queryClient } from "@/main/client-providers"
import { readStoredJSON } from "@/lib/storage"
import { useThemeColors } from "@/lib/theme/appearance"
import { Image } from "expo-image"
import * as SplashScreen from "expo-splash-screen"
import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import Animated, {
    cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
    type SharedValue,
} from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

/*
 * start-intro.tsx: the film after the system splash on a cold start (rules and times: lib/start-intro/start-intro.ts).
 * It lies over the whole app, which loads below it meanwhile, and begins as the splash's own picture (same background,
 * same logo, same place and size): the logo grows, two rings in the accent colour leave it, the name comes in below,
 * then the film fades with a small push forward and the app is there, already loaded: while it still loads, the rings go
 * on calmly (at most until INTRO_TIMELINE.leaveLatest). A tap ends it at once.
 * Only opacity and transform move, all of it on the UI thread: the busy JS thread of a starting app does not stutter it.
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

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1)
const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1)
const START_SCALE = SPLASH_LOGO_WIDTH / INTRO_LOGO_SIZE
/** How far the picture comes forward while the film fades */
const LEAVE_PUSH = 0.14
const RING_END_SCALE = 2.4
const RING_PEAK_OPACITY = 0.45

/** Last child of the root layout, above the navigator. Renders nothing unless this start plays the film. */
export function StartIntro() {
    const reducedMotion = useReducedMotion()
    const [play] = React.useState(() => shouldPlayIntro({ alreadyRan: introAlreadyRan(), enabled: storedEnabled(), reducedMotion }))
    const [over, setOver] = React.useState(false)
    React.useEffect(() => {
        markIntroRan()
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

function IntroFilm({ onEnd, ready }: { onEnd: () => void, ready: boolean }) {
    const { smAccent } = useThemeColors()
    const phase = React.useRef<IntroPhase>("waiting")
    const logo = useSharedValue(0)
    const ringA = useSharedValue(0)
    const ringB = useSharedValue(0)
    const word = useSharedValue(0)
    const veil = useSharedValue(1)
    const film = useSharedValue<FilmState>(FILM_START)
    const mainClock = useSharedValue(0)
    const latestClock = useSharedValue(0)

    const faded = React.useCallback(() => {
        phase.current = nextIntroPhase(phase.current, "faded")
        if (phase.current === "done") onEnd()
    }, [onEnd])

    // On the JS thread: the UI-thread version called the imported introStep as a plain JS function there and the app
    // crashed ("Tried to synchronously call a Remote Function") at the end of the main part. The animations it starts
    // still run on the UI thread; only the decision hops over, so a busy JS thread at most delays the next step a little.
    const step = React.useCallback((event: FilmEvent) => {
        const { state, action } = introStep(film.get(), event)
        film.set(state)
        if (action === "idle") {
            const t = INTRO_TIMELINE
            const travel = () => withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: t.idleRing, easing: EASE_OUT }))
            ringA.set(withRepeat(travel(), -1, false))
            ringB.set(withDelay(t.idleRing / 2, withRepeat(travel(), -1, false)))
        } else if (action === "leave" || action === "skipLeave") {
            // from where the fade stands: a tap during the normal fade only makes it faster
            const leave = action === "leave"
            veil.set(withTiming(0, { duration: leave ? INTRO_TIMELINE.leave : INTRO_TIMELINE.skipLeave, easing: leave ? EASE_IN_OUT : EASE_OUT }, finished => {
                "worklet"
                if (finished) scheduleOnRN(faded)
            }))
        }
    }, [faded, film, ringA, ringB, veil])

    const start = React.useCallback(() => {
        if (phase.current !== "waiting") return
        phase.current = nextIntroPhase(phase.current, "drawn")
        releaseSplash()
        const t = INTRO_TIMELINE
        logo.set(withDelay(t.hold, withTiming(1, { duration: t.logoGrow, easing: EASE_IN_OUT })))
        ringA.set(withDelay(t.ringStart, withTiming(1, { duration: t.ringTravel, easing: EASE_OUT })))
        ringB.set(withDelay(t.ringStart + t.ringGap, withTiming(1, { duration: t.ringTravel, easing: EASE_OUT })))
        word.set(withDelay(t.wordStart, withTiming(1, { duration: t.wordIn, easing: EASE_OUT })))
        // the clocks end on the UI thread and hand the event to `step` on the JS thread
        mainClock.set(withDelay(t.leaveStart, withTiming(1, { duration: 1 }, finished => {
            "worklet"
            if (finished) scheduleOnRN(step, "mainEnd")
        })))
        latestClock.set(withDelay(t.leaveLatest, withTiming(1, { duration: 1 }, finished => {
            "worklet"
            if (finished) scheduleOnRN(step, "latest")
        })))
    }, [latestClock, logo, mainClock, ringA, ringB, step, word])

    React.useEffect(() => {
        if (ready) step("ready")
    }, [ready, step])

    // the calm rings repeat without end: stopped with the film
    React.useEffect(() => () => {
        for (const value of [ringA, ringB, mainClock, latestClock]) cancelAnimation(value)
    }, [latestClock, mainClock, ringA, ringB])

    // The logo's first frame starts the film (Image onDisplay); without that report the film starts by itself
    React.useEffect(() => {
        const fallback = setTimeout(start, INTRO_TIMELINE.splashFallback)
        return () => clearTimeout(fallback)
    }, [start])

    const skip = React.useCallback(() => {
        const next = nextIntroPhase(phase.current, "skip")
        if (next === phase.current) return
        phase.current = next
        if (next === "done") {
            releaseSplash()
            onEnd()
            return
        }
        step("skip")
    }, [onEnd, step])

    const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }))
    const logoStyle = useAnimatedStyle(() => ({
        transform: [{ scale: (START_SCALE + (1 - START_SCALE) * logo.get()) * (1 + LEAVE_PUSH * (1 - veil.get())) }],
    }))
    const wordStyle = useAnimatedStyle(() => ({
        opacity: word.get(),
        transform: [{ translateY: (1 - word.get()) * 8 }],
    }))

    return (
        <Animated.View style={[styles.veil, veilStyle]} renderToHardwareTextureAndroid
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Pressable style={styles.center} onPressIn={skip}>
                <View style={styles.stage}>
                    <Ring progress={ringA} color={smAccent} />
                    <Ring progress={ringB} color={smAccent} />
                    <Animated.View style={logoStyle}>
                        <Image source={require("../../../assets/images/splash-icon.png")} style={styles.logo} contentFit="contain"
                            priority="high" onDisplay={start} onError={start} />
                    </Animated.View>
                    <Animated.View style={[styles.word, wordStyle]}>
                        <Text style={styles.wordText} numberOfLines={1}>SEANIME</Text>
                    </Animated.View>
                </View>
            </Pressable>
        </Animated.View>
    )
}

function Ring({ progress, color }: { progress: SharedValue<number>, color: string }) {
    const style = useAnimatedStyle(() => {
        const p = progress.get()
        return {
            opacity: interpolate(p, [0, 0.2, 1], [0, RING_PEAK_OPACITY, 0]),
            transform: [{ scale: START_SCALE + (RING_END_SCALE - START_SCALE) * p }],
        }
    })
    return <Animated.View style={[styles.ring, { borderColor: color }, style]} />
}

const WORD_TRACKING = 9
const styles = StyleSheet.create({
    veil: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: SPLASH_BACKGROUND },
    center: { flex: 1, alignItems: "center", justifyContent: "center" },
    // exactly the logo's box, so the logo sits in the window's centre like the splash's; ring and name hang on it
    stage: { width: INTRO_LOGO_SIZE, height: INTRO_LOGO_SIZE, alignItems: "center", justifyContent: "center" },
    logo: { width: INTRO_LOGO_SIZE, height: INTRO_LOGO_SIZE },
    ring: { position: "absolute", width: INTRO_LOGO_SIZE, height: INTRO_LOGO_SIZE, borderRadius: INTRO_LOGO_SIZE / 2, borderWidth: 1.5 },
    word: { position: "absolute", top: INTRO_LOGO_SIZE + 14, width: 320, alignItems: "center" },
    // the tracking also follows the last letter: the same space in front keeps the word centred
    wordText: { color: "#f2f2f2", fontSize: 15, fontWeight: "600", letterSpacing: WORD_TRACKING, paddingLeft: WORD_TRACKING },
})

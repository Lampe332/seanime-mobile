import { Text } from "@/components/ui/text/text"
import {
    INTRO_LOGO_SIZE, INTRO_TIMELINE, introAlreadyRan, markIntroRan, nextIntroPhase, shouldHoldSplash, shouldPlayIntro, SPLASH_BACKGROUND,
    SPLASH_LOGO_WIDTH, START_ANIMATION_KEY, startAnimationEnabled, type IntroPhase,
} from "@/lib/start-intro/start-intro"
import { readStoredJSON } from "@/lib/storage"
import { useThemeColors } from "@/lib/theme/appearance"
import { Image } from "expo-image"
import * as SplashScreen from "expo-splash-screen"
import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

/*
 * start-intro.tsx: the film after the system splash on a cold start (rules and times: lib/start-intro/start-intro.ts).
 * It lies over the whole app, which loads below it meanwhile, and begins as the splash's own picture (same background,
 * same logo, same place and size): the logo grows, two rings in the accent colour leave it, the name comes in below,
 * then the film fades with a small push forward and the app is there. A tap ends it at once.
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
    if (!play || over) return null
    return <IntroFilm onEnd={end} />
}

function IntroFilm({ onEnd }: { onEnd: () => void }) {
    const { smAccent } = useThemeColors()
    const phase = React.useRef<IntroPhase>("waiting")
    const logo = useSharedValue(0)
    const ringA = useSharedValue(0)
    const ringB = useSharedValue(0)
    const word = useSharedValue(0)
    const veil = useSharedValue(1)

    const faded = React.useCallback(() => {
        phase.current = nextIntroPhase(phase.current, "faded")
        if (phase.current === "done") onEnd()
    }, [onEnd])

    const start = React.useCallback(() => {
        if (phase.current !== "waiting") return
        phase.current = nextIntroPhase(phase.current, "drawn")
        releaseSplash()
        const t = INTRO_TIMELINE
        logo.set(withDelay(t.hold, withTiming(1, { duration: t.logoGrow, easing: EASE_IN_OUT })))
        ringA.set(withDelay(t.ringStart, withTiming(1, { duration: t.ringTravel, easing: EASE_OUT })))
        ringB.set(withDelay(t.ringStart + t.ringGap, withTiming(1, { duration: t.ringTravel, easing: EASE_OUT })))
        word.set(withDelay(t.wordStart, withTiming(1, { duration: t.wordIn, easing: EASE_OUT })))
        veil.set(withDelay(t.leaveStart, withTiming(0, { duration: t.leave, easing: EASE_IN_OUT }, finished => {
            if (finished) scheduleOnRN(faded)
        })))
    }, [faded, logo, ringA, ringB, word, veil])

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
        // from where the fade stands: a tap during the normal fade only makes it faster
        veil.set(withTiming(0, { duration: INTRO_TIMELINE.skipLeave, easing: EASE_OUT }, finished => {
            if (finished) scheduleOnRN(faded)
        }))
    }, [faded, onEnd, veil])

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

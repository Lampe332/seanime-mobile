import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { haptic } from "@/lib/feedback"
import {
    appIsReady, fadedVolume, homeQueriesDone, INTRO_TIMELINE, INTRO_VIDEO, introAlreadyRan, introStep, introVideoSize, loopTurn, mainPartOver,
    markIntroRan, nextIntroPhase, nextQuietSince, querySettled, shouldHoldSplash, shouldPlayIntro, shouldPlaySound, SPLASH_BACKGROUND,
    START_ANIMATION_KEY, START_SOUND_KEY, startAnimationEnabled, FILM_START, type FilmEvent, type FilmState, type IntroPhase, type LoopPlayer,
} from "@/lib/start-intro/start-intro"
import { queryClient } from "@/main/client-providers"
import { readStoredJSON } from "@/lib/storage"
import * as SplashScreen from "expo-splash-screen"
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video"
import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

/*
 * start-intro.tsx: the intro video after the system splash on a cold start (rules and times: lib/start-intro/start-intro.ts).
 * It lies over the whole app, which loads below it meanwhile, and begins as the splash's own picture (frame 0). The main
 * part plays to 4.5 s; an app not ready by then gets the seamless loop of 4.5..6.5 s, then a soft fade onto Home.
 * The steps run on the JS thread; the one worklet callback (the fade) only hands over with scheduleOnRN (an imported
 * function called there crashed every cold start once).
 */

const INTRO_SOURCE = require("../../../assets/intro/intro.mp4")
const VIDEO_SIZE = introVideoSize()
const FADE_STEPS = 6

const storedEnabled = () => startAnimationEnabled(readStoredJSON<unknown>(START_ANIMATION_KEY, true))
const soundSwitch = startAnimationEnabled(readStoredJSON<unknown>(START_SOUND_KEY, true))

/*
 * The system splash stays until the video's first frame is drawn (VideoView onFirstFrameRender): expo-router would let
 * it go on the first layout, before the decoder has a picture, a blink of an empty screen. Asked once per process.
 */
const holdsSplash = shouldHoldSplash({ alreadyRan: introAlreadyRan(), enabled: storedEnabled() })
if (holdsSplash) SplashScreen.preventAutoHideAsync().catch(() => {})
let splashReleased = false
function releaseSplash() {
    if (!holdsSplash || splashReleased) return
    splashReleased = true
    SplashScreen.hide()
}

/** Both players: mixed with whatever else plays (music goes on, as with the old intro's sound), never in the background */
function setupPlayer(player: VideoPlayer, muted: boolean) {
    player.audioMixingMode = "mixWithOthers"
    player.staysActiveInBackground = false
    player.showNowPlayingNotification = false
    player.muted = muted
}

/** Last child of the root layout, above the navigator. Renders nothing unless this start plays the intro. */
export function StartIntro() {
    const reducedMotion = useReducedMotion()
    const [play] = React.useState(() => shouldPlayIntro({ alreadyRan: introAlreadyRan(), enabled: storedEnabled(), reducedMotion }))
    const [over, setOver] = React.useState(false)
    React.useEffect(() => {
        markIntroRan()
        // held for an intro that reduced motion then ruled out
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

const E_ACC = Easing.bezier(0.3, 0, 1, 1)
const E_STD = Easing.bezier(0.4, 0, 0.2, 1)

function IntroFilm({ onEnd, ready }: { onEnd: () => void, ready: boolean }) {
    // a: plays from frame 0 with sound; b: the loop's second player, loaded only once the loop is needed
    const a = useVideoPlayer(INTRO_SOURCE, player => {
        setupPlayer(player, !shouldPlaySound({ play: true, soundEnabled: soundSwitch }))
        player.timeUpdateEventInterval = 0.05
        player.play()
    })
    const b = useVideoPlayer(null, player => setupPlayer(player, true))
    const phase = React.useRef<IntroPhase>("waiting")
    const film = React.useRef<FilmState>(FILM_START)
    const mainSent = React.useRef(false)
    const hitDone = React.useRef(false)
    const shown = React.useRef<LoopPlayer>("a")
    const timers = React.useRef<ReturnType<typeof setTimeout>[]>([])
    const leave = useSharedValue(0)
    const front = useSharedValue(0)

    const later = React.useCallback((fn: () => void, ms: number) => {
        timers.current.push(setTimeout(fn, ms))
    }, [])
    React.useEffect(() => {
        const list = timers.current
        return () => list.forEach(clearTimeout)
    }, [])

    const faded = React.useCallback(() => {
        phase.current = nextIntroPhase(phase.current, "faded")
        if (phase.current === "done") onEnd()
    }, [onEnd])

    const step = React.useCallback((event: FilmEvent) => {
        const { state, action } = introStep(film.current, event)
        film.current = state
        if (action === "idle") {
            // the loop: b waits paused on frame 270, decoded, until a reaches the end (loopTurn)
            b.replaceAsync(INTRO_SOURCE).then(() => {
                b.currentTime = INTRO_VIDEO.loopStart
            }).catch(() => {})
        } else if (action === "leave" || action === "skipLeave") {
            // from where the fade stands: a tap during the normal fade only makes it faster
            const normal = action === "leave"
            leave.set(withTiming(1, { duration: normal ? INTRO_TIMELINE.leave : INTRO_TIMELINE.skipLeave, easing: normal ? E_ACC : E_STD }, finished => {
                "worklet"
                if (finished) scheduleOnRN(faded)
            }))
        }
    }, [b, faded, leave])

    const start = React.useCallback(() => {
        if (phase.current !== "waiting") return
        phase.current = nextIntroPhase(phase.current, "drawn")
        releaseSplash()
        later(() => step("latest"), INTRO_TIMELINE.leaveLatest)
    }, [later, step])

    const skip = React.useCallback(() => {
        const next = nextIntroPhase(phase.current, "skip")
        if (next === phase.current) return
        phase.current = next
        if (next === "done") {
            releaseSplash()
            onEnd()
            return
        }
        // the sound goes down in a few steps on the JS thread while the picture fades
        const volume = a.volume
        for (let k = 1; k <= FADE_STEPS; k++) {
            later(() => {
                try {
                    a.volume = fadedVolume(volume, k, FADE_STEPS)
                }
                catch {
                    // released already
                }
            }, INTRO_TIMELINE.skipLeave * k / FADE_STEPS)
        }
        step("skip")
    }, [a, later, onEnd, step])

    React.useEffect(() => {
        if (ready) step("ready")
    }, [ready, step])

    // No first frame in time: nothing of the intro was seen, the app shows at once
    React.useEffect(() => {
        later(() => {
            if (phase.current === "waiting") skip()
        }, INTRO_TIMELINE.firstFrameLatest)
    }, [later, skip])

    React.useEffect(() => {
        const time = a.addListener("timeUpdate", ({ currentTime }) => {
            if (shown.current !== "a") return
            if (!hitDone.current && currentTime >= INTRO_VIDEO.hit) {
                hitDone.current = true
                // the boom's pulse, left out when it comes late or the intro was skipped
                if (currentTime - INTRO_VIDEO.hit < 0.12 && phase.current === "playing") haptic("confirm")
            }
            if (!mainSent.current && mainPartOver(currentTime)) {
                mainSent.current = true
                step("mainEnd")
            }
        })
        const turn = (who: LoopPlayer) => () => {
            if (who !== shown.current) return
            if (!mainSent.current) {
                mainSent.current = true
                step("mainEnd")
            }
            const waiting = who === "a" ? b : a
            const { show, rewind } = loopTurn(who, waiting.status === "readyToPlay" && waiting.currentTime < INTRO_VIDEO.loopStart + 0.05)
            const next = show === "a" ? a : b
            const back = rewind === "a" ? a : b
            try {
                if (show !== rewind) {
                    // frame 389 → frame 270 of the other player: no seek on screen
                    next.play()
                    front.set(show === "b" ? 1 : 0)
                    back.pause()
                }
                back.muted = true
                back.currentTime = INTRO_VIDEO.loopStart
                if (show === rewind) back.play()
                shown.current = show
            }
            catch {
                // released already
            }
        }
        const endA = a.addListener("playToEnd", turn("a"))
        const endB = b.addListener("playToEnd", turn("b"))
        const failed = a.addListener("statusChange", ({ status }) => {
            if (status === "error") skip()
        })
        return () => {
            time.remove()
            endA.remove()
            endB.remove()
            failed.remove()
        }
    }, [a, b, front, skip, step])

    const veilStyle = useAnimatedStyle(() => ({ opacity: 1 - leave.get() }))
    const bStyle = useAnimatedStyle(() => ({ opacity: front.get() }))

    // textureView: a SurfaceView would ignore the fade's opacity and the second player's cover
    return (
        <Animated.View style={[styles.veil, veilStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Pressable style={[styles.fill, styles.center]} onPressIn={skip}>
                {/* the screen's centre = the video's centre = the splash logo's centre (size: introVideoSize) */}
                <View style={styles.anchor} pointerEvents="none">
                    <VideoView player={a} style={styles.video} nativeControls={false} contentFit="contain" surfaceType="textureView"
                        allowsPictureInPicture={false} onFirstFrameRender={start} />
                    <Animated.View style={[styles.video, bStyle]}>
                        <VideoView player={b} style={styles.fill} nativeControls={false} contentFit="contain" surfaceType="textureView"
                            allowsPictureInPicture={false} />
                    </Animated.View>
                </View>
            </Pressable>
        </Animated.View>
    )
}

const styles = StyleSheet.create({
    veil: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: SPLASH_BACKGROUND },
    fill: { flex: 1 },
    center: { alignItems: "center", justifyContent: "center" },
    anchor: { width: 0, height: 0 },
    video: {
        position: "absolute", left: -VIDEO_SIZE / 2, top: -VIDEO_SIZE / 2, width: VIDEO_SIZE, height: VIDEO_SIZE,
        backgroundColor: SPLASH_BACKGROUND,
    },
})

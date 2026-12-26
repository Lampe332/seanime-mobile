import { API_ENDPOINTS } from "@/api/endpoints"
import { haptic } from "@/lib/device/feedback"
import {
    appIsReady, fadedVolume, firstFrame, firstFrameMissed, homeQueriesDone, INTRO_TIMELINE, INTRO_VIDEO, introAlreadyRan, introLook, introStep, introVideoSize,
    loopTurn, mainPartOver, markIntroRan, nextIntroPhase, nextQuietSince, querySettled, revealFrame, shouldHoldSplash, shouldPlayIntro,
    SPLASH_LOGO_WIDTH, START_ANIMATION_KEY, START_SOUND_KEY, startAnimationEnabled, FILM_START, type FilmEvent, type FilmState, type IntroPhase,
    type LoopPlayer,
} from "@/lib/start-intro/start-intro"
import { queryClient } from "@/shell/client-providers"
import { introOverAtom } from "@/lib/start-intro/start-intro-setting"
import { readStoredJSON } from "@/lib/storage"
import { Image } from "expo-image"
import * as SplashScreen from "expo-splash-screen"
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video"
import { useSetAtom } from "jotai"
import React from "react"
import { Pressable, StyleSheet, View } from "react-native"
import Animated, { Easing, makeMutable, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated"
import { useMotionMode } from "@/lib/theme/use-ui-settings"
import { usePalette } from "@/lib/theme/appearance"
import { scheduleOnRN } from "react-native-worklets"

/*
 * start-intro.tsx: the intro video after the system splash on a cold start (rules and times: lib/start-intro/start-intro.ts).
 * It lies over the whole app, which loads below it meanwhile, and begins as a cover that copies the system splash
 * (background, splash-icon.png at 76 dp, centred), so the splash goes unseen; the video's frame 0 is the same picture. The main
 * part plays to 3.5 s; an app not ready by then sees the video play on to 4.5 s and loop 4.5..6.5 s. Then the way in
 * (revealFrame): the film grows towards the viewer and fades while the page below (IntroStage, drawn all along) settles
 * in from slightly smaller. The steps run on the JS thread; the one worklet callback (the way in) only hands over with
 * scheduleOnRN (an imported non-worklet function called there crashed every cold start once); revealFrame is a worklet.
 */

/** The film per scheme (introLook): intro-light.mp4 is intro.mp4 re-rendered onto the light splash, frame for frame */
const INTRO_SOURCES = {
    dark: require("../../../assets/intro/intro.mp4"),
    light: require("../../../assets/intro/intro-light.mp4"),
}
/** The splash image of app.json (expo-splash-screen "image") */
const SPLASH_ICON = require("../../../assets/images/splash-icon.png")
const VIDEO_SIZE = introVideoSize()
const FADE_STEPS = 6

const storedEnabled = () => startAnimationEnabled(readStoredJSON<unknown>(START_ANIMATION_KEY, true))
const soundSwitch = startAnimationEnabled(readStoredJSON<unknown>(START_SOUND_KEY, true))

/*
 * The system splash stays only until the cover's logo has loaded (or coverLatest): expo-router would let it go on the
 * first layout, a blink of a screen without logo. Never until the video's first frame: a held splash keeps the window
 * from drawing (expo-splash-screen SplashScreenManager: OnPreDrawListener returns false), the video's TextureView then
 * never gets its surface and onFirstFrameRender never comes. Asked once per process.
 */
const holdsSplash = shouldHoldSplash({ alreadyRan: introAlreadyRan(), enabled: storedEnabled() })
if (holdsSplash) SplashScreen.preventAutoHideAsync().catch(() => {})
/** The way into the app, 0 = the film, 1 = the app (revealFrame): the page below waits small and unseen under the film */
const reveal = makeMutable(holdsSplash ? 0 : 1)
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

/** The film begins: sound (or not) and playback together, on the first drawn frame */
function startPlayer(player: VideoPlayer, muted: boolean) {
    try {
        player.muted = muted
        player.play()
    }
    catch {
        // released already
    }
}

/** Last child of the root layout, above the navigator. Renders nothing unless this start plays the intro. */
export function StartIntro() {
    const reducedMotion = useMotionMode() === "reduced"
    const [play] = React.useState(() => shouldPlayIntro({ alreadyRan: introAlreadyRan(), enabled: storedEnabled(), reducedMotion }))
    const [over, setOver] = React.useState(false)
    React.useEffect(() => {
        markIntroRan()
        // held for an intro that reduced motion then ruled out: the page below is shown as it is
        if (!play) {
            reveal.set(1)
            releaseSplash()
        }
    }, [play])
    const end = React.useCallback(() => setOver(true), [])
    const setIntroOver = useSetAtom(introOverAtom)
    React.useEffect(() => {
        if (!play || over) setIntroOver(true)
    }, [play, over, setIntroOver])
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

/** ease-out cubic: the way in moves at once and settles softly */
const E_REVEAL = Easing.out(Easing.cubic)

/*
 * The page below the intro (the root layout's navigator, whatever page it starts on): drawn all along under the film,
 * from slightly smaller and unseen into place on the way in (revealFrame). Without an intro it stands as it is.
 */
export function IntroStage({ children }: { children: React.ReactNode }) {
    const reducedMotion = useMotionMode() === "reduced"
    const style = useAnimatedStyle(() => {
        const f = revealFrame(reveal.get(), reducedMotion)
        return { opacity: f.appOpacity, transform: [{ scale: f.appScale }] }
    })
    return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>
}

function IntroFilm({ onEnd, ready }: { onEnd: () => void, ready: boolean }) {
    // a: loads paused and muted below the cover, plays from frame 0 (with sound) once that frame is drawn (start);
    // b: the loop's second player, loaded only once the loop is needed
    // the scheme of the start (applyStoredAppearance ran before the first render) holds for the film's life: no swap mid-film
    const { mode } = usePalette()
    const [look] = React.useState(() => introLook(mode))
    const source = INTRO_SOURCES[look.video]
    const a = useVideoPlayer(source, player => {
        setupPlayer(player, true)
        player.timeUpdateEventInterval = 0.05
    })
    const b = useVideoPlayer(null, player => setupPlayer(player, true))
    const phase = React.useRef<IntroPhase>("waiting")
    const film = React.useRef<FilmState>(FILM_START)
    const mainSent = React.useRef(false)
    const hitDone = React.useRef(false)
    const shown = React.useRef<LoopPlayer>("a")
    const coverShownAt = React.useRef<number | null>(null)
    const [covered, setCovered] = React.useState(true)
    const timers = React.useRef<ReturnType<typeof setTimeout>[]>([])
    const soundFade = React.useRef(0)
    const front = useSharedValue(0)
    const reducedMotion = useMotionMode() === "reduced"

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

    // the sound goes down in a few steps on the JS thread along with the way in; a newer fade (a tap) takes over
    const fadeSound = React.useCallback((duration: number) => {
        const run = ++soundFade.current
        let volume = 1
        try {
            volume = a.volume
        }
        catch {
            return
        }
        for (let k = 1; k <= FADE_STEPS; k++) {
            later(() => {
                if (run !== soundFade.current) return
                try {
                    a.volume = fadedVolume(volume, k, FADE_STEPS)
                }
                catch {
                    // released already
                }
            }, duration * k / FADE_STEPS)
        }
    }, [a, later])

    const step = React.useCallback((event: FilmEvent) => {
        const { state, action } = introStep(film.current, event)
        film.current = state
        if (action === "idle") {
            // the loop: b waits paused on frame 270, decoded, until a reaches the end (loopTurn)
            b.replaceAsync(source).then(() => {
                b.currentTime = INTRO_VIDEO.loopStart
            }).catch(() => {})
        } else if (action === "leave" || action === "skipLeave") {
            // from where the way in stands: a tap during it only makes it faster
            const duration = action === "leave" ? INTRO_TIMELINE.leave : INTRO_TIMELINE.skipLeave
            fadeSound(duration)
            reveal.set(withTiming(1, { duration, easing: E_REVEAL }, finished => {
                "worklet"
                if (finished) scheduleOnRN(faded)
            }))
        }
    }, [b, faded, fadeSound, source])

    // the first frame is drawn: only now the cover goes and the film plays, with its sound
    const start = React.useCallback(() => {
        const next = firstFrame(phase.current, soundSwitch)
        phase.current = next.phase
        if (!next.start) return
        releaseSplash()
        startPlayer(a, next.muted)
        setCovered(false)
        // a film that stopped on its way (another app in front for a moment, or one that took the sound) never reports its
        // end: the logo then stood there until a tap
        later(() => {
            if (mainSent.current) return
            mainSent.current = true
            step("mainEnd")
        }, INTRO_TIMELINE.mainLatest)
        later(() => step("latest"), INTRO_TIMELINE.leaveLatest)
    }, [a, later, step])

    // no first frame (in time): the cover fades onto the app, the video stays paused and silent
    const noFrame = React.useCallback(() => {
        const next = nextIntroPhase(phase.current, "noFrame")
        if (next === phase.current) return
        phase.current = next
        releaseSplash()
        step("noFrame")
    }, [step])

    // the cover is on screen: the splash goes, and the emergency brake counts from now
    const showCover = React.useCallback(() => {
        if (coverShownAt.current !== null) return
        const shownAt = Date.now()
        coverShownAt.current = shownAt
        releaseSplash()
        const brake = () => {
            if (phase.current !== "waiting") return
            const now = Date.now()
            if (firstFrameMissed(phase.current, shownAt, now)) noFrame()
            else later(brake, shownAt + INTRO_TIMELINE.firstFrameLatest - now)
        }
        later(brake, INTRO_TIMELINE.firstFrameLatest)
    }, [later, noFrame])

    const skip = React.useCallback(() => {
        const next = nextIntroPhase(phase.current, "skip")
        if (next === phase.current) return
        phase.current = next
        releaseSplash()
        step("skip")
    }, [step])

    React.useEffect(() => {
        if (ready) step("ready")
    }, [ready, step])

    // a logo that never reports loading must not keep the splash
    React.useEffect(() => {
        later(showCover, INTRO_TIMELINE.coverLatest)
    }, [later, showCover])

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
            if (status !== "error") return
            if (phase.current === "waiting") noFrame()
            else skip()
        })
        return () => {
            time.remove()
            endA.remove()
            endB.remove()
            failed.remove()
        }
    }, [a, b, front, noFrame, skip, step])

    const veilStyle = useAnimatedStyle(() => {
        const f = revealFrame(reveal.get(), reducedMotion)
        return { opacity: f.filmOpacity, transform: [{ scale: f.filmScale }] }
    })
    const bStyle = useAnimatedStyle(() => ({ opacity: front.get() }))

    /*
     * textureView: a SurfaceView would ignore the fade's opacity and the second player's cover. Its first frame is as
     * reliable once the window draws (it never came only because the held splash kept the window from drawing), and
     * expo-video's FirstFrameEventGenerator exists for a SurfaceView layout race, not a TextureView one.
     * The cover (splash-icon.png over the videos' background) lies above both players until a's first frame.
     * needsOffscreenAlphaCompositing: without it Android hands the fade's opacity down to each child, and the opaque
     * TextureView then replaces what lies below instead of blending: on the way in the 547 dp square stood black over the
     * page, darkening with the film's alpha, until the last frames (S22 recording). With it the film is composed
     * once and faded as a whole; the offscreen layer exists only while the opacity is below 1 (the way in).
     */
    return (
        <Animated.View style={[styles.veil, { backgroundColor: look.background }, veilStyle]} needsOffscreenAlphaCompositing accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants">
            <Pressable style={[styles.fill, styles.center]} onPressIn={skip}>
                {/* the screen's centre = the video's centre = the splash logo's centre (size: introVideoSize) */}
                <View style={styles.anchor} pointerEvents="none">
                    <VideoView player={a} style={[styles.video, { backgroundColor: look.background }]} nativeControls={false} contentFit="contain" surfaceType="textureView"
                        allowsPictureInPicture={false} onFirstFrameRender={start} />
                    <Animated.View style={[styles.video, { backgroundColor: look.background }, bStyle]}>
                        <VideoView player={b} style={styles.fill} nativeControls={false} contentFit="contain" surfaceType="textureView"
                            allowsPictureInPicture={false} />
                    </Animated.View>
                    {covered
                        ? <Image source={SPLASH_ICON} style={styles.logo} contentFit="contain" transition={0} accessible={false}
                            onLoad={showCover} onError={showCover} />
                        : null}
                </View>
            </Pressable>
        </Animated.View>
    )
}

const styles = StyleSheet.create({
    veil: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    fill: { flex: 1 },
    center: { alignItems: "center", justifyContent: "center" },
    anchor: { width: 0, height: 0 },
    video: {
        position: "absolute", left: -VIDEO_SIZE / 2, top: -VIDEO_SIZE / 2, width: VIDEO_SIZE, height: VIDEO_SIZE,
    },
    logo: {
        position: "absolute", left: -SPLASH_LOGO_WIDTH / 2, top: -SPLASH_LOGO_WIDTH / 2, width: SPLASH_LOGO_WIDTH, height: SPLASH_LOGO_WIDTH,
    },
})

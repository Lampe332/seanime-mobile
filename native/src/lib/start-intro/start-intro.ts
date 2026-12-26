/*
 * The start animation (components/shared/start-intro.tsx): the rules of when it plays and its timeline. Nothing here
 * touches React or a native module, so the rules run in the logic tests.
 */

/** The setting (settings → Appearance → Screen), only on this device. Missing = on. */
export const START_ANIMATION_KEY = "sea-ui-settings-start-animation"

/** The system splash of app.json (expo-splash-screen): the video starts on exactly this picture. */
export const SPLASH_BACKGROUND = "#0c0c0c"
/** The light splash (app.json expo-splash-screen backgroundColor, values-night keeps the dark one): palette.ts light background */
export const SPLASH_BACKGROUND_LIGHT = "#f3f3f6"
export const SPLASH_LOGO_WIDTH = 76

/** Settings → UI → Color, resolved: Dark and Light are forced, System (and anything unknown but "light") follows the device */
export function colorSchemeOf(mode: unknown, system: string | null | undefined): "dark" | "light" {
    if (mode === "light") return "light"
    if (mode === "system") return system === "light" ? "light" : "dark"
    return "dark"
}

/**
 * The film's look for the app's scheme: dark is the film as it always was; light is intro-light.mp4, the same film
 * re-rendered onto the light splash (glows as deep violet instead of white light, logo and wordmark unchanged).
 */
export function introLook(scheme: "dark" | "light"): { background: string, video: "dark" | "light" } {
    return scheme === "light"
        ? { background: SPLASH_BACKGROUND_LIGHT, video: "light" }
        : { background: SPLASH_BACKGROUND, video: "dark" }
}

/** The setting "Start sound" (settings → Appearance → Screen), only on this device. Missing = on. */
export const START_SOUND_KEY = "sea-ui-settings-start-sound"

/**
 * The intro video (assets/intro/intro.mp4): 1440 × 1440 px, 60 fps, 390 frames. Frame 0 is the splash: the logo flat
 * and centred, LOGO_PX wide, on SPLASH_BACKGROUND. The hit with its boom at HIT, then logo and wordmark (whole by ~2.3 s,
 * the sound gone by ~2.8 s). MAIN_END is the end of the main part: a ready app is entered from here. A video that has to
 * wait plays on to LOOP_START and then loops frames 270..389 (LOOP_START..LOOP_END), which join without a seam, in silence.
 * Times in seconds of the video.
 */
export const INTRO_VIDEO = {
    size: 1440,
    logoPx: 200,
    hit: 1.8,
    mainEnd: 3.5,
    loopStart: 4.5,
    loopEnd: 6.5,
} as const

/*
 * The video's size on screen (dp), so that frame 0's logo stands where the splash's logo stands, at its size:
 * expo-splash-screen draws splash-icon.png (439 × 439, the logo fills it edge to edge) imageWidth = 76 dp wide, centred
 * on the screen. In the video the logo is 200 px of 1440 px: 1 px = 76 / 200 = 0.38 dp, the video 1440 × 0.38 =
 * 547.2 dp square, centred, the rest of the screen SPLASH_BACKGROUND. Logo and wordmark stay within 256 px (97 dp) of the
 * centre, the bright part of the hit within 470 px (179 dp): both fit a phone upright (≥ 360 dp) and across. Only faint
 * sparks of the hit reach up to 648 px (246 dp) and fly off the screen's edge on a narrow phone; a tablet shows all.
 */
export const introVideoSize = (splashLogoWidth: number = SPLASH_LOGO_WIDTH) =>
    INTRO_VIDEO.size * splashLogoWidth / INTRO_VIDEO.logoPx

/** All times in ms from the video's first drawn frame, except coverLatest and firstFrameLatest (see there) */
export const INTRO_TIMELINE = {
    /** the main part ends here (mainEnd): the video goes over into the app once it is ready (introStep), else it plays on and loops */
    leaveStart: INTRO_VIDEO.mainEnd * 1000,
    /** the main part counts as over by then, whether the video said so or not */
    mainLatest: INTRO_VIDEO.mainEnd * 1000 + 1500,
    /** the way into the app (revealFrame): the film opens towards the viewer while the page below settles in */
    leave: 500,
    /** the fade starts here at the latest, ready or not (the app then shows its own loading): a very slow start */
    leaveLatest: 12000,
    /** the app counts as ready when nothing has loaded for this long (nextQuietSince) */
    readyQuiet: 250,
    /** a tap: the same way into the app, faster, from where the video (or the way in) stands */
    skipLeave: 250,
    /** from the film's mount: the splash goes by then even if the cover's logo has not loaded (the cover then shows bare) */
    coverLatest: 1000,
    /**
     * from the moment the cover shows (the splash let go): no first frame by then (a decoder that fails, a slow device),
     * the cover fades onto the app with `leave`, without intro and without sound
     */
    firstFrameLatest: 2000,
} as const

/** The whole intro without a tap (first frame to the app, 4 s), with an app that is ready in time / one that never is */
export const INTRO_TOTAL_MS = INTRO_TIMELINE.leaveStart + INTRO_TIMELINE.leave
export const INTRO_LONGEST_MS = INTRO_TIMELINE.leaveLatest + INTRO_TIMELINE.leave

/*
 * "Cold start" = the first root layout of this JS runtime. The runtime lives as long as the app's process: coming back
 * from the background, a turn of the device or a new activity on the same process keep it, and with it this flag.
 */
let ran = false
export const introAlreadyRan = () => ran
export function markIntroRan() { ran = true }
/** For the tests: a new process */
export function forgetIntroRan() { ran = false }

/** A stored value other than `false` (never set, damaged) keeps the default: on */
export const startAnimationEnabled = (stored: unknown) => stored !== false

/** The video has sound only with its switch on (and only on the cold start that plays it) */
export const shouldPlaySound = ({ play, soundEnabled }: { play: boolean, soundEnabled: boolean }) => play && soundEnabled

export function shouldPlayIntro({ alreadyRan, enabled, reducedMotion }: { alreadyRan: boolean, enabled: boolean, reducedMotion: boolean }) {
    return !alreadyRan && enabled && !reducedMotion
}

/*
 * Whether the system splash is held until the cover (the splash's copy in React, start-intro.tsx) is laid out with its
 * logo: decided before React runs, so without reduced motion. Never until the video's first frame: on Android a held
 * splash keeps the whole window from drawing (expo-splash-screen's OnPreDrawListener returns false), so the video's
 * TextureView never gets a surface and no first frame can come.
 */
export function shouldHoldSplash({ alreadyRan, enabled }: { alreadyRan: boolean, enabled: boolean }) {
    return !alreadyRan && enabled
}

export type IntroPhase = "waiting" | "playing" | "leaving" | "done"
type IntroEvent = "drawn" | "skip" | "noFrame" | "faded"

/**
 * waiting (the cover on screen, the video loading below it, paused and silent) → playing → done; a tap goes through
 * leaving (the short fade) and counts once. A tap before the first frame, or no first frame by firstFrameLatest
 * ("noFrame"), fades the cover onto the app: nothing of the video is seen or heard.
 */
export function nextIntroPhase(phase: IntroPhase, event: IntroEvent): IntroPhase {
    if (phase === "done") return "done"
    if (event === "faded") return phase === "waiting" ? "waiting" : "done"
    if (event === "drawn") return phase === "waiting" ? "playing" : phase
    if (event === "noFrame") return phase === "waiting" ? "leaving" : phase
    return "leaving"
}

/*
 * The video's first frame (VideoView onFirstFrameRender): only now the film is shown (the cover goes), plays and has its
 * sound. Before it the player stays paused and muted, so no sound comes without a picture. A frame after the intro was
 * left (tap, noFrame) starts nothing.
 */
export function firstFrame(phase: IntroPhase, soundEnabled: boolean): { phase: IntroPhase, start: boolean, muted: boolean } {
    const next = nextIntroPhase(phase, "drawn")
    const start = phase === "waiting" && next === "playing"
    return { phase: next, start, muted: !(start && shouldPlaySound({ play: true, soundEnabled })) }
}

/** The emergency brake: counted from the cover showing (null = splash still held, nothing counts yet) */
export const firstFrameMissed = (phase: IntroPhase, coverShownAt: number | null, now: number) =>
    phase === "waiting" && coverShownAt !== null && now - coverShownAt >= INTRO_TIMELINE.firstFrameLatest

/*
 * The video after its first frame (start-intro.tsx, on the JS thread): the main part always plays to its end; a ready
 * app then fades in at once, else the loop runs ("idle") until the app is ready or leaveLatest is reached.
 * A tap fades at once and faster, from wherever the video stands.
 */
export type FilmStage = "main" | "idle" | "leaving" | "skipped"
export type FilmEvent = "ready" | "mainEnd" | "latest" | "skip" | "noFrame"
export type FilmState = { stage: FilmStage, ready: boolean }
/** What the video starts with this step: the loop, the normal fade or the short one */
export type FilmAction = "idle" | "leave" | "skipLeave" | null

export const FILM_START: FilmState = { stage: "main", ready: false }

export function introStep(state: FilmState, event: FilmEvent): { state: FilmState, action: FilmAction } {
    const { stage } = state
    if (event === "skip") {
        if (stage === "skipped") return { state, action: null }
        return { state: { ...state, stage: "skipped" }, action: "skipLeave" }
    }
    if (event === "ready") {
        if (state.ready) return { state, action: null }
        const next = { ...state, ready: true }
        if (stage === "idle") return { state: { ...next, stage: "leaving" }, action: "leave" }
        return { state: next, action: null }
    }
    if (event === "noFrame") {
        // no first frame: the cover fades normally, the film never started
        if (stage !== "main") return { state, action: null }
        return { state: { ...state, stage: "leaving" }, action: "leave" }
    }
    if (event === "mainEnd") {
        if (stage !== "main") return { state, action: null }
        if (state.ready) return { state: { ...state, stage: "leaving" }, action: "leave" }
        return { state: { ...state, stage: "idle" }, action: "idle" }
    }
    // "latest": only a looping video is still waiting
    if (stage !== "idle") return { state, action: null }
    return { state: { ...state, stage: "leaving" }, action: "leave" }
}

/** The main part is over at this video time (s): sent once as "mainEnd" */
export const mainPartOver = (videoTime: number) => videoTime >= INTRO_VIDEO.mainEnd - 0.001

/*
 * The loop runs on two players of the same video that take turns (start-intro.tsx): one is shown and plays, the other
 * waits paused on frame 270 (loopStart), already decoded. When the shown one reaches the end (frame 389), the waiting one
 * is shown and plays on from frame 270, and the one that ended goes back to loopStart to wait: no seek is ever seen.
 * A waiting player that is not loaded yet: the shown one goes back itself (a short stop instead of a jump).
 */
export type LoopPlayer = "a" | "b"
export function loopTurn(shown: LoopPlayer, waitingLoaded: boolean): { show: LoopPlayer, rewind: LoopPlayer } {
    if (!waitingLoaded) return { show: shown, rewind: shown }
    return { show: shown === "a" ? "b" : "a", rewind: shown }
}

/*
 * The way into the app: one progress (0 = the film, 1 = the app) drives both layers, on the UI thread (a worklet, called
 * from start-intro.tsx's animated styles). The film grows a little towards the viewer and fades; the page below (any
 * page: Home, a deep link, another start page) comes from slightly smaller and is fully drawn halfway, so the film always
 * fades over a drawn page and there is no empty frame between. The film's background fades over the app's own
 * background, which is the colour change. Reduced motion: only the fade, no scale.
 */
export const INTRO_REVEAL = {
    filmScale: 1.06,
    appScale: 0.97,
    /** the page below is fully drawn by this share of the progress */
    appDrawnAt: 0.5,
} as const

type RevealFrame = { filmOpacity: number, filmScale: number, appOpacity: number, appScale: number }

export function revealFrame(progress: number, reducedMotion: boolean): RevealFrame {
    "worklet"
    const p = Math.min(1, Math.max(0, progress))
    const motion = reducedMotion ? 0 : 1
    return {
        filmOpacity: 1 - p,
        filmScale: 1 + (INTRO_REVEAL.filmScale - 1) * p * motion,
        appOpacity: Math.min(1, p / INTRO_REVEAL.appDrawnAt),
        appScale: 1 - (1 - INTRO_REVEAL.appScale) * (1 - p) * motion,
    }
}

/** A tap or the way in: the sound goes down in steps, never cut hard. Volume at step k of steps (0 = silent at the end). */
export const fadedVolume = (volume: number, k: number, steps: number) => Math.max(0, volume * (1 - Math.min(k, steps) / steps))

/*
 * "Ready" = the app has loaded what its first page asked for: the core's status is there (or failed for good) and no
 * query is loading any more, for readyQuiet in a row (the page below mounts and asks for its data a frame after the
 * status). A failed query (no network, no account, an error) is not loading, nor is one that waits for the network.
 */
type ReadyInput = { statusSettled: boolean, fetching: number, home?: boolean | null }

/*
 * When the first page is Home, "ready" is Home's own data instead: the library collection and the home items it shows
 * its skeleton for (home-screen.tsx). Other queries may go on loading below (Home then already shows its content).
 */
type HomeQueryState = { active: boolean, status: string, fetchStatus: string }

/** Home's queries are done (true), still loading (false), or Home is not shown or they are switched off (null) */
export function homeQueriesDone(queries: readonly (HomeQueryState | undefined)[]): boolean | null {
    const shown = queries.filter((q): q is HomeQueryState => !!q && q.active)
    if (shown.length === 0) return null
    // a query paused for the network shows no skeleton either (isLoading = pending and fetching)
    return shown.every(q => querySettled(q.status) || q.fetchStatus === "paused")
}

/** Since when the app has been quiet (ms), null while it is still loading */
export function nextQuietSince(quietSince: number | null, input: ReadyInput, now: number): number | null {
    if (!input.statusSettled) return null
    if (input.home != null) return input.home ? quietSince ?? now : null
    if (input.fetching > 0) return null
    return quietSince ?? now
}

export const appIsReady = (quietSince: number | null, now: number) =>
    quietSince !== null && now - quietSince >= INTRO_TIMELINE.readyQuiet

/** A query's status settled: answered or failed, not "pending" (missing = not asked yet) */
export const querySettled = (status: string | undefined) => status === "success" || status === "error"

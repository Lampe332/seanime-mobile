/*
 * The start animation (components/shared/start-intro.tsx): the rules of when it plays and its timeline. Nothing here
 * touches React or a native module, so the rules run in the logic tests.
 */

/** The setting (settings → Appearance → Screen), only on this device. Missing = on. */
export const START_ANIMATION_KEY = "sea-ui-settings-start-animation"

/** The system splash of app.json (expo-splash-screen): the film starts on exactly this picture. */
export const SPLASH_BACKGROUND = "#0c0c0c"
export const SPLASH_LOGO_WIDTH = 76

/** The setting "Start sound" (settings → Appearance → Screen), only on this device. Missing = on. */
export const START_SOUND_KEY = "sea-ui-settings-start-sound"

/** The logo laid out at this size (dp) and scaled down to the splash, so it stays sharp */
export const INTRO_LOGO_SIZE = 136

/**
 * The hit ("Press Play"): ms from the first drawn frame. = the sound's transient in assets/sounds/intro-sting.mp3
 * (660 ms) + the audio output latency, matched against a screen recording on the device.
 */
export const T_HIT = 720

/** All times in ms from the first drawn frame of the film (storyboard: the logo is pressed, then it springs open on T_HIT) */
export const INTRO_TIMELINE = {
    /** the splash's picture stands still: the hand-over from the system is not seen */
    hold: 120,
    /** the main part ends here (mainEnd): the film fades into the app once it is ready (introStep), else it breathes on */
    leaveStart: T_HIT + 1280,
    /** the camera moves through the logo into the app */
    leave: 420,
    /** the fade starts here at the latest, ready or not (the app then shows its own loading): a very slow start */
    leaveLatest: 12000,
    /** the app counts as ready when nothing has loaded for this long (nextQuietSince) */
    readyQuiet: 250,
    /** a tap: the same fade, from where it stands and faster */
    skipLeave: 200,
    /** the splash is let go by itself when the logo's first frame is not reported */
    splashFallback: 400,
} as const

/** The whole film without a tap, with an app that is ready in time / one that never is */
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

/** The sound plays with the film only (not on a warm start, with reduced motion or the animation switched off) */
export const shouldPlaySound = ({ play, soundEnabled }: { play: boolean, soundEnabled: boolean }) => play && soundEnabled

export function shouldPlayIntro({ alreadyRan, enabled, reducedMotion }: { alreadyRan: boolean, enabled: boolean, reducedMotion: boolean }) {
    return !alreadyRan && enabled && !reducedMotion
}

/** Whether the system splash is held until the film's first frame: decided before React runs, so without reduced motion */
export function shouldHoldSplash({ alreadyRan, enabled }: { alreadyRan: boolean, enabled: boolean }) {
    return !alreadyRan && enabled
}

export type IntroPhase = "waiting" | "playing" | "leaving" | "done"
export type IntroEvent = "drawn" | "skip" | "faded"

/**
 * waiting (the logo is not on screen yet) → playing → done; a tap goes through leaving (the short fade) and counts once.
 * A tap before the first frame ends the film at once: nothing of it was seen.
 */
export function nextIntroPhase(phase: IntroPhase, event: IntroEvent): IntroPhase {
    if (phase === "done") return "done"
    if (event === "faded") return phase === "waiting" ? "waiting" : "done"
    if (event === "drawn") return phase === "waiting" ? "playing" : phase
    return phase === "waiting" ? "done" : "leaving"
}

/*
 * The film after its first frame, run on the UI thread (start-intro.tsx): the main part always plays to its end; a ready
 * app then fades in at once, else the picture breathes on calmly ("idle") until the app is ready or leaveLatest is reached.
 * A tap fades at once and faster, from wherever the film stands.
 */
export type FilmStage = "main" | "idle" | "leaving" | "skipped"
export type FilmEvent = "ready" | "mainEnd" | "latest" | "skip"
export type FilmState = { stage: FilmStage, ready: boolean }
/** What the film starts with this step: the calm idle, the normal fade or the short one */
export type FilmAction = "idle" | "leave" | "skipLeave" | null

export const FILM_START: FilmState = { stage: "main", ready: false }

export function introStep(state: FilmState, event: FilmEvent): { state: FilmState, action: FilmAction } {
    "worklet"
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
    if (event === "mainEnd") {
        if (stage !== "main") return { state, action: null }
        if (state.ready) return { state: { ...state, stage: "leaving" }, action: "leave" }
        return { state: { ...state, stage: "idle" }, action: "idle" }
    }
    // "latest": only an idle film is still waiting
    if (stage !== "idle") return { state, action: null }
    return { state: { ...state, stage: "leaving" }, action: "leave" }
}

/*
 * "Ready" = the app has loaded what its first page asked for: the core's status is there (or failed for good) and no
 * query is loading any more, for readyQuiet in a row (the page below mounts and asks for its data a frame after the
 * status). A failed query (no network, no account, an error) is not loading, nor is one that waits for the network.
 */
export type ReadyInput = { statusSettled: boolean, fetching: number, home?: boolean | null }

/*
 * When the first page is Home, "ready" is Home's own data instead: the library collection and the home items it shows
 * its skeleton for (home-screen.tsx). Other queries may go on loading below (Home then already shows its content).
 */
export type HomeQueryState = { active: boolean, status: string, fetchStatus: string }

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

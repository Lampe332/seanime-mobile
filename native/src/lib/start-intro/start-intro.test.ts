import fs from "node:fs"
import path from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import {
    appIsReady, FILM_START, forgetIntroRan, homeQueriesDone, INTRO_LOGO_SIZE, INTRO_LONGEST_MS, INTRO_TIMELINE, INTRO_TOTAL_MS, introAlreadyRan, introStep,
    markIntroRan, nextIntroPhase, nextQuietSince, querySettled, shouldHoldSplash, shouldPlayIntro, shouldPlaySound, SPLASH_BACKGROUND, SPLASH_LOGO_WIDTH,
    startAnimationEnabled, T_HIT, type FilmAction, type FilmEvent, type FilmState,
} from "./start-intro"

const NATIVE = path.resolve(__dirname, "..", "..", "..")

describe("start animation: when it plays", () => {
    beforeEach(forgetIntroRan)

    it("plays on a cold start with the setting on", () => {
        expect(shouldPlayIntro({ alreadyRan: introAlreadyRan(), enabled: true, reducedMotion: false })).toBe(true)
    })

    it("plays once per process: not after the background, a turn or a new root layout", () => {
        expect(introAlreadyRan()).toBe(false)
        markIntroRan()
        expect(introAlreadyRan()).toBe(true)
        expect(shouldPlayIntro({ alreadyRan: introAlreadyRan(), enabled: true, reducedMotion: false })).toBe(false)
        markIntroRan()
        expect(shouldPlayIntro({ alreadyRan: introAlreadyRan(), enabled: true, reducedMotion: false })).toBe(false)
    })

    it("does not play with the setting off", () => {
        expect(shouldPlayIntro({ alreadyRan: false, enabled: startAnimationEnabled(false), reducedMotion: false })).toBe(false)
    })

    it("is on by default: only a stored false turns it off", () => {
        expect(startAnimationEnabled(true)).toBe(true)
        expect(startAnimationEnabled(undefined)).toBe(true)
        expect(startAnimationEnabled(null)).toBe(true)
        expect(startAnimationEnabled("false")).toBe(true)
        expect(startAnimationEnabled(false)).toBe(false)
    })

    it("does not play with the system's reduced motion", () => {
        expect(shouldPlayIntro({ alreadyRan: false, enabled: true, reducedMotion: true })).toBe(false)
    })

    it("holds the system splash only when a film can follow", () => {
        expect(shouldHoldSplash({ alreadyRan: false, enabled: true })).toBe(true)
        expect(shouldHoldSplash({ alreadyRan: false, enabled: false })).toBe(false)
        expect(shouldHoldSplash({ alreadyRan: true, enabled: true })).toBe(false)
    })
})

describe("start animation: phases", () => {
    it("runs waiting → playing → done", () => {
        expect(nextIntroPhase("waiting", "drawn")).toBe("playing")
        expect(nextIntroPhase("playing", "faded")).toBe("done")
    })

    it("a tap leaves with the short fade, and a second tap changes nothing", () => {
        expect(nextIntroPhase("playing", "skip")).toBe("leaving")
        expect(nextIntroPhase("leaving", "skip")).toBe("leaving")
        expect(nextIntroPhase("leaving", "faded")).toBe("done")
    })

    it("a tap before the first frame ends it at once", () => {
        expect(nextIntroPhase("waiting", "skip")).toBe("done")
    })

    it("stays done, and a late first frame does not start it again", () => {
        expect(nextIntroPhase("done", "drawn")).toBe("done")
        expect(nextIntroPhase("done", "skip")).toBe("done")
        expect(nextIntroPhase("leaving", "drawn")).toBe("leaving")
        expect(nextIntroPhase("waiting", "faded")).toBe("waiting")
    })
})

describe("start animation: timeline", () => {
    it("hits at T_HIT, the main part 1280 ms later, the fade after it: about 2.4 s", () => {
        const t = INTRO_TIMELINE
        expect(T_HIT).toBeGreaterThanOrEqual(700)
        expect(t.leaveStart).toBe(T_HIT + 1280)
        expect(INTRO_TOTAL_MS).toBe(t.leaveStart + t.leave)
        expect(t.leave).toBe(420)
        expect(t.skipLeave).toBe(200)
        // the press before the hit (580 ms) starts after the splash's still picture
        expect(T_HIT - 580).toBeGreaterThanOrEqual(t.hold)
    })

    it("plays the sound only with the film and its switch on", () => {
        expect(shouldPlaySound({ play: true, soundEnabled: true })).toBe(true)
        expect(shouldPlaySound({ play: true, soundEnabled: false })).toBe(false)
        expect(shouldPlaySound({ play: false, soundEnabled: true })).toBe(false)
    })

    it("has its sound in the app", () => {
        expect(fs.statSync(path.join(NATIVE, "assets", "sounds", "intro-sting.mp3")).size).toBeGreaterThan(0)
    })

    it("starts on the system splash of app.json: same background, same logo width", () => {
        const config = JSON.parse(fs.readFileSync(path.join(NATIVE, "app.json"), "utf8")) as { expo: { plugins: unknown[] } }
        const plugin = config.expo.plugins.find(entry => Array.isArray(entry) && entry[0] === "expo-splash-screen") as [string, { backgroundColor: string, imageWidth: number }]
        expect(plugin[1].backgroundColor).toBe(SPLASH_BACKGROUND)
        expect(plugin[1].imageWidth).toBe(SPLASH_LOGO_WIDTH)
        expect(INTRO_LOGO_SIZE).toBeGreaterThan(SPLASH_LOGO_WIDTH)
    })

    it("shows the splash's own picture", () => {
        const splash = fs.readFileSync(path.join(NATIVE, "assets", "images", "splash-icon.png"))
        const component = fs.readFileSync(path.join(NATIVE, "src", "components", "shared", "start-intro.tsx"), "utf8")
        expect(splash.length).toBeGreaterThan(0)
        expect(component).toContain("assets/images/splash-icon.png")
    })
})

/** The film's events in order of time (start-intro.tsx sends them): what it started and where it ended */
function playFilm(events: FilmEvent[]) {
    let state: FilmState = FILM_START
    const actions: FilmAction[] = []
    for (const event of events) {
        const step = introStep(state, event)
        state = step.state
        if (step.action) actions.push(step.action)
    }
    return { stage: state.stage, actions }
}

describe("start animation: waits for the app", () => {
    it("a ready app before the end of the main part: the main part plays out, then the fade", () => {
        expect(playFilm(["ready"])).toEqual({ stage: "main", actions: [] })
        expect(playFilm(["ready", "mainEnd", "latest"])).toEqual({ stage: "leaving", actions: ["leave"] })
    })

    it("an app still loading: the calm idle after the main part, the fade once it is ready", () => {
        expect(playFilm(["mainEnd"])).toEqual({ stage: "idle", actions: ["idle"] })
        expect(playFilm(["mainEnd", "ready", "latest"])).toEqual({ stage: "leaving", actions: ["idle", "leave"] })
    })

    it("an app that is never ready: the fade at leaveLatest, about 12 s", () => {
        expect(playFilm(["mainEnd", "latest", "ready"])).toEqual({ stage: "leaving", actions: ["idle", "leave"] })
        expect(INTRO_TIMELINE.leaveLatest).toBeGreaterThan(INTRO_TIMELINE.leaveStart)
        expect(INTRO_TIMELINE.leaveLatest).toBeGreaterThanOrEqual(10000)
        expect(INTRO_LONGEST_MS).toBeLessThanOrEqual(13000)
    })

    it("a tap fades at once and faster, in every stage, and counts once", () => {
        expect(playFilm(["skip"])).toEqual({ stage: "skipped", actions: ["skipLeave"] })
        expect(playFilm(["mainEnd", "skip", "ready", "latest"])).toEqual({ stage: "skipped", actions: ["idle", "skipLeave"] })
        expect(playFilm(["ready", "mainEnd", "skip", "skip"])).toEqual({ stage: "skipped", actions: ["leave", "skipLeave"] })
        expect(playFilm(["skip", "mainEnd", "ready"]).actions).toEqual(["skipLeave"])
    })

    it("the idle part starts once and does not restart the film", () => {
        expect(playFilm(["mainEnd", "mainEnd"]).actions).toEqual(["idle"])
    })
})

describe("start animation: when the app is ready", () => {
    const quiet = INTRO_TIMELINE.readyQuiet

    it("not before the core's status is there, and not while a query loads", () => {
        expect(nextQuietSince(null, { statusSettled: false, fetching: 0 }, 100)).toBeNull()
        expect(nextQuietSince(50, { statusSettled: true, fetching: 2 }, 100)).toBeNull()
        expect(querySettled(undefined)).toBe(false)
        expect(querySettled("pending")).toBe(false)
    })

    it("after a quiet stretch: the page mounts and asks for its data a moment after the status", () => {
        const since = nextQuietSince(null, { statusSettled: true, fetching: 0 }, 1000)
        expect(since).toBe(1000)
        expect(appIsReady(since, 1000 + quiet - 1)).toBe(false)
        // Home's queries start: quiet again only once they are done
        const busy = nextQuietSince(since, { statusSettled: true, fetching: 3 }, 1100)
        expect(appIsReady(busy, 5000)).toBe(false)
        const done = nextQuietSince(busy, { statusSettled: true, fetching: 0 }, 1800)
        expect(nextQuietSince(done, { statusSettled: true, fetching: 0 }, 1900)).toBe(1800)
        expect(appIsReady(done, 1800 + quiet)).toBe(true)
    })

    it("offline, without an account or after an error: a failed query counts as done", () => {
        expect(querySettled("error")).toBe(true)
        expect(querySettled("success")).toBe(true)
        // queries waiting for the network are paused, not fetching
        expect(appIsReady(nextQuietSince(null, { statusSettled: querySettled("error"), fetching: 0 }, 0), quiet)).toBe(true)
    })
})

describe("start animation: ready when Home has its content", () => {
    const quiet = INTRO_TIMELINE.readyQuiet
    const loading = { active: true, status: "pending", fetchStatus: "fetching" }
    const answered = { active: true, status: "success", fetchStatus: "idle" }
    const failed = { active: true, status: "error", fetchStatus: "idle" }

    it("Home's queries still loading: not ready, however quiet the rest is", () => {
        expect(homeQueriesDone([answered, loading])).toBe(false)
        expect(homeQueriesDone([{ ...answered, status: "pending" }])).toBe(false)
        const since = nextQuietSince(null, { statusSettled: true, fetching: 0, home: false }, 1000)
        expect(appIsReady(since, 9000)).toBe(false)
    })

    it("Home's queries answered or failed: ready, though other queries still load", () => {
        expect(homeQueriesDone([answered, failed])).toBe(true)
        expect(homeQueriesDone([answered, { ...loading, fetchStatus: "paused" }])).toBe(true)
        const since = nextQuietSince(null, { statusSettled: true, fetching: 4, home: true }, 1000)
        expect(appIsReady(since, 1000 + quiet - 1)).toBe(false)
        expect(appIsReady(since, 1000 + quiet)).toBe(true)
        expect(nextQuietSince(since, { statusSettled: false, fetching: 0, home: true }, 1100)).toBeNull()
    })

    it("first page is not Home (setup, no account, error) or its queries are off: the quiet rule", () => {
        expect(homeQueriesDone([undefined, undefined])).toBeNull()
        expect(homeQueriesDone([{ ...loading, active: false }, undefined])).toBeNull()
        expect(nextQuietSince(null, { statusSettled: true, fetching: 2, home: null }, 100)).toBeNull()
        expect(appIsReady(nextQuietSince(null, { statusSettled: true, fetching: 0, home: null }, 100), 100 + quiet)).toBe(true)
    })

    it("a start that never gets ready still leaves at leaveLatest", () => {
        expect(playFilm(["mainEnd", "latest"])).toEqual({ stage: "leaving", actions: ["idle", "leave"] })
    })
})

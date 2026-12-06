import fs from "node:fs"
import path from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import {
    appIsReady, fadedVolume, FILM_START, firstFrame, firstFrameMissed, forgetIntroRan, homeQueriesDone, INTRO_LONGEST_MS, INTRO_TIMELINE, INTRO_TOTAL_MS, INTRO_VIDEO, introAlreadyRan,
    INTRO_REVEAL, introStep, introVideoSize, loopTurn, revealFrame, mainPartOver, markIntroRan, nextIntroPhase, nextQuietSince, querySettled, shouldHoldSplash, shouldPlayIntro,
    shouldPlaySound, SPLASH_BACKGROUND, SPLASH_BACKGROUND_LIGHT, SPLASH_LOGO_WIDTH, colorSchemeOf, introLook, startAnimationEnabled, type FilmAction, type FilmEvent, type FilmState,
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

    it("a tap before the first frame fades the cover onto the app", () => {
        expect(nextIntroPhase("waiting", "skip")).toBe("leaving")
        expect(nextIntroPhase("leaving", "faded")).toBe("done")
    })

    it("no first frame in time: the cover fades, only from waiting", () => {
        expect(nextIntroPhase("waiting", "noFrame")).toBe("leaving")
        expect(nextIntroPhase("playing", "noFrame")).toBe("playing")
        expect(nextIntroPhase("leaving", "noFrame")).toBe("leaving")
        expect(nextIntroPhase("done", "noFrame")).toBe("done")
    })

    it("stays done, and a late first frame does not start it again", () => {
        expect(nextIntroPhase("done", "drawn")).toBe("done")
        expect(nextIntroPhase("done", "skip")).toBe("done")
        expect(nextIntroPhase("leaving", "drawn")).toBe("leaving")
        expect(nextIntroPhase("waiting", "faded")).toBe("waiting")
    })
})

describe("start animation: timeline", () => {
    it("the main part ends at 3.5 s, then the way in of 450..600 ms: 4 s from the first frame to the app", () => {
        const t = INTRO_TIMELINE
        expect(INTRO_VIDEO.mainEnd).toBe(3.5)
        expect(t.leaveStart).toBe(3500)
        expect(INTRO_TOTAL_MS).toBe(t.leaveStart + t.leave)
        expect(INTRO_TOTAL_MS).toBe(4000)
        expect(t.leave).toBeGreaterThanOrEqual(450)
        expect(t.leave).toBeLessThanOrEqual(600)
        // a tap takes the same way in, faster
        expect(t.skipLeave).toBe(250)
        expect(t.skipLeave).toBeLessThan(t.leave)
        // the hit and the whole wordmark (~2.3 s) lie within the main part; the loop is frames 270..389 at 60 fps
        expect(INTRO_VIDEO.hit).toBeLessThan(INTRO_VIDEO.mainEnd)
        expect(2.3).toBeLessThan(INTRO_VIDEO.mainEnd)
        expect(INTRO_VIDEO.loopStart * 60).toBe(270)
        expect(INTRO_VIDEO.loopEnd * 60).toBe(390)
        // a video that waits plays on from 3.5 s to 4.5 s, then loops
        expect(INTRO_VIDEO.mainEnd).toBeLessThan(INTRO_VIDEO.loopStart)
    })

    it("sends mainEnd from 3.5 s of the video on, not before", () => {
        expect(mainPartOver(0)).toBe(false)
        expect(mainPartOver(3.45)).toBe(false)
        expect(mainPartOver(3.5)).toBe(true)
        expect(mainPartOver(4.5)).toBe(true)
        expect(mainPartOver(6.4)).toBe(true)
    })

    it("waits for the first frame below the cover, with a limit of 2 s for a video that never draws", () => {
        expect(INTRO_TIMELINE.firstFrameLatest).toBe(2000)
        expect(INTRO_TIMELINE.firstFrameLatest).toBeLessThan(INTRO_TIMELINE.leaveStart)
        expect(INTRO_TIMELINE.coverLatest).toBeGreaterThan(0)
        expect(INTRO_TIMELINE.coverLatest).toBeLessThanOrEqual(1000)
    })

    it("the emergency brake counts only from the cover showing, never while the splash is held", () => {
        expect(firstFrameMissed("waiting", null, 1e9)).toBe(false)
        expect(firstFrameMissed("waiting", 1000, 1000 + 1999)).toBe(false)
        expect(firstFrameMissed("waiting", 1000, 1000 + 2000)).toBe(true)
        // a frame in time, a tap or a fade already under way: nothing to brake
        expect(firstFrameMissed("playing", 1000, 1e9)).toBe(false)
        expect(firstFrameMissed("leaving", 1000, 1e9)).toBe(false)
        expect(firstFrameMissed("done", 1000, 1e9)).toBe(false)
    })

    it("plays and sounds only from the first drawn frame on, never before", () => {
        expect(firstFrame("waiting", true)).toEqual({ phase: "playing", start: true, muted: false })
        expect(firstFrame("waiting", false)).toEqual({ phase: "playing", start: true, muted: true })
    })

    it("a first frame after a tap or the brake starts nothing and stays silent", () => {
        expect(firstFrame("leaving", true)).toEqual({ phase: "leaving", start: false, muted: true })
        expect(firstFrame("done", true)).toEqual({ phase: "done", start: false, muted: true })
        expect(firstFrame("playing", true)).toEqual({ phase: "playing", start: false, muted: true })
    })

    it("plays the sound only with the film and its switch on", () => {
        expect(shouldPlaySound({ play: true, soundEnabled: true })).toBe(true)
        expect(shouldPlaySound({ play: true, soundEnabled: false })).toBe(false)
        expect(shouldPlaySound({ play: false, soundEnabled: true })).toBe(false)
    })

    it("has its video in the app, and the old sound is gone", () => {
        const component = fs.readFileSync(path.join(NATIVE, "src", "components", "shared", "start-intro.tsx"), "utf8")
        expect(fs.statSync(path.join(NATIVE, "assets", "intro", "intro.mp4")).size).toBeGreaterThan(0)
        expect(component).toContain("assets/intro/intro.mp4")
        expect(fs.existsSync(path.join(NATIVE, "assets", "sounds", "intro-sting.mp3"))).toBe(false)
    })

    it("starts on the system splash of app.json: same background per scheme, same logo width", () => {
        const config = JSON.parse(fs.readFileSync(path.join(NATIVE, "app.json"), "utf8")) as { expo: { plugins: unknown[] } }
        const plugin = config.expo.plugins.find(entry => Array.isArray(entry) && entry[0] === "expo-splash-screen") as
            [string, { backgroundColor: string, imageWidth: number, image: string, dark: { backgroundColor: string, image: string } }]
        expect(plugin[1].backgroundColor).toBe(SPLASH_BACKGROUND_LIGHT)
        expect(plugin[1].dark.backgroundColor).toBe(SPLASH_BACKGROUND)
        expect(plugin[1].dark.image).toBe(plugin[1].image)
        expect(plugin[1].imageWidth).toBe(SPLASH_LOGO_WIDTH)
    })

    it("Color Light starts light, Dark dark, System as the device", () => {
        expect(colorSchemeOf("light", "dark")).toBe("light")
        expect(colorSchemeOf("dark", "light")).toBe("dark")
        expect(colorSchemeOf("system", "light")).toBe("light")
        expect(colorSchemeOf("system", "dark")).toBe("dark")
        expect(colorSchemeOf("system", null)).toBe("dark")
        // nothing stored or something broken: the app as it always was
        expect(colorSchemeOf(undefined, "light")).toBe("dark")
        expect(colorSchemeOf("purple", "light")).toBe("dark")
    })

    it("the film follows the scheme: light splash and light film, dark exactly as before", () => {
        expect(introLook("dark")).toEqual({ background: "#0c0c0c", video: "dark" })
        expect(introLook("light")).toEqual({ background: SPLASH_BACKGROUND_LIGHT, video: "light" })
        expect(introLook(colorSchemeOf("system", "light")).background).toBe(SPLASH_BACKGROUND_LIGHT)
        expect(fs.existsSync(path.join(NATIVE, "assets", "intro", "intro-light.mp4"))).toBe(true)
        const component = fs.readFileSync(path.join(NATIVE, "src", "components", "shared", "start-intro.tsx"), "utf8")
        expect(component).toContain("assets/intro/intro-light.mp4")
    })

    it("covers the video with the splash's own image of app.json until its first frame", () => {
        const config = JSON.parse(fs.readFileSync(path.join(NATIVE, "app.json"), "utf8")) as { expo: { plugins: unknown[] } }
        const plugin = config.expo.plugins.find(entry => Array.isArray(entry) && entry[0] === "expo-splash-screen") as [string, { image: string }]
        const component = fs.readFileSync(path.join(NATIVE, "src", "components", "shared", "start-intro.tsx"), "utf8")
        expect(plugin[1].image).toBe("./assets/images/splash-icon.png")
        expect(component).toContain("assets/images/splash-icon.png")
    })

    it("sizes the video so frame 0's logo (200 of 1440 px) is the splash logo's 76 dp: 547.2 dp", () => {
        expect(introVideoSize(76)).toBeCloseTo(547.2, 5)
        expect(introVideoSize() * INTRO_VIDEO.logoPx / INTRO_VIDEO.size).toBeCloseTo(SPLASH_LOGO_WIDTH, 5)
    })
})

describe("start animation: the way into the app", () => {
    it("starts on the film alone: the page below small and unseen", () => {
        expect(revealFrame(0, false)).toEqual({ filmOpacity: 1, filmScale: 1, appOpacity: 0, appScale: INTRO_REVEAL.appScale })
    })

    it("ends on the page alone, at its own size, the film grown and gone", () => {
        expect(revealFrame(1, false)).toEqual({ filmOpacity: 0, filmScale: INTRO_REVEAL.filmScale, appOpacity: 1, appScale: 1 })
    })

    it("grows the film by 4..8 % and brings the page from about 97 %", () => {
        expect(INTRO_REVEAL.filmScale).toBeGreaterThanOrEqual(1.04)
        expect(INTRO_REVEAL.filmScale).toBeLessThanOrEqual(1.08)
        expect(INTRO_REVEAL.appScale).toBeCloseTo(0.97, 5)
    })

    it("never shows an empty frame: the page is drawn before the film is gone", () => {
        for (let i = 0; i <= 100; i++) {
            const f = revealFrame(i / 100, false)
            // what is not film is page
            expect(f.filmOpacity + f.appOpacity).toBeGreaterThanOrEqual(1)
            expect(f.filmScale).toBeGreaterThanOrEqual(1)
            expect(f.appScale).toBeLessThanOrEqual(1)
        }
        expect(revealFrame(INTRO_REVEAL.appDrawnAt, false).appOpacity).toBe(1)
        expect(revealFrame(INTRO_REVEAL.appDrawnAt, false).filmOpacity).toBeGreaterThan(0)
    })

    it("moves in one direction only, both layers together", () => {
        let last = revealFrame(0, false)
        for (let i = 1; i <= 50; i++) {
            const f = revealFrame(i / 50, false)
            expect(f.filmOpacity).toBeLessThanOrEqual(last.filmOpacity)
            expect(f.filmScale).toBeGreaterThanOrEqual(last.filmScale)
            expect(f.appOpacity).toBeGreaterThanOrEqual(last.appOpacity)
            expect(f.appScale).toBeGreaterThanOrEqual(last.appScale)
            last = f
        }
    })

    it("with reduced motion only fades, nothing scales", () => {
        for (const p of [0, 0.25, 0.5, 1]) {
            const f = revealFrame(p, true)
            expect(f.filmScale).toBe(1)
            expect(f.appScale).toBe(1)
            expect(f.filmOpacity).toBeCloseTo(1 - p, 5)
        }
    })

    it("holds the ends for a progress outside 0..1", () => {
        expect(revealFrame(-0.2, false)).toEqual(revealFrame(0, false))
        expect(revealFrame(1.3, false)).toEqual(revealFrame(1, false))
    })
})

describe("start animation: the loop", () => {
    it("the waiting player takes over at the end, the one that ended goes back to 4.5 s", () => {
        expect(loopTurn("a", true)).toEqual({ show: "b", rewind: "a" })
        expect(loopTurn("b", true)).toEqual({ show: "a", rewind: "b" })
    })

    it("a waiting player not loaded yet: the shown one goes back itself", () => {
        expect(loopTurn("a", false)).toEqual({ show: "a", rewind: "a" })
        expect(loopTurn("b", false)).toEqual({ show: "b", rewind: "b" })
    })

    it("takes turns without end: a → b → a", () => {
        let shown: "a" | "b" = "a"
        const seen: string[] = []
        for (let i = 0; i < 4; i++) {
            shown = loopTurn(shown, true).show
            seen.push(shown)
        }
        expect(seen).toEqual(["b", "a", "b", "a"])
    })

    it("a tap fades the sound in steps to silence, never louder", () => {
        expect(fadedVolume(1, 0, 6)).toBe(1)
        expect(fadedVolume(1, 3, 6)).toBeCloseTo(0.5, 5)
        expect(fadedVolume(0.8, 6, 6)).toBe(0)
        expect(fadedVolume(0.8, 9, 6)).toBe(0)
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

    it("no first frame: the normal fade, a tap only makes it faster, and the film never starts", () => {
        expect(playFilm(["noFrame"])).toEqual({ stage: "leaving", actions: ["leave"] })
        expect(playFilm(["noFrame", "skip"])).toEqual({ stage: "skipped", actions: ["leave", "skipLeave"] })
        expect(playFilm(["noFrame", "ready", "mainEnd", "latest"]).actions).toEqual(["leave"])
        expect(playFilm(["skip", "noFrame"]).actions).toEqual(["skipLeave"])
        expect(playFilm(["mainEnd", "noFrame"]).actions).toEqual(["idle"])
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

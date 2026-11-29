import fs from "node:fs"
import path from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import {
    forgetIntroRan, INTRO_LOGO_SIZE, INTRO_TIMELINE, INTRO_TOTAL_MS, introAlreadyRan, markIntroRan, nextIntroPhase, shouldHoldSplash,
    shouldPlayIntro, SPLASH_BACKGROUND, SPLASH_LOGO_WIDTH, startAnimationEnabled,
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
    it("is over within 2.2 s, every part before the fade", () => {
        expect(INTRO_TOTAL_MS).toBeLessThanOrEqual(2200)
        const t = INTRO_TIMELINE
        expect(t.hold + t.logoGrow).toBeLessThanOrEqual(t.leaveStart)
        expect(t.ringStart + t.ringGap + t.ringTravel).toBeLessThanOrEqual(t.leaveStart)
        expect(t.wordStart + t.wordIn).toBeLessThanOrEqual(t.leaveStart)
        expect(t.skipLeave).toBeLessThan(t.leave)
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

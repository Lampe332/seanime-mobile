import { beforeEach, describe, expect, it, vi } from "vitest"

const native = vi.hoisted(() => ({ calls: [] as string[] }))
vi.mock("expo-screen-orientation", () => ({
    OrientationLock: { LANDSCAPE: "LANDSCAPE", PORTRAIT: "PORTRAIT", PORTRAIT_UP: "PORTRAIT_UP" },
    lockAsync: (lock: string) => { native.calls.push(`lock:${lock}`); return Promise.resolve() },
    unlockAsync: () => { native.calls.push("unlock"); return Promise.resolve() },
}))
vi.mock("expo-sensors", () => ({
    Accelerometer: { isAvailableAsync: () => Promise.resolve(false), setUpdateInterval: () => undefined, addListener: () => ({ remove: () => undefined }) },
}))
vi.mock("react-native", () => ({ Dimensions: { get: () => ({ width: 400, height: 800 }) } }))

async function load() {
    vi.resetModules()
    native.calls.length = 0
    return import("./player-system")
}

describe("turnForView", () => {
    beforeEach(() => { native.calls.length = 0 })

    it("turns a phone to landscape for fullscreen", async () => {
        const system = await load()
        system.turnForView("full", false)
        expect(native.calls).toEqual(["lock:LANDSCAPE"])
        expect(system.turnedToLandscape()).toBe(true)
    })

    it("turns a phone upright for the box only after the app turned it", async () => {
        const system = await load()
        system.turnForView("box", false)
        expect(native.calls).toEqual([])
        system.turnForView("full", false)
        system.turnForView("box", false)
        await Promise.resolve(); await Promise.resolve()
        expect(native.calls).toContain("lock:PORTRAIT_UP")
        expect(system.turnedToLandscape()).toBe(false)
    })

    it("a second upright call does nothing", async () => {
        const system = await load()
        system.turnForView("full", false)
        system.turnForView("mini", false)
        const before = native.calls.length
        system.turnForView("mini", false)
        expect(native.calls.length).toBe(before)
    })

    it("releases a lock left by a killed app at the start, never one of this run", async () => {
        const system = await load()
        system.releaseLeftoverOrientation()
        expect(native.calls).toEqual(["unlock"])
        system.turnForView("full", false)
        system.releaseLeftoverOrientation()
        expect(native.calls).toEqual(["unlock", "lock:LANDSCAPE"])
    })

    it("never turns a tablet", async () => {
        const system = await load()
        system.turnForView("full", true)
        system.turnForView("box", true)
        expect(native.calls).toEqual([])
    })
})

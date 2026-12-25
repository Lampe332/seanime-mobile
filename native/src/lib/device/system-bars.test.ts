import { beforeEach, describe, expect, it, vi } from "vitest"

const setHidden = vi.fn()
const setVisibilityAsync = vi.fn((_value: string) => Promise.resolve())
vi.mock("react-native", () => ({ TurboModuleRegistry: { get: (name: string) => name === "StatusBarManager" ? { setHidden } : null } }))
vi.mock("expo-navigation-bar", () => ({ setVisibilityAsync: (value: string) => setVisibilityAsync(value) }))

const { applySystemBars, systemBarsHidden } = await import("./system-bars")

describe("systemBarsHidden", () => {
    it("hides both bars by default, like the old app's full screen", () => {
        expect(systemBarsHidden(false, false, false)).toEqual({ statusBar: true, navigationBar: true })
    })

    it("shows each bar only when its own switch is on", () => {
        expect(systemBarsHidden(false, true, false)).toEqual({ statusBar: true, navigationBar: false })
        expect(systemBarsHidden(true, false, false)).toEqual({ statusBar: false, navigationBar: true })
        expect(systemBarsHidden(true, true, false)).toEqual({ statusBar: false, navigationBar: false })
    })

    it("hides both in the fullscreen player whatever the switches say", () => {
        for (const status of [false, true]) {
            for (const navigation of [false, true]) {
                expect(systemBarsHidden(status, navigation, true)).toEqual({ statusBar: true, navigationBar: true })
            }
        }
    })
})

describe("applySystemBars", () => {
    beforeEach(() => {
        setHidden.mockClear()
        setVisibilityAsync.mockClear()
    })

    it("hides the status bar natively every time (RN's StatusBar record would skip it) and the navigation bar", () => {
        applySystemBars({ statusBar: true, navigationBar: true })
        applySystemBars({ statusBar: true, navigationBar: true })
        expect(setHidden).toHaveBeenCalledTimes(2)
        expect(setHidden).toHaveBeenCalledWith(true)
        expect(setVisibilityAsync).toHaveBeenCalledWith("hidden")
    })

    it("leaves a shown status bar alone and brings a shown navigation bar back", () => {
        applySystemBars({ statusBar: false, navigationBar: false })
        expect(setHidden).not.toHaveBeenCalled()
        expect(setVisibilityAsync).toHaveBeenCalledWith("visible")
        expect(setVisibilityAsync).not.toHaveBeenCalledWith("hidden")
    })

    it("does nothing harmful without the native module", () => {
        expect(() => applySystemBars({ statusBar: true, navigationBar: true }, null, () => Promise.reject(new Error("no window")))).not.toThrow()
    })
})

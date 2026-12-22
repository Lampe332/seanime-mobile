import { afterEach, expect, it, vi } from "vitest"

vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("expo-application", () => ({ nativeApplicationVersion: "4.6.1", nativeBuildVersion: "1" }))
vi.mock("expo-intent-launcher", () => ({}))

const { CHECK_LIMIT_MS, checkAppUpdate } = await import("./app-updater")

afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
})

const untilAborted = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("Aborted"))))

it.each([
    ["GitHub never answers", (signal: AbortSignal) => untilAborted(signal)],
    ["the answer stops half way", async (signal: AbortSignal) => ({ ok: true, json: () => untilAborted(signal) })],
])("the check ends when %s (DB10)", async (_name, answer) => {
    vi.useFakeTimers()
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => answer(init.signal!))
    const check = expect(checkAppUpdate()).rejects.toThrow("Aborted")
    await vi.advanceTimersByTimeAsync(CHECK_LIMIT_MS)
    await check
    expect(vi.getTimerCount()).toBe(0)
})

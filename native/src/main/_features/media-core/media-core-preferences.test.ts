import { storage } from "@/lib/storage"
import { beforeEach, expect, it, vi } from "vitest"

const KEY = "sea-media-core-preferences"

/** The preferences as a fresh start of the app reads them */
async function start(stored: Record<string, unknown>) {
    for (const [key, value] of Object.entries(stored)) storage.set(key, typeof value === "string" ? value : JSON.stringify(value))
    vi.resetModules()
    // the fresh module graph gets the same store
    vi.doMock("@/lib/storage", () => ({
        followStore: () => {},
        localStore: {
            getItem: (key: string) => storage.getString(key) ?? null,
            setItem: (key: string, value: string) => storage.set(key, value),
            removeItem: (key: string) => void storage.remove(key),
        },
    }))
    const { mediaCorePreferencesAtom } = await import("./media-core-preferences")
    const { createStore } = await import("jotai")
    return createStore().get(mediaCorePreferencesAtom)
}
const saved = () => JSON.parse(storage.getString(KEY)!) as { version: number }

beforeEach(() => storage.clearAll())

it("starts with the defaults and saves them", async () => {
    expect(await start({})).toMatchObject({ version: 3, autoPlay: false, autoNext: true, volume: 1, volumeBoost: 1, timestampMode: "elapsed" })
    expect(saved().version).toBe(3)
})

it("turns the old default autoplay off and keeps the rest", async () => {
    const preferences = await start({ [KEY]: { version: 2, autoPlay: true, volume: 0.4, volumeBoost: "x" } })
    expect(preferences).toMatchObject({ version: 3, autoPlay: false, volume: 0.4, volumeBoost: 1, skipPatterns: "" })
    expect(saved()).toEqual(preferences)
})

it("keeps a chosen autoplay", async () => {
    expect((await start({ [KEY]: { version: 3, autoPlay: true, skipPatterns: "recap" } })).autoPlay).toBe(true)
})

it("takes the values over from the former keys, the first key before the second", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await start({
        [KEY]: "{broken",
        "sea-video-core-volume": 0.5,
        "sea-mpv-core-volume": 0.9,
        "sea-mpv-core-auto-skip": true,
        "sea-video-core-muted": "{broken",
    })).toMatchObject({ volume: 0.5, autoSkip: true, muted: false, version: 3 })
})

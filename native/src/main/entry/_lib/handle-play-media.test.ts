import { beforeEach, describe, expect, it, vi } from "vitest"
import { streamPlaybackType } from "../_containers/torrent-stream/_lib/handle-torrent-stream"
import { createForcedStarts } from "./handle-play-media"

// native modules that do not load in Node; nothing here opens another app or page
vi.mock("react-native", () => ({ Platform: { OS: "android" }, AppState: {}, Linking: {}, NativeModules: {} }))
vi.mock("@/lib/external-player-link/open-external-player", () => ({ openExternalPlayer: vi.fn() }))
vi.mock("@/lib/external-player-link/watched-after-player", () => ({ openWithWatchedAsk: vi.fn() }))
vi.mock("@/lib/navigation", () => ({ useRouter: vi.fn() }))

const settled = () => new Promise(resolve => setTimeout(resolve, 0))

describe("a forced playback method", () => {
    beforeEach(() => createForcedStarts().resetForcePlaybackMethod())

    it("is there for the callback and stays for the start after it, for every caller", async () => {
        const starts = createForcedStarts()
        const seen: unknown[] = []
        starts.forcePlaybackMethodFn("nativeplayer", () => seen.push(starts.getForcePlaybackMethod()))
        starts.forcePlaybackMethodFn("externalPlayerLink", () => seen.push(starts.getForcePlaybackMethod()))
        expect(seen).toEqual([])
        await settled()
        expect(seen).toEqual(["nativeplayer", "externalPlayerLink"])
        expect(createForcedStarts().getForcePlaybackMethod()).toBe("externalPlayerLink")
    })
    it("runs the callback at once without a method and keeps the one set before", async () => {
        const starts = createForcedStarts()
        starts.forcePlaybackMethodFn("nativeplayer")
        await settled()
        const cb = vi.fn()
        starts.forcePlaybackMethodFn(undefined, cb)
        expect(cb).toHaveBeenCalledTimes(1)
        expect(starts.getForcePlaybackMethod()).toBe("nativeplayer")
    })
    it("can be reset inside a callback and used again", async () => {
        const starts = createForcedStarts()
        const dropped = vi.fn()
        const later = vi.fn()
        starts.forcePlaybackMethodFn("nativeplayer", () => {
            starts.resetForcePlaybackMethod()
            starts.forcePlaybackMethodFn("externalPlayerLink", later)
        })
        starts.forcePlaybackMethodFn("nativeplayer", dropped)
        await settled()
        expect(dropped).not.toHaveBeenCalled()
        expect(later).toHaveBeenCalledTimes(1)
        expect(starts.getForcePlaybackMethod()).toBe("externalPlayerLink")
    })
})

it("plays streams in the app unless another player is forced", () => {
    expect(streamPlaybackType(undefined, "app://x")).toBe("nativeplayer")
    expect(streamPlaybackType("externalPlayerLink", "app://x")).toBe("externalPlayerLink")
    expect(streamPlaybackType("externalPlayerLink", "")).toBe("default")
    expect(streamPlaybackType("playbackmanager", "app://x")).toBe("default")
})

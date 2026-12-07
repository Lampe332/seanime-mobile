import { describe, expect, it } from "vitest"
import { beginTrackLoad, createTrackLoadGuard, trackEpisodeKey, trackLoadCurrent } from "./track-load"

describe("track load guard", () => {
    const ep1 = trackEpisodeKey("file", "http://x/1.mkv")
    const ep2 = trackEpisodeKey("file", "http://x/2.mkv")

    it("an episode switch with the same playback id is a new episode", () => {
        expect(ep1).not.toBe(ep2)
        expect(trackEpisodeKey(undefined, undefined)).toBe(trackEpisodeKey(null, null))
    })

    it("a load stays current while its episode plays", () => {
        const g = createTrackLoadGuard()
        const run = beginTrackLoad(g, ep1)
        expect(trackLoadCurrent(g, run, ep1)).toBe(true)
    })

    it("the old episode's load is dropped once the next episode plays", () => {
        const g = createTrackLoadGuard()
        const run = beginTrackLoad(g, ep1)
        expect(trackLoadCurrent(g, run, ep2)).toBe(false)
    })

    it("a newer load replaces an older one of the same episode", () => {
        const g = createTrackLoadGuard()
        const first = beginTrackLoad(g, ep1)
        const second = beginTrackLoad(g, ep1)
        expect(trackLoadCurrent(g, first, ep1)).toBe(false)
        expect(trackLoadCurrent(g, second, ep1)).toBe(true)
    })

    it("the next episode's load is not undone by the previous one", () => {
        const g = createTrackLoadGuard()
        const old = beginTrackLoad(g, ep1)
        const next = beginTrackLoad(g, ep2)
        expect(trackLoadCurrent(g, old, ep2)).toBe(false)
        expect(trackLoadCurrent(g, next, ep2)).toBe(true)
    })
})

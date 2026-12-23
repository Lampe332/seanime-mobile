import type { Continuity_WatchHistory } from "@/api/generated/types"
import { describe, expect, it } from "vitest"
import { startedPercent } from "./episode-progress"

const history = { 9: { kind: "onlinestream", filepath: "", mediaId: 9, episodeNumber: 4, currentTime: 680, duration: 1360 } } as Continuity_WatchHistory

describe("the bar of a started episode in the online list", () => {
    it("shows how far the started episode is", () => {
        expect(startedPercent(history, 9, 4, 3)).toBe(50)
        expect(startedPercent(history, 9, 4, undefined)).toBe(50)
    })
    it("none for other episodes, without a known position and once the episode is finished", () => {
        expect(startedPercent(history, 9, 5, 3)).toBeUndefined()
        expect(startedPercent(history, 8, 4, 3)).toBeUndefined()
        expect(startedPercent(undefined, 9, 4, 3)).toBeUndefined()
        expect(startedPercent(history, 9, 4, 4)).toBeUndefined()
        expect(startedPercent({ 9: { ...history[9], currentTime: 1300 } }, 9, 4, 3)).toBeUndefined()
    })
})

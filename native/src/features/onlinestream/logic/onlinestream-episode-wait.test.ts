import { describe, expect, it } from "vitest"
import { episodeListWait } from "./onlinestream-episode-wait"

describe("episodeListWait", () => {
    it("shows the skeleton alone for the first 12 s", () => {
        expect(episodeListWait(0)).toBe("loading")
        expect(episodeListWait(11_999)).toBe("loading")
    })
    it("adds the hint from 12 s", () => {
        expect(episodeListWait(12_000)).toBe("slow")
        expect(episodeListWait(29_999)).toBe("slow")
    })
    it("gives up at 30 s", () => expect(episodeListWait(30_000)).toBe("timeout"))
})

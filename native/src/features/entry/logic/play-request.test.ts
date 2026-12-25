import { describe, expect, it } from "vitest"
import { playRequestStep, type PlayRequest } from "./play-request"

const page = { focused: true, ready: true, mediaId: "7", view: "onlinestream" as const, available: true }
const own: PlayRequest = { mediaId: 7, episode: 3, view: "onlinestream" }
const opening: PlayRequest = { ...own, opening: true }

describe("playRequestStep", () => {
    it("drops the page's own request once the page or its view changed", () => {
        expect(playRequestStep(own, page).request).toBe(own)
        expect(playRequestStep(own, { ...page, focused: false }).request).toBeNull()
        expect(playRequestStep(own, { ...page, mediaId: "8" }).request).toBeNull()
        expect(playRequestStep(own, { ...page, view: "library" }).request).toBeNull()
    })

    it("keeps a request of the player until its page is there", () => {
        for (const away of [{ focused: false }, { mediaId: "8" }, { ready: false, view: "library" as const }])
            expect(playRequestStep(opening, { ...page, ...away })).toEqual({ request: opening, openView: false })
    })

    it("opens the view, then goes on as an ordinary request", () => {
        expect(playRequestStep(opening, { ...page, view: "library" })).toEqual({ request: opening, openView: true })
        expect(playRequestStep(opening, page)).toEqual({ request: own, openView: false })
    })

    it("gives up when the view is hidden in the settings", () => {
        expect(playRequestStep(opening, { ...page, view: "library", available: false }).request).toBeNull()
    })
})

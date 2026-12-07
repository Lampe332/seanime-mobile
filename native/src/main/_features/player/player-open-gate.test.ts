import { describe, expect, it } from "vitest"
import { acceptWatch, createPlayerOpenGate, openRequested, playerClosed } from "./player-open-gate"

describe("player open gate", () => {
    it("opens the player for the stream it waited for", () => {
        const g = createPlayerOpenGate()
        openRequested(g)
        expect(acceptWatch(g)).toBe(true)
    })

    it("drops the watch of a stream the user closed while it loaded", () => {
        const g = createPlayerOpenGate()
        openRequested(g)
        playerClosed(g)
        expect(acceptWatch(g)).toBe(false)
    })

    it("a new request after the close opens again", () => {
        const g = createPlayerOpenGate()
        openRequested(g)
        playerClosed(g)
        openRequested(g)
        expect(acceptWatch(g)).toBe(true)
    })

    it("a watch without a request opens, also after an earlier close", () => {
        const g = createPlayerOpenGate()
        openRequested(g)
        acceptWatch(g)
        playerClosed(g)
        expect(acceptWatch(g)).toBe(true)
    })

    it("only the one closed request is dropped", () => {
        const g = createPlayerOpenGate()
        openRequested(g)
        playerClosed(g)
        expect(acceptWatch(g)).toBe(false)
        expect(acceptWatch(g)).toBe(true)
    })
})

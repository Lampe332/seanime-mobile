import { describe, expect, it, vi } from "vitest"
import { aheadFrom, type AheadWatch, createAheadLine, STEADY_SECONDS, watchAhead } from "./onlinestream-ahead"

/** The seconds at which the next episode is asked for, one time report a second */
function asksOf(key: string, from: number, to: number, before: AheadWatch | null = null) {
    const asks: number[] = []
    let last = before
    for (let seconds = from; seconds <= to; seconds++) {
        const { watch, due } = watchAhead(last, { key, seconds, minutes: 24 })
        if (due) asks.push(seconds)
        last = { ...watch, asked: watch.asked || due }
    }
    return { asks, last }
}

describe("asking for the next episode", () => {
    it("starts in the second half, late enough for the answer to be kept until the end", () => {
        expect(aheadFrom(24)).toBe(15 * 60)
        expect(aheadFrom(undefined)).toBe(15 * 60)
        expect(aheadFrom(10)).toBe(5 * 60)
    })

    it("happens once per episode, after steady play", () => {
        const first = asksOf("e2", 0, 24 * 60)
        expect(first.asks).toEqual([15 * 60])
        expect(asksOf("e3", 1200, 1300, first.last).asks).toEqual([1200 + STEADY_SECONDS])
    })

    it("waits for steady play again after a jump", () => {
        const { last } = asksOf("e2", 0, 100)
        expect(asksOf("e2", 1000, 1100, last).asks).toEqual([1000 + STEADY_SECONDS])
    })
})

it("sends one request at a time and keeps a failure to itself", async () => {
    const line = createAheadLine()
    let fail = () => {}
    const send = vi.fn(() => new Promise((_, reject) => {
        fail = () => reject(new Error("down"))
    }))
    expect(line(send)).toBe(true)
    expect(line(send)).toBe(false)
    fail()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(line(send)).toBe(true)
    expect(send).toHaveBeenCalledTimes(2)
})

import { describe, expect, it, vi } from "vitest"
import { aheadFrom, type AheadWatch, createAheadLine, STEADY_SECONDS, watchAhead } from "./onlinestream-ahead"

/** The seconds at which the next episode is asked for, one time report a second; the controls are up at `controls` */
function asksOf(key: string, from: number, to: number, before: AheadWatch | null = null, controls: number[] = []) {
    const asks: number[] = []
    let last = before
    for (let seconds = from; seconds <= to; seconds++) {
        const { watch, due } = watchAhead(last, { key, seconds, minutes: 24, controls: controls.includes(seconds), now: seconds * 1000 })
        if (due) asks.push(seconds)
        last = due ? { ...watch, askedAt: seconds * 1000 } : watch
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

    it("happens early with the controls open, and again only once that answer is gone", () => {
        expect(asksOf("e2", 0, 24 * 60, null, [5, 300, 500]).asks).toEqual([300, 930])
        // an answer that lives until the end is not asked for twice
        expect(asksOf("e2", 0, 24 * 60, null, [840, 1000]).asks).toEqual([840])
    })

    it("leaves a stream that just started alone, controls or not", () => {
        expect(asksOf("e2", 0, STEADY_SECONDS - 1, null, [0, 1, 2, 3, 10]).asks).toEqual([])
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

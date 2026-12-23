// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk"); Messreihen erfunden, in g wie expo-sensors

import { describe, expect, it } from "vitest"
import { SHAKE_REST, shakeStep } from "./shake"

const STEP = 50

/** The times (ms) at which a series of measurements every 50 ms counts as a shake */
function shakes(seconds: number, at: (t: number) => [number, number, number], start = 0): number[] {
    let state = SHAKE_REST
    const times: number[] = []
    for (let ms = 0; ms <= seconds * 1000; ms += STEP) {
        const result = shakeStep(state, ...at(ms / 1000), start + ms)
        state = result.state
        if (result.shaken) times.push(ms)
    }
    return times
}

const wave = (t: number, hz: number) => Math.sin(2 * Math.PI * hz * t)
/** One bump of `height` g around `middle` seconds */
const bump = (t: number, middle: number, width: number, height: number) => height * Math.exp(-(((t - middle) / width) ** 2))

describe("what is no shake", () => {
    it("lying still", () => expect(shakes(5, () => [0, 0, 1])).toEqual([]))

    it("walking with the phone in the hand", () => {
        expect(shakes(20, t => [0.12 * wave(t, 1), 0.6 + 0.25 * wave(t, 2), 0.8 + 0.3 * wave(t, 2)])).toEqual([])
    })

    it("putting it down on a table: one hard knock and a small bounce", () => {
        for (let shift = 0; shift < STEP; shift += 10) {
            expect(shakes(2, t => [0, 0, 1 + bump(t, 1 + shift / 1000, 0.03, 1.6) - bump(t, 1.15 + shift / 1000, 0.03, 0.4)])).toEqual([])
        }
    })

    it("picking it up: a lift, a turn, a stop", () => {
        expect(shakes(2, t => {
            const turn = Math.min(1, Math.max(0, (t - 0.5) / 0.6)) * 1.1
            const pull = 1 + bump(t, 0.6, 0.12, 0.4) - bump(t, 1, 0.12, 0.35)
            return [0, Math.sin(turn) * pull, Math.cos(turn) * pull]
        })).toEqual([])
    })

    it("two knocks more than 400 ms apart", () => {
        expect(shakes(3, t => [0, 0, 1 + bump(t, 1, 0.02, 1.5) + bump(t, 1.6, 0.02, 1.5)])).toEqual([])
    })

    it("a sensor that sends nonsense", () => expect(shakes(1, () => [NaN, 0, 1])).toEqual([]))
})

describe("a shake", () => {
    it("counts for slow and fast hands, in every direction", () => {
        for (const hz of [2.5, 3.3, 4, 5, 6]) {
            expect(shakes(1.5, t => [1.8 * wave(t, hz), 0.5, 0.86]).length).toBeGreaterThan(0)
            expect(shakes(1.5, t => [0, 1 + 1.8 * wave(t, hz), 0]).length).toBeGreaterThan(0)
        }
    })

    it("counts within the first half second", () => {
        expect(shakes(1, t => [1.8 * wave(t, 4), 0, 1])[0]).toBeLessThanOrEqual(500)
    })

    it("rests 650 ms before the next one", () => {
        const times = shakes(4, t => [2 * wave(t, 4), 0, 1])
        expect(times.length).toBeGreaterThanOrEqual(3)
        for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(650)
    })

    it("works with the clock of the phone, too", () => {
        expect(shakes(1, t => [1.8 * wave(t, 4), 0, 1], 1_798_000_000_000).length).toBeGreaterThan(0)
    })
})

// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")

/*
 * Recognizes a shake from the accelerometer (expo-sensors, in g, one measurement every 50 ms): two jolts within 400 ms.
 * Start with SHAKE_REST and feed every measurement in; `state` goes into the next step, `shaken` is true once per shake.
 */

/** How far from 1 g (lying still) a measurement must be to count as a jolt */
const JOLT_G = 0.55
/** The second jolt comes within this time … */
const PAIR_MS = 400
/** … and not in the very next measurement: that is still the same knock (putting the phone down) */
const APART_MS = 80
const PAUSE_MS = 650

/** The times of the first jolt and of the last shake, null: none */
export type ShakeState = { joltAt: number | null, shakenAt: number | null }

export const SHAKE_REST: ShakeState = { joltAt: null, shakenAt: null }

/** Whether `now` is less than `ms` after `then`; a clock that was set back does not count */
const within = (then: number | null, now: number, ms: number) => then !== null && now >= then && now - then < ms

export function shakeStep(state: ShakeState, x: number, y: number, z: number, now: number): { state: ShakeState, shaken: boolean } {
    // written this way round so NaN is no jolt
    const jolt = Math.abs(Math.hypot(x, y, z) - 1) > JOLT_G
    if (!jolt || within(state.shakenAt, now, PAUSE_MS) || within(state.joltAt, now, APART_MS)) return { state, shaken: false }
    if (within(state.joltAt, now, PAIR_MS + 1)) return { state: { joltAt: null, shakenAt: now }, shaken: true }
    return { state: { ...state, joltAt: now }, shaken: false }
}

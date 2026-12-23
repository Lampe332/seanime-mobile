// geschrieben nach: eigener Entwurf (Winter-Special "Erster Schnee")

/** A dot of a far layer, in dp */
export type SnowDot = { x: number, y: number, r: number, opacity: number }

/** A far layer: one picture, wider and taller than the screen, that moves as a whole */
export type FarLayer = { width: number, height: number, travel: number, speed: number, sway: number, dots: SnowDot[] }

/** clump: a soft core with a few lobes grown into it. crystal: six fine arms. blur: right before the eye, out of focus. */
export type FlakeKind = "clump" | "crystal" | "blur"

/** A single flake near the viewer. `lobes` are in units of its radius. */
export type Flake = {
    kind: FlakeKind
    r: number
    x: number
    y: number
    speed: number
    opacity: number
    delay: number
    sway: number
    period: number
    phase: number
    breeze: number
    turn: number
    spin: number
    lobes: { x: number, y: number, r: number }[]
}

export const FLAKES_MAX = 12

const TAU = Math.PI * 2
/** Room at each side of a far layer for its sway */
const SIDE = 20
const FAR = [
    { speed: 45, sway: 8, dots: 64, r: [0.7, 1.25], opacity: [0.35, 0.6] },
    { speed: 70, sway: 14, dots: 46, r: [1.3, 2.2], opacity: [0.45, 0.75] },
]
const NEAR: { kind: FlakeKind, count: number, r: [number, number], speed: [number, number], opacity: [number, number] }[] = [
    { kind: "clump", count: 5, r: [4.5, 6.5], speed: [92, 116], opacity: [0.75, 0.9] },
    { kind: "crystal", count: 3, r: [7, 9.5], speed: [104, 126], opacity: [0.75, 0.9] },
    { kind: "clump", count: 2, r: [10, 13], speed: [138, 160], opacity: [0.5, 0.65] },
    { kind: "blur", count: 2, r: [24, 34], speed: [185, 220], opacity: [0.24, 0.32] },
]

/** mulberry32: the same seed always gives the same sequence, each value 0 <= r < 1. */
function randomFrom(seed: number): () => number {
    let state = seed >>> 0
    return () => {
        state = state + 0x6d2b79f5 >>> 0
        let n = Math.imul(state ^ state >>> 15, state | 1)
        n ^= n + Math.imul(n ^ n >>> 7, n | 61)
        return ((n ^ n >>> 14) >>> 0) / 4294967296
    }
}

/** Everything of one snowfall over a screen of `width` x `height` dp. A low screen snows slower, a high one faster. */
export function snowScene(width: number, height: number, seconds: number, seed: number): { far: FarLayer[], flakes: Flake[] } {
    const random = randomFrom(seed)
    const between = ([low, high]: readonly number[]) => low + (high - low) * random()
    const pace = Math.min(1.25, Math.max(0.6, height / 900))
    // more dots on a tablet, so its sky is not emptier than the phone's
    const share = Math.min(1.6, Math.max(1, width * height / (412 * 915)))

    const far = FAR.map(({ speed, sway, dots, r, opacity }): FarLayer => {
        const layer = { width: width + SIDE * 2, height: height + speed * pace * seconds }
        const placed: SnowDot[] = []
        for (let i = 0; i < Math.round(dots * share); i++) {
            const radius = between(r)
            let best = { x: 0, y: 0, free: -1 }
            // the freest of three places: no clusters, and no grid either
            for (let k = 0; k < 3; k++) {
                const x = radius + (layer.width - radius * 2) * random()
                const y = radius + (layer.height - radius * 2) * random()
                const free = Math.min(1e9, ...placed.map(d => (d.x - x) ** 2 + (d.y - y) ** 2))
                if (free > best.free) best = { x, y, free }
            }
            placed.push({ x: best.x, y: best.y, r: radius, opacity: between(opacity) })
        }
        return { ...layer, travel: speed * pace * seconds, speed: speed * pace, sway, dots: placed }
    })

    const total = NEAR.reduce((sum, kind) => sum + kind.count, 0)
    // each flake has its own column; steps of 5 of 12 keep neighbours in the list apart on the screen
    let place = Math.floor(random() * total)
    const flakes = NEAR.flatMap(({ kind, count, r, speed, opacity }) => Array.from({ length: count }, (_, i): Flake => {
        place = (place + 5) % total
        const sway = 10 + 14 * random()
        const breeze = kind === "blur" ? 34 : 22
        const edge = sway + breeze
        return {
            kind,
            r: between(r),
            x: edge + (width - edge * 2) * (place + 0.15 + 0.7 * random()) / total,
            // spread over the upper part and above it: some hang in the air already, others come in over time
            y: height * (-0.3 + 0.8 * (i + random()) / count),
            speed: between(speed) * pace,
            opacity: between(opacity),
            delay: 0.9 * random(),
            sway,
            period: 3.6 + 2.4 * random(),
            phase: TAU * random(),
            breeze,
            turn: 360 * random(),
            spin: (random() < 0.5 ? -1 : 1) * (10 + 16 * random()),
            // five of uneven size and reach: four even ones look like a cube
            lobes: Array.from({ length: 5 }, (_, k) => {
                const angle = TAU * (k + 0.8 * random()) / 5
                const reach = 0.24 + 0.24 * random()
                return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach, r: 0.28 + 0.22 * random() }
            }),
        }
    }))
    return { far, flakes }
}

function smooth(from: number, to: number, value: number): number {
    "worklet"
    const p = Math.min(1, Math.max(0, (value - from) / (to - from)))
    return p * p * (3 - 2 * p)
}

/** The one slow breath of wind all three depths share, -1 to 1 */
function wind(t: number): number {
    "worklet"
    return Math.sin(t * 0.6 + 0.5)
}

/** Where a far layer stands after `t` seconds of a fall of `total`. */
export function farPose(layer: { travel: number, sway: number }, t: number, total: number) {
    "worklet"
    return {
        x: wind(t) * layer.sway - SIDE,
        y: layer.travel * (t / total - 1),
        opacity: smooth(0, 1.4, t) * (1 - smooth(total - 1.8, total, t)),
    }
}

/** Where the middle of a near flake is after `t` seconds; one that left at the bottom comes in again at the top. */
export function flakePose(flake: Omit<Flake, "lobes" | "kind">, t: number, total: number, height: number) {
    "worklet"
    const angle = TAU * t / flake.period + flake.phase
    // it slips sideways fast and falls slowly, then hangs at the turn: twice per swing
    const fallen = flake.y + flake.speed * (t + 0.02 * flake.period * Math.sin(angle * 2))
    const round = height + flake.r * 2
    return {
        x: flake.x + flake.sway * Math.sin(angle) + flake.breeze * wind(t),
        y: fallen > height + flake.r ? fallen - round * Math.ceil((fallen - height - flake.r) / round) : fallen,
        rotate: flake.turn + flake.spin * t + 14 * Math.sin(angle),
        opacity: flake.opacity * smooth(flake.delay, flake.delay + 1.2, t) * (1 - smooth(total - 1.6, total - 0.1, t)),
    }
}

/** A snow crystal in a 24 x 24 box: one arm, to be drawn six times (each turned by 60 degrees around the middle). */
export const CRYSTAL_ARM = "M12 12V1.6M12 4.6L9.6 2.7M12 4.6L14.4 2.7M12 8L9.3 5.9M12 8L14.7 5.9"

export type SnowInk = { far: string, body: string, rim: string, crystal: string }

/** White on dark. On light white would not show, so there everything is a soft blue-grey. */
export const SNOW_INK: Record<"dark" | "light", SnowInk> = {
    dark: { far: "#ffffff", body: "#ffffff", rim: "#dfe9f5", crystal: "#ffffff" },
    light: { far: "#9db7d1", body: "#b3cae0", rim: "#9db7d1", crystal: "#8dabc9" },
}

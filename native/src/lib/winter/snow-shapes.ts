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

/** open: over the whole width of the screen. round: rounded off at both ends, on the floating bar. */
export type BlanketEnds = "open" | "round"

/** The blanket of snow on the bar: one still picture of `width` x `height` dp. A point's `top` is its height over the bar. */
export type SnowBlanket = {
    width: number
    height: number
    points: { x: number, top: number }[]
    /** the snow, and the drift that shows behind its hollows */
    body: string
    back: string
    /** the upper edge alone */
    crest: string
    /** the same mounds again and again, each a little deeper and further from the light: together a soft shade that follows the shape */
    folds: string[]
    /** fine grains in one stroke, and the few that catch the light */
    grain: string
    glints: { x: number, y: number, r: number, star: boolean }[]
}

/** Room over the highest mound and beside both ends for the snow's soft shadow */
export const BLANKET_AIR = 6
const FOLDS = 14
const HOLLOW = [0.6, 0.84]
const MOUND = [1.02, 1.35]

/** Uneven mounds and hollows from left to right: a height for every x, as a share of the depth */
function drift(width: number, random: () => number, hollow: readonly number[], mound: readonly number[]): (x: number) => number {
    const knots: { x: number, level: number }[] = []
    let up = random() < 0.5
    for (let x = -60 * random(); x < width + 90; x += 24 + 40 * random()) {
        const [low, high] = up ? mound : hollow
        knots.push({ x, level: low + (high - low) * random() })
        up = !up
    }
    return x => {
        const next = Math.max(1, knots.findIndex(knot => knot.x > x))
        const [a, b] = [knots[next - 1], knots[next]]
        const [low, high] = a.level < b.level ? [a, b] : [b, a]
        const p = Math.min(1, Math.max(0, (x - low.x) / (high.x - low.x)))
        // broad backs and narrow hollows, as wind leaves them
        return low.level + (high.level - low.level) * ((1 - Math.cos(Math.PI * p)) / 2) ** 0.75
    }
}

const at = (n: number) => String(Math.round(n * 100) / 100)

/** A soft line through the points, from the first to the last */
function softLine(points: { x: number, top: number }[], height: number): string {
    const y = (top: number) => at(height - top)
    let line = `L${at(points[0].x)} ${y(points[0].top)}`
    for (let i = 1; i < points.length - 1; i++) {
        const [here, next] = [points[i], points[i + 1]]
        line += `Q${at(here.x)} ${y(here.top)} ${at((here.x + next.x) / 2)} ${y((here.top + next.top) / 2)}`
    }
    const last = points[points.length - 1]
    return line + `L${at(last.x)} ${y(last.top)}`
}

/** The blanket for a bar of `width` dp under `depth` dp of snow (at most 14.5). The seed sets its shape, the depth only its height. */
export function snowBlanket(width: number, depth: number, seed: number, ends: BlanketEnds): SnowBlanket {
    const random = randomFrom(seed)
    const height = Math.ceil(depth * MOUND[1]) + BLANKET_AIR
    // round ends run out like a heap, they do not stand upright
    const end = (x: number, reach: number) => ends === "open" ? 1 : (1 - (1 - Math.min(1, Math.min(x, width - x) / reach)) ** 2) ** 0.54
    const xs = ends === "open" ? [] : [0.3, 1, 2, 3.4].flatMap(x => [x, width - x])
    const steps = Math.round(width / 4)
    for (let i = 0; i <= steps; i++) xs.push(width * i / steps)
    xs.sort((a, b) => a - b)
    const front = drift(width, random, HOLLOW, MOUND)
    const behind = drift(width, random, [0.8, 0.95], [1.05, 1.3])
    const points = xs.map(x => ({ x, top: depth * front(x) * end(x, 22) }))
    const line = softLine(points, height)
    const backLine = softLine(xs.map(x => ({ x, top: depth * behind(x) * end(x, 40) })), height)
    const close = (path: string) => `M0 ${height}${path}L${width} ${height}Z`

    // light from the upper left: the shade starts deeper on the slopes that face it
    const folds = Array.from({ length: FOLDS }, (_, i) => {
        const deep = depth * 0.058 * (i + 1)
        return close(softLine(points.map(({ x, top }) => ({ x, top: Math.max(0, Math.min(top, depth * front(x - deep * 1.6) * end(x, 22)) - deep) })), height))
    })

    const place = () => {
        const x = 8 + (width - 16) * random()
        return { x, top: depth * front(x) * end(x, 22) }
    }
    let grain = ""
    for (let i = 0; i < width / 3; i++) {
        const { x, top } = place()
        grain += `M${at(x)} ${at(height - top * (0.2 + 0.65 * random()))}h.01`
    }
    // one to a stretch, so they never crowd
    const count = Math.max(4, Math.round(width / 40))
    const glints = Array.from({ length: count }, (_, i) => {
        const x = 10 + (width - 20) * (i + 0.15 + 0.7 * random()) / count
        const top = depth * front(x) * end(x, 22)
        const star = i % 4 === 1
        return { x, y: height - top * (0.42 + 0.33 * random()), r: star ? 1.4 + 0.6 * random() : 0.35 + 0.25 * random(), star }
    })
    return { width, height, points, body: close(line), back: close(backLine), crest: "M" + line.slice(1), folds, grain, glints }
}

/** How high the snow lies at `x`, in dp over the bar */
export function snowTop({ points }: Pick<SnowBlanket, "points">, x: number): number {
    const next = points.findIndex(point => point.x >= x)
    if (next <= 0) return points[next === 0 ? 0 : points.length - 1].top
    const [a, b] = [points[next - 1], points[next]]
    return a.top + (b.top - a.top) * (x - a.x) / (b.x - a.x)
}

/** Room at each end of the floating bar: only its straight piece carries snow */
const PILL_INDENT = 24

/** Where the blanket lies in Home's page, which runs under the bar: `bottom` is the bar's top edge */
export function blanketPlace({ windowWidth, inset, barHeight, rail, pill }: {
    windowWidth: number
    inset: number
    barHeight: number
    /** the tablet's rail stands beside the page: the snow lies on the page's lower edge */
    rail: boolean
    pill: { left: number, width: number, height: number, gap: number } | null
}): { bottom: number, left: number, right: number, ends: BlanketEnds } {
    if (rail) return { bottom: 0, left: 0, right: 0, ends: "open" }
    if (!pill) return { bottom: barHeight + inset, left: 0, right: 0, ends: "open" }
    return { bottom: inset + pill.gap + pill.height, left: pill.left + PILL_INDENT, right: windowWidth - pill.left - pill.width + PILL_INDENT, ends: "round" }
}

/** A star of four fine rays around 0, 0 with a reach of 1 */
export const GLINT_STAR = "M0 -1Q.07 -.07 .8 0Q.07 .07 0 1Q-.07 .07 -.8 0Q-.07 -.07 0 -1Z"

export const STIR_MS = 900
/** Height of the picture the stirred up snow is drawn in */
export const POWDER_HEIGHT = 64

/** A share of the snow in the air: moves as one picture. `delay` is in shares of the whole; a puff is flat, `r` is half its width. */
export type SnowPowder = { rise: number, drift: number, delay: number, dots: SnowDot[], dust: string, puffs: SnowDot[] }

/** The snow stirred up: 24 flakes and a little haze across the bar, in `groups` pictures */
export function snowPowder(width: number, groups: number, seed: number): SnowPowder[] {
    const random = randomFrom(seed)
    const between = (low: number, high: number) => low + (high - low) * random()
    const powder = Array.from({ length: groups }, (_, i): SnowPowder => ({ rise: 30 + 9 * i, drift: [7, -5, 11][i], delay: 0.05 * i, dots: [], dust: "", puffs: [] }))
    for (let i = 0; i < 24; i++) {
        const r = i % 6 === 0 ? between(1.8, 2.3) : between(0.7, 1.5)
        // most of it stays low, few flakes get high
        const up = 6 + 46 * random() ** 1.7
        powder[i % groups].dots.push({ x: 12 + (width - 24) * (i + random()) / 24, y: POWDER_HEIGHT - up, r, opacity: between(0.7, 1) })
    }
    for (let i = 0; i < width / 5; i++) {
        powder[i % groups].dust += `M${at(6 + (width - 12) * random())} ${at(POWDER_HEIGHT - 4 - 40 * random() ** 2)}h.01`
    }
    // flat and wide, each over its neighbors: a low cloud along the whole bar
    const puffs = Math.max(6, Math.round(width / 34))
    for (let i = 0; i < puffs; i++) {
        const r = Math.min(width / 3, between(38, 62))
        powder[i % groups].puffs.push({ x: r + (width - r * 2) * (i + random()) / puffs, y: POWDER_HEIGHT - between(8, 18), r, opacity: between(0.35, 0.6) })
    }
    return powder
}

/** Where a share of the stirred up snow stands after `t` of the whole (0 to 1): up fast, then it hangs and sinks */
export function powderPose({ rise, drift, delay }: Pick<SnowPowder, "rise" | "drift" | "delay">, t: number) {
    "worklet"
    const p = Math.min(1, Math.max(0, (t - delay) / (1 - delay)))
    const up = 1 - (1 - Math.min(1, p / 0.42)) ** 3
    return {
        x: drift * p,
        y: rise * (1 - up) + 16 * smooth(0.34, 1, p),
        opacity: smooth(0, 0.1, p) * (1 - smooth(0.42, 1, p)),
    }
}

export type BlanketInk = {
    /** the snow in the light, and the drift behind it from top to bottom */
    light: string, back: string, backFoot: string
    /** one fold of the shade; the darkest, right on the bar */
    shade: string, shadeOpacity: number, foot: string
    /** a line around the snow, where the page is as light as the snow */
    edge: string, edgeOpacity: number
    /** the shadow it throws on the page behind it */
    cast: string, castOpacity: number
    powder: string
}

/** White with bluish shade; on light an edge in blue-grey carries the shape */
export const BLANKET_INK: Record<"dark" | "light", BlanketInk> = {
    dark: {
        light: "#ffffff", back: "#d3e0ef", backFoot: "#9db5d1", shade: "#86a5cb", shadeOpacity: 0.053, foot: "#6d8db5",
        edge: "#ffffff", edgeOpacity: 0, cast: "#000000", castOpacity: 0.05, powder: "#ffffff",
    },
    light: {
        light: "#ffffff", back: "#dbe6f1", backFoot: "#b9cbde", shade: "#93b0cf", shadeOpacity: 0.05, foot: "#86a4c4",
        edge: "#9fb8d2", edgeOpacity: 0.7, cast: "#5f7fa3", castOpacity: 0.025, powder: "#b3cae0",
    },
}

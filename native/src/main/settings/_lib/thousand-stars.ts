// geschrieben nach: eigener Entwurf (Easter Egg "Tausend Lichter"); mulberry32 ist ein bekannter, freier Zufallsgenerator

/*
 * The thanks for the downloads and stars in Settings → About: one light per download is spread over the night sky, they
 * gather wave by wave into the number, and the stars fly up and form a crown above it. Everything here is pure (no React,
 * no storage) so the picture can be tested; the *At functions are worklets, one call per frame and moving group.
 */

/**
 * The state on GitHub, the only place for both numbers: the lights, the digits, the crown, the counter, every text and
 * the tests follow. DOWNLOADS is rounded down to full hundreds, so it is still true a while later.
 */
export const DOWNLOADS: number = 3600
export const STARS: number = 37

/** Milliseconds from fading in. */
export const STARS_TIME = {
    backdrop: 240, close: 200,
    gatherStart: 500, gatherStep: 150, gather: 900, waveLand: 640,
    peak: 2750, pulse: 460, flash: 1000,
    starStart: 2900, starSpan: 648, starFlight: 720, topStart: 3640, topFlight: 760,
    headline: 3200, body: 3320, rise: 360, card: 3900, cardIn: 460, sheenStart: 4600, sheen: 900,
    idle: 15600, shoot: 900,
} as const
/** The strong ease-in-out the lights gather on (the tour's travel curve on a tablet): they leave slowly and settle. */
export const GATHER_EASE = [0.77, 0, 0.175, 1] as const
export const WAVES = 10
/** The room for the number; longer numbers get smaller digits in it. */
export const VIEW = { width: 164, height: 70 } as const
export const STAR_GOLD = ["#f7c948", "#fde68a"] as const
/** One warm white to gold tone per wave: the waves are shuffled, so neighbouring dots differ. */
export const LIGHT_TONES = ["#fffaf0", "#ffe7b0", "#ffd772", "#fff3d6", "#f9cc55", "#ffe3a0", "#fffaf0", "#fbd066", "#ffeec6", "#ffdd8a"] as const

/** The night: dark blue above, lighter towards the horizon, warm light behind two ridges; the same in the light theme. */
export const NIGHT = {
    sky: "linear-gradient(180deg, #02040d 0%, #071026 42%, #122046 74%, #2a3560 100%)",
    horizon: "radial-gradient(ellipse at 50% 100%, rgba(255, 186, 96, 0.62) 0%, rgba(240, 150, 84, 0.26) 36%, rgba(240, 150, 84, 0) 72%)",
    halo: "radial-gradient(ellipse at 50% 50%, rgba(255, 176, 78, 0.4) 0%, rgba(226, 112, 62, 0.17) 40%, rgba(170, 70, 90, 0) 70%)",
    flash: "radial-gradient(circle at 50% 50%, rgba(255, 250, 235, 0.95) 0%, rgba(255, 220, 140, 0.5) 24%, rgba(255, 200, 110, 0) 68%)",
    trail: "linear-gradient(180deg, rgba(255, 240, 200, 0.95) 0%, rgba(247, 201, 72, 0.4) 35%, rgba(247, 201, 72, 0) 100%)",
    farRidge: "#0b1430", nearRidge: "#040817",
} as const
/** The two ridges, viewBox 0 0 100 40, stretched over the window's width. */
export const FAR_RIDGE = "M0 24C8 20 13 12 20 13C27 14 30 22 38 21C46 20 50 9 58 8C66 7 70 18 78 19C87 20 93 13 100 11V40H0Z"
export const NEAR_RIDGE = "M0 30C10 24 18 27 28 31C40 35 50 32 60 27C70 22 82 24 100 32V40H0Z"

/** Four-pointed spark, viewBox 0 0 24 24. */
export const SPARK_PATH = "M12 0C12.9 7.2 16.8 11.1 24 12C16.8 12.9 12.9 16.8 12 24C11.1 16.8 7.2 12.9 0 12C7.2 11.1 11.1 7.2 12 0Z"

/** mulberry32: the same seed always gives the same sequence, each value 0 <= r < 1. */
export function seeded(seed: number): () => number {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100

/*
 * The digits as tubes: lines and arcs along the middle of the stroke, 58 high, y down, angles in degrees clockwise from the
 * right. Where two tubes cross, the one listed first owns the place.
 */
type Line = [x1: number, y1: number, x2: number, y2: number]
type Arc = [cx: number, cy: number, r: number, from: number, to: number]
type Digit = { width: number, tubes: (Line | Arc)[] }
const TALL = 58
const THICK = 12
const GAP = 6.5
/** Tubes that go on into each other run clockwise like the arcs, so the lights keep their distance across the joint. */
const SIX: Digit = { width: 24, tubes: [[0, 46, 0, 12], [12, 12, 12, 180, 322], [12, 46, 12, 0, 180], [24, 38, 24, 46], [12, 38, 12, 180, 360]] }
/** The digit turned by half a turn: the 9 is the 6 upside down. */
const turned = ({ width, tubes }: Digit): Digit => ({
    width,
    tubes: tubes.map(([a, b, c, d, e]) => e === undefined ? [width - a, TALL - b, width - c, TALL - d] : [width - a, TALL - b, c, d + 180, e + 180]),
})
const DIGITS: Digit[] = [
    { width: 24, tubes: [[0, 46, 0, 12], [24, 12, 24, 46], [12, 12, 12, 180, 360], [12, 46, 12, 0, 180]] },
    { width: 14, tubes: [[14, -6, 14, 64], [0, 9, 14, -1]] },
    { width: 24, tubes: [[-6, 58, 30, 58], [12, 12, 12, 180, 389], [22.5, 17.8, 1, 58]] },
    { width: 24.5, tubes: [[10, 14.5, 14.5, -138, 90], [10, 43.5, 14.5, -90, 138], [4, 29, 10, 29]] },
    { width: 26, tubes: [[-6, 42, 32, 42], [19, 20, 19, 64], [11.6, -4.5, 0, 42]] },
    { width: 24, tubes: [[-3, 0, 25, 0], [9, 43, 15, -122, 138], [3, 0, 1, 34]] },
    SIX,
    { width: 24, tubes: [[-6, 0, 30, 0], [24, 0, 7.4, 62.4]] },
    { width: 30, tubes: [[15, 14, 14, 0, 360], [15, 43, 15, 0, 360]] },
    turned(SIX),
]

/** A tube in its place in VIEW: how long it is, the point `along` it and `off` beside it, and whether it covers a point. */
type Tube = { arc: boolean, x: number, y: number, r: number, from: number, length: number, ux: number, uy: number, digit: number }

function numberTubes(downloads: number): { tubes: Tube[], scale: number } {
    const digits = [...String(downloads)].map(char => DIGITS[Number(char)]!)
    const total = digits.reduce((sum, digit) => sum + digit.width + THICK, GAP * (digits.length - 1))
    const scale = Math.min(VIEW.width / total, VIEW.height / (TALL + THICK))
    let left = (VIEW.width - total * scale) / 2 + THICK / 2 * scale
    const top = (VIEW.height - TALL * scale) / 2
    const tubes = digits.flatMap((digit, index) => {
        const placed = digit.tubes.map(([a, b, c, d, e]): Tube => {
            const x = left + a * scale
            const y = top + b * scale
            if (e !== undefined) return { arc: true, x, y, r: c * scale, from: d * Math.PI / 180, length: (e - d) * Math.PI / 180, ux: 0, uy: 0, digit: index }
            const length = Math.hypot(c - a, d - b)
            return { arc: false, x, y, r: 0, from: 0, length: length * scale, ux: (c - a) / length, uy: (d - b) / length, digit: index }
        })
        left += (digit.width + THICK + GAP) * scale
        return placed
    })
    return { tubes, scale }
}

function covers(tube: Tube, x: number, y: number, reach: number, past: number): boolean {
    const dx = x - tube.x
    const dy = y - tube.y
    if (!tube.arc) {
        const along = dx * tube.ux + dy * tube.uy
        return along >= -past && along <= tube.length + past && Math.abs(dy * tube.ux - dx * tube.uy) < reach
    }
    const away = dx * dx + dy * dy
    const inner = Math.max(0, tube.r - reach)
    if (away <= inner * inner || away >= (tube.r + reach) * (tube.r + reach)) return false
    const turn = (Math.atan2(dy, dx) - tube.from + past / tube.r) % (2 * Math.PI)
    return (turn < 0 ? turn + 2 * Math.PI : turn) <= tube.length + 2 * past / tube.r
}

/** Strings of lights along the tubes, `gap` apart: every string is evenly spaced, so the digits have clean edges. */
function lightStrings(tubes: Tube[], thickness: number, rows: number, gap: number): Dot[] {
    const dots: Dot[] = []
    const reach = thickness / 2 + gap * 0.35
    let string = 0
    tubes.forEach((tube, index) => {
        const before = tubes.filter((other, i) => i < index && other.digit === tube.digit)
        for (let row = 0; row < rows; row++) {
            const off = ((row + 0.5) / rows - 0.5) * thickness
            const length = tube.arc ? tube.length * (tube.r + off) : tube.length
            // each string rounds in its own way, so a slightly larger gap takes away single lights and not whole rows
            const count = Math.floor(length / gap + (++string * 0.618034) % 1)
            // an arc walks on by the same small turn each time instead of a sine and cosine per light
            const step = tube.length / count
            const start = step * (row % 2 ? 0.75 : 0.25)
            const turnX = Math.cos(step)
            const turnY = Math.sin(step)
            let dx = tube.arc ? (tube.r + off) * Math.cos(tube.from + start) : tube.ux * start + tube.uy * off
            let dy = tube.arc ? (tube.r + off) * Math.sin(tube.from + start) : tube.uy * start - tube.ux * off
            for (let i = 0; i < count; i++) {
                const x = tube.x + dx
                const y = tube.y + dy
                let free = true
                for (let k = 0; free && k < before.length; k++) free = !covers(before[k]!, x, y, reach, gap * 0.2)
                if (free) dots.push({ x, y })
                if (tube.arc) {
                    const turned = dx * turnX - dy * turnY
                    dy = dx * turnY + dy * turnX
                    dx = turned
                }
                else {
                    dx += tube.ux * step
                    dy += tube.uy * step
                }
            }
        }
    })
    return dots
}

export type Dot = { x: number, y: number }

/** One light per download in the shape of the number, shuffled (Fisher-Yates) and split into ten waves, and how big a light is. */
export function thousandDots(downloads: number = DOWNLOADS, random: () => number = seeded(1000)): { waves: Dot[][], size: number } {
    const { tubes, scale } = numberTubes(downloads)
    const thickness = THICK * scale
    const area = tubes.reduce((sum, tube) => sum + tube.length * (tube.arc ? tube.r : 1) * thickness, 0)
    const rows = Math.max(1, Math.round(thickness / Math.sqrt(area / downloads)))
    // the gap that gives this many lights: a good guess, corrected by what it gave until it is a handful too many at most
    // (a quick look with a tenth of the lights tells how much of the tubes lies under others)
    const all = area / thickness * rows
    const free = lightStrings(tubes, thickness, rows, all / downloads * 10).length * 10 / downloads
    let gap = all / downloads * Math.min(1, free) * 0.985
    let dots = lightStrings(tubes, thickness, rows, gap)
    for (let i = 0; i < 6 && (dots.length < downloads || dots.length > downloads * 1.01); i++) {
        gap *= dots.length / (downloads * 1.004)
        dots = lightStrings(tubes, thickness, rows, gap)
    }
    while (dots.length < downloads) dots = lightStrings(tubes, thickness, rows, gap *= 0.998)
    const spread = Math.min(gap, thickness / rows) * 0.16
    for (const dot of dots) {
        dot.x += (random() - 0.5) * spread
        dot.y += (random() - 0.5) * spread
    }
    for (let i = dots.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        const swap = dots[i]!
        dots[i] = dots[j]!
        dots[j] = swap
    }
    // the handful too many goes from anywhere in the number: the lights are shuffled
    return {
        waves: Array.from({ length: WAVES }, (_, k) => dots.slice(waveCount(k, downloads), waveCount(k + 1, downloads))),
        size: round2(Math.min(gap, thickness / rows) * 0.62),
    }
}

/** How many lights have arrived with `waves` waves. */
export function waveCount(waves: number, downloads: number = DOWNLOADS): number {
    return Math.round(waves * downloads / WAVES)
}

/** The middle of all tubes as one SVG path, for the glow behind the lights, and how thick the tubes are. */
export function numberPath(downloads: number = DOWNLOADS): { d: string, thickness: number } {
    const { tubes, scale } = numberTubes(downloads)
    const at = (tube: Tube, turn: number) => `${round1(tube.x + tube.r * Math.cos(turn))} ${round1(tube.y + tube.r * Math.sin(turn))}`
    const d = tubes.map(tube => {
        if (!tube.arc) return `M${round1(tube.x)} ${round1(tube.y)}L${round1(tube.x + tube.ux * tube.length)} ${round1(tube.y + tube.uy * tube.length)}`
        // in two halves: one arc command cannot draw a full circle
        const r = round1(tube.r)
        return `M${at(tube, tube.from)}A${r} ${r} 0 0 1 ${at(tube, tube.from + tube.length / 2)}A${r} ${r} 0 0 1 ${at(tube, tube.from + tube.length)}`
    }).join("")
    return { d, thickness: THICK * scale }
}

/** One SVG path per wave: every dot is `M{x} {y}h.01`, drawn with a round line cap. */
export function wavePath(dots: Dot[]): string {
    return dots.map(dot => `M${round1(dot.x)} ${round1(dot.y)}h.01`).join("")
}

export type NumberPicture = { waves: string[], size: number, glow: { d: string, thickness: number } }
let picture: NumberPicture | null = null

/** Everything that is drawn of the number, computed the first time it is needed and then kept. */
export function numberPicture(): NumberPicture {
    if (!picture) {
        const { waves, size } = thousandDots()
        picture = { waves: waves.map(wavePath), size, glow: numberPath() }
    }
    return picture
}

export type Scatter = { x: number, y: number, rotate: number, scale: number }

/**
 * Where each wave hangs in the sky before it gathers, relative to the number: blown up, turned and moved aside, so ten
 * times the same shape reads as one field of lights. On an upright window the waves stand on end to fill its height.
 */
export function lightScatter(width: number, height: number, random: () => number = seeded(24)): Scatter[] {
    const upright = height > width
    return Array.from({ length: WAVES }, (_, k) => ({
        x: (random() - 0.5) * width * 0.34,
        y: (random() - 0.5) * height * 0.3 + (upright ? height * 0.1 : 0),
        rotate: (upright ? -90 : -24) + (k - (WAVES - 1) / 2) * 9,
        scale: 2 + (k * 7 % WAVES) * 0.16,
    }))
}

/** A wave on its way: v from -0.1 (dark) over 0 (hanging in the sky) to 1 (part of the number). */
export function waveAt(from: Scatter, v: number) {
    "worklet"
    const u = 1 - v
    const opacity = v <= 0 ? Math.max(0, Math.min(1, (v + 0.1) / 0.06)) * 0.5 : 0.5 + 0.5 * Math.min(1, v)
    // the size changes by the same factor per step, as something coming closer or going away does
    return { x: from.x * u, y: from.y * u, rotate: from.rotate * u, scale: Math.pow(from.scale, u), opacity }
}

/** How bright the glow is after each wave; the peak is 1. */
export function glowSteps(): number[] {
    return Array.from({ length: WAVES }, (_, k) => round2(0.68 * Math.pow((k + 1) / WAVES, 1.4)))
}

export type StageLayout = { side: boolean, emblemWidth: number, emblemHeight: number, numberTop: number, numberHeight: number }

export function stageLayout(width: number, height: number, isTablet: boolean): StageLayout {
    const side = width > height * 1.15
    const emblemWidth = Math.floor(side
        ? Math.min(width * 0.45, (height - 64) * 1.3, isTablet ? 520 : 420)
        : Math.min(width - 48, height * 0.42, isTablet ? 520 : 360))
    const numberHeight = emblemWidth * VIEW.height / VIEW.width
    const numberTop = emblemWidth * 0.32
    return { side, emblemWidth, emblemHeight: numberTop + numberHeight, numberTop, numberHeight }
}

export type CrownStar = { x: number, y: number, size: number, color: string }

/** The rows of the crown from outside to inside: half the width and the height of the arc, size of a star, in emblem widths. */
const CROWN_ROWS = [{ a: 0.465, b: 0.215, size: 0.044 }, { a: 0.4, b: 0.152, size: 0.034 }, { a: 0.335, b: 0.094, size: 0.027 }] as const
const CROWN_ENDS = 21 * Math.PI / 180

/** Points at even distances on a row's arc, from the left end to the right end. */
function rowPoints(a: number, b: number, count: number): { points: Dot[], gap: number } {
    const steps = 48
    const at = (i: number) => {
        const angle = Math.PI - CROWN_ENDS - i / steps * (Math.PI - 2 * CROWN_ENDS)
        return { x: a * Math.cos(angle), y: -b * Math.sin(angle) }
    }
    const lengths = [0]
    for (let i = 1; i <= steps; i++) lengths.push(lengths[i - 1]! + Math.hypot(at(i).x - at(i - 1).x, at(i).y - at(i - 1).y))
    const total = lengths[steps]!
    const points = Array.from({ length: count }, (_, k) => {
        const want = count === 1 ? total / 2 : total * k / (count - 1)
        let i = 1
        while (i < steps && lengths[i]! < want) i++
        const part = (want - lengths[i - 1]!) / (lengths[i]! - lengths[i - 1]!)
        return at(i - 1 + part)
    })
    return { points, gap: count > 1 ? total / (count - 1) : total }
}

/**
 * One star per star on GitHub as a crown above the number: up to three arcs inside each other, every second star of the
 * outer one raised and larger, and the biggest on top as the last of the list. Many stars get smaller, never closer.
 */
export function crownStars(layout: StageLayout, count: number = STARS): CrownStar[] {
    const { emblemWidth: w } = layout
    const rest = count - 1
    const rows = CROWN_ROWS.slice(0, rest <= 9 ? 1 : rest <= 22 ? 2 : 3)
    const total = rows.reduce((sum, row) => sum + row.a, 0)
    let left = rest
    const stars = rows.flatMap((row, index) => {
        const n = index === rows.length - 1 ? left : Math.round(rest * row.a / total)
        left -= n
        const { points, gap } = rowPoints(row.a, row.b, n)
        const size = Math.min(row.size, gap * 0.8)
        return points.map((point, i): CrownStar => {
            const side = Math.abs(i - (n - 1) / 2)
            const raised = index === 0 && Math.floor(side) % 2 === 1
            return {
                x: w * (0.5 + point.x),
                y: w * (0.337 + point.y - (raised ? size * 0.3 : 0)),
                size: w * size * (index > 0 ? 1 : raised ? 1.2 : 0.8),
                color: STAR_GOLD[raised || index === 1 ? 0 : 1],
            }
        })
    })
    return [...stars, { x: w / 2, y: w * 0.05, size: w * 0.09, color: STAR_GOLD[0] }]
}

export type StarFlight = { x: number, y: number, stars: CrownStar[], fromX: number, fromY: number, delay: number, flight: number }

const FLIGHTS_PER_SIDE = 3

/**
 * How the crown fills: neighbouring stars fly as one small swarm, three swarms from each side, from the ends to the middle and
 * rising from below. So any number of stars takes the same time and the same few moving views. The top star falls in from
 * the sky as the last one.
 */
export function starFlights(stars: CrownStar[], layout: StageLayout, windowWidth: number, windowHeight: number): StarFlight[] {
    const cx = layout.emblemWidth / 2
    const top = stars[stars.length - 1]!
    const rest = stars.slice(0, -1).map(star => ({ star, turn: Math.atan2(star.x - cx, layout.emblemWidth * 0.337 - star.y) }))
        .sort((a, b) => a.turn - b.turn).map(({ star }) => star)
    const half = Math.ceil(rest.length / 2)
    const swarms = [rest.slice(0, half), rest.slice(half).reverse()].map(side => {
        const n = Math.min(FLIGHTS_PER_SIDE, side.length)
        return Array.from({ length: n }, (_, k) => side.slice(Math.round(k * side.length / n), Math.round((k + 1) * side.length / n)))
    })
    const order = Array.from({ length: FLIGHTS_PER_SIDE }, (_, k) => [swarms[0]![k], swarms[1]![k]]).flat().filter(swarm => swarm !== undefined)
    const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2
    const flights = order.map((swarm, k): StarFlight => {
        const x = middle(swarm.map(star => star.x))
        return {
            x, y: middle(swarm.map(star => star.y)), stars: swarm,
            fromX: (x - cx) * 0.9 + (k % 2 ? 1 : -1) * windowWidth * 0.08, fromY: windowHeight * 0.62,
            delay: STARS_TIME.starStart + Math.round(k * STARS_TIME.starSpan / Math.max(1, order.length - 1)), flight: STARS_TIME.starFlight,
        }
    })
    return [...flights, {
        x: top.x, y: top.y, stars: [top], fromX: windowWidth * 0.55, fromY: -windowHeight * 0.34, delay: STARS_TIME.topStart, flight: STARS_TIME.topFlight,
    }]
}

/** A star on its way in, relative to its place: a bend that ends straight, the point always where it flies. */
export function starAt(star: { fromX: number, fromY: number }, v: number) {
    "worklet"
    const u = 1 - v
    return {
        x: star.fromX * u * u,
        y: star.fromY * u,
        rotate: Math.atan2(-2 * star.fromX * u, star.fromY) * 180 / Math.PI,
        opacity: Math.min(1, v / 0.1),
        // a little big as it lands, then its own size
        scale: v < 0.75 ? 0.7 + 0.8 * v : v < 1 ? 1.3 - 1.2 * (v - 0.75) : 1,
    }
}

/** The trail behind it: bright while it is fast, gone when it lands. */
export function trailAt(v: number): number {
    "worklet"
    return v < 0.1 ? v / 0.1 : Math.pow(Math.max(0, 1 - v) / 0.9, 0.6)
}

/*
 * The scene at rest runs on one clock, 0 to 1 over STARS_TIME.idle, again and again. Everything below has whole turns per
 * round, so the round closes without a jump, and starts where the scene left it.
 */
/** The glow breathes. */
export function breathAt(clock: number): number {
    "worklet"
    return 0.9 + 0.1 * Math.cos(6 * Math.PI * clock)
}

/** The waves that shimmer and their turns per round; the other lights stand still. */
export const SHIMMER: Record<number, number> = { 1: 7, 4: 5, 6: 8, 9: 6 }
export function shimmerAt(clock: number, turns: number): number {
    "worklet"
    return 0.78 + 0.22 * Math.cos(2 * Math.PI * turns * clock)
}

/** The crown sparkles in three groups, one after the other: 0 dark to 1 bright, most of the time dark. */
export const GLINTS = 3
export function glintAt(clock: number, group: number): number {
    "worklet"
    const wave = Math.sin(2 * Math.PI * (5 * clock - group / 4.2))
    return clock > 0 && wave > 0 ? wave * wave : 0
}

/** The shooting star: twice per round it crosses the sky, 0 to 1, otherwise it waits at 0. */
export function shootAt(clock: number): number {
    "worklet"
    const since = (clock * STARS_TIME.idle + STARS_TIME.idle / 2 - 1100) % (STARS_TIME.idle / 2)
    const u = since / STARS_TIME.shoot
    return clock > 0 && u < 1 ? 1 - (1 - u) * (1 - u) : 0
}

export type CardSpark = { left: number, top: number, size: number, opacity: number }

/** The sparks in the gold field of the Stardust card, place in percent. */
export function cardSparks(random: () => number = seeded(7)): CardSpark[] {
    return Array.from({ length: 9 }, (_, i) => ({
        left: round2(6 + i * 10.4 + random() * 5),
        top: round2(14 + (i * 5 % 9) * 7.5 + random() * 8),
        size: 6 + Math.round(random() * 10),
        opacity: round2(0.45 + random() * 0.5),
    }))
}

export type StageEvent = { at: number, kind: "wave", count: number } | { at: number, kind: "peak" } | { at: number, kind: "crowned" }

/** What the JS side does and when: haptic ticks and the counter per wave, the sound at the peak, the last star landing. */
export function stageEvents(reduceMotion: boolean): StageEvent[] {
    if (reduceMotion) return [{ at: 0, kind: "peak" }, { at: 0, kind: "crowned" }]
    const events: StageEvent[] = Array.from({ length: WAVES }, (_, k) => ({
        at: STARS_TIME.gatherStart + k * STARS_TIME.gatherStep + STARS_TIME.waveLand,
        kind: "wave" as const,
        count: waveCount(k + 1),
    }))
    events.push({ at: STARS_TIME.peak, kind: "peak" })
    events.push({ at: STARS_TIME.topStart + STARS_TIME.topFlight, kind: "crowned" })
    return events
}

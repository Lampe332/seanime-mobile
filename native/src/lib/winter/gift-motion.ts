// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
/*
 * How the parcel moves: when paper tears, when the bow opens, where things land. Pure functions in dp, most of them run on the UI thread.
 * `side` is 1 when the hand pulls to the right (the left edge comes loose) and -1 when it pulls to the left.
 */
import { GIFT } from "./gift-shapes"

export type Side = 1 | -1
type Point = { x: number, y: number }
type Place = Point & { turn: number }

/** giftHeight for the UI thread, where only worklets may be called */
function tall(width: number) {
    "worklet"
    return width * GIFT.height / GIFT.width
}

/** The paper holds for the first dp, then tears and catches up with the finger until the loose edge lies under it */
const HOLD = 12, GIVE = .4, CATCH = 2, GRAB = 36
/** Off from this part of the width when let go; at `OFF` it comes off in the hand */
const TEAR = .45
export const OFF = .8
/** dp per second and dp: a quick swipe */
const FLICK = 650, FLICK_WAY = 20
const BOW_WAY = 60, BOW_FLICK = 800, BOW_FLICK_WAY = 14

/** From the last strip coming off to the cover lighting up, and how long that takes, in ms */
export const LAST_PAUSE = 380
export const REVEAL = 500

/** How far behind the loose edge the finger holds the paper */
export function grabAt(x: number, width: number, side: Side) {
    "worklet"
    return Math.max(0, Math.min(GRAB, side === 1 ? x : width - x))
}

/** How far the loose edge is pulled when the finger has gone `finger` dp */
export function pulledFor(finger: number, grab: number) {
    "worklet"
    if (finger <= HOLD) return Math.max(0, finger) * GIVE
    return Math.min(HOLD * GIVE + (finger - HOLD) * CATCH, finger + grab)
}

/** The way back: where the finger would be for a flap that is pulled this far */
export function fingerFor(pulled: number, grab: number) {
    "worklet"
    if (pulled <= HOLD * GIVE) return Math.max(0, pulled) / GIVE
    return Math.max(HOLD + (pulled - HOLD * GIVE) / CATCH, pulled - grab)
}

/** Let go at `pulled` with `speed` dp/s in the direction of the pull: does the strip come off? */
export function tearsOff(pulled: number, speed: number, width: number) {
    "worklet"
    if (speed < -FLICK) return false
    return pulled >= width * TEAR || (speed > FLICK && pulled >= FLICK_WAY)
}

/** How far the window on the paper has moved when it is folded at `fold`. The parcel's side goes with the strip: at the end nothing is left. */
export function cut(fold: number, width: number, side: Side) {
    "worklet"
    const edge = GIFT.side * width / GIFT.width
    return side === 1 ? fold + edge * Math.max(0, fold / width * 10 - 9) : -fold - Math.min(edge, fold)
}

/** How long the tear takes to run through to the other edge, in ms */
export function runOut(pulled: number, speed: number, width: number) {
    "worklet"
    const way = Math.max(0, width * 2 - pulled)
    return Math.max(150, Math.min(320, way * 1000 / Math.max(speed, 1) * 2))
}

/** A point of the upright box in the parcel, which leans around the middle of its foot */
export function parcelPoint(x: number, y: number, width: number): Point {
    "worklet"
    const a = -GIFT.tilt * Math.PI / 180, dx = x - width / 2, dy = y - tall(width)
    return { x: width / 2 + dx * Math.cos(a) - dy * Math.sin(a), y: tall(width) + dx * Math.sin(a) + dy * Math.cos(a) }
}

/** The strip at this height, or the nearest one that is left; -1 when none is */
export function stripAt(y: number, width: number, gone: number[]) {
    "worklet"
    const high = tall(width) / GIFT.strips
    let best = -1, way = Infinity
    for (let i = 0; i < GIFT.strips; i++) {
        const d = Math.max(0, i * high - y, y - (i + 1) * high)
        if (!gone[i] && d < way) { best = i; way = d }
    }
    return best
}

/** The bow follows the finger and holds back more the further it goes */
export function bowPull(dx: number, dy: number): Point {
    "worklet"
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d === 0) return { x: 0, y: 0 }
    const f = 74 * (1 - Math.exp(-d / 80)) / d
    return { x: dx * f, y: dy * f }
}

/** The way back: where the finger would be for a bow that is this far off */
export function bowFinger(x: number, y: number): Point {
    "worklet"
    const d = Math.min(73, Math.sqrt(x * x + y * y))
    if (d === 0) return { x: 0, y: 0 }
    const f = -80 * Math.log(1 - d / 74) / d
    return { x: x * f, y: y * f }
}

export function bowOpens(dx: number, dy: number, vx: number, vy: number) {
    "worklet"
    const d = Math.sqrt(dx * dx + dy * dy)
    if (d >= BOW_WAY) return true
    return d >= BOW_FLICK_WAY && (vx * dx + vy * dy) / d >= BOW_FLICK
}

/** Degrees the parcel leans when it is dragged at the paper with the bow still on */
export function lean(dx: number) {
    "worklet"
    return 3 * (1 - Math.exp(-Math.abs(dx) / 70)) * (dx < 0 ? -1 : 1)
}

/** Degrees of the first swing for the n-th shake */
export function wobble(count: number) {
    "worklet"
    return (count % 2 ? -1 : 1) * (count % 3 === 1 ? 5.2 : 6)
}

/** A throw from one point to another, `rise` dp up first, with one small bounce in the snow. t runs evenly from 0 to 1. */
export function hop(t: number, from: Point, to: Point, rise: number): Point & { done: number } {
    "worklet"
    const land = .84, s = Math.min(1, t / land)
    // up and down take as long as gravity needs for both heights
    const up = Math.sqrt(rise), down = Math.sqrt(Math.max(0, to.y - from.y + rise)), top = up / (up + down)
    const h = (s - top) / (s < top ? top : 1 - top)
    const y = t >= land ? to.y - 6 * (1 - Math.pow((t - land) / (1 - land) * 2 - 1, 2)) : from.y - rise + h * h * (s < top ? rise : to.y - from.y + rise)
    return { x: from.x + (to.x - from.x) * (s * .92 + .08 * t), y, done: s }
}

/**
 * A torn strip sails down beside the parcel, turning. `turn` and `x` are for a pull to the right.
 * The lower it hung, the shorter it falls: under the parcel the title comes in while the last one is still in the air.
 */
export function flapFall(t: number, width: number, index: number) {
    "worklet"
    const k = width / GIFT.width
    if (t <= 0) return { x: 0, y: 0, turn: 0, scale: 1, opacity: 1 }
    return { x: -30 * k * t, y: (30 * t + 190 * t * t) * k * (1 - .25 * index), turn: 26 * t, scale: 1 - .35 * t * t, opacity: t < .65 ? 1 : Math.max(0, (1 - t) / .35) }
}

const at = (width: number, x: number, below: number, turn: number): Place => ({ x: x * width / GIFT.width, y: tall(width) + below * width / GIFT.width, turn })

/** Lower middle of a slip: right, left, then between the two */
export function slipPlace(index: number, width: number) {
    return index === 0 ? at(width, 259, 45, 5) : index === 1 ? at(width, -9, 41, -6) : at(width, 124, 62, 2)
}

/** Where a scrap starts: in the middle of the strip that has just sailed off */
export function scrapStart(strip: number, side: Side, width: number): Point {
    "worklet"
    const f = flapFall(.7, width, strip)
    return { x: width / 2 + side * width * .68, y: (strip + .5) * tall(width) / GIFT.strips + f.y }
}

/** Middle of a scrap: both lie beside the parcel, the second further back */
export function scrapPlace(index: number, side: Side, width: number) {
    return index === 0 ? at(width, side === 1 ? 278 : -28, 17, -7 * side) : at(width, side === 1 ? 292 : -42, -3, 12 * side)
}

/** Middle of the opened ribbon */
export function loosePlace(width: number) {
    return at(width, 6, 34, -7)
}

/**
 * The strips after `index` went too, and how many are gone. Here and not in the component: the React Compiler moves a small
 * callback without captures (a reduce's) out of a component's worklet, and calling it on the UI thread ends the app.
 */
export function afterTear(gone: number[], index: number): { gone: number[], count: number } {
    "worklet"
    const after = gone.slice()
    after[index] = 1
    let count = 0
    for (const one of after) count += one
    return { gone: after, count }
}

/** What the button does, and when, in ms from now */
export function unwrapPlan(bowOpen: boolean, gone: number[]): { bow: number | null, strips: { index: number, at: number, side: Side }[] } {
    const left = Array.from({ length: GIFT.strips }, (_, i) => i).filter(i => !gone[i]), first = bowOpen ? 0 : 390
    return { bow: bowOpen ? null : 0, strips: left.map((index, n) => ({ index, at: first + n * 190, side: index % 2 ? -1 : 1 })) }
}


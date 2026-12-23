// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { HOME_PICTURE } from "./gift-shapes"
import { type BlanketEnds, type SnowBlanket, snowBlanket, snowTop } from "./snow-shapes"

type Place = { left: number, right: number, ends: BlanketEnds, depth: number, seed: number }

/** Room between the hill and a round end of the snow */
const END_ROOM = 10

export type HomeGiftSpot = {
    /** the middle of the picture, from the left of Home's page */
    x: number
    /** how high the snow lies there */
    snow: number
    blanket: SnowBlanket
}

/** Where the gift stands on the blanket: at its right end, at its left one in Arabic; null without room for it */
export function homeGiftSpot({ left, right, ends, depth, seed }: Place, pageWidth: number, atLeft: boolean): HomeGiftSpot | null {
    const width = Math.round(pageWidth - left - right), room = ends === "round" ? END_ROOM : 0, half = HOME_PICTURE.width / 2
    if (width < HOME_PICTURE.width + 2 * room) return null
    const blanket = snowBlanket(width, depth, seed, ends)
    const x = atLeft ? room + half : width - room - half
    return { x: left + x, snow: snowTop(blanket, x), blanket }
}

/** Not without the snow it stands on (mini player, tour, small bar), and not on a phone held sideways */
export function homeGiftShows({ lies, isTablet, window }: { lies: boolean, isTablet: boolean, window: { width: number, height: number } }): boolean {
    return lies && (isTablet || window.height >= window.width)
}

/** How far it has gone down into the snow (0 to 1) with Home scrolled to `y` */
export function glide(y: number): number {
    "worklet"
    const p = Math.min(1, Math.max(0, (y - 8) / 132))
    return p * p * (3 - 2 * p)
}

/** From the start of the first snow: 2 s to the greeting (GREETING_AT_MS, home-winter.tsx), 4 s of it, its way out */
const GREETING_GONE_MS = 6500
/** Home stands still for a moment before something falls on it */
const CALM_MS = 1200

/** How long until it falls; null while the season's first snow has yet to come */
export function fallWait({ first, greetingFrom, now }: { first: boolean, greetingFrom: number | null, now: number }): number | null {
    if (first) return null
    return Math.max(CALM_MS, greetingFrom === null ? 0 : greetingFrom + GREETING_GONE_MS - now)
}

export const FALL_MS = 600
/** The snow it throws up hangs in the air a little longer than the fall */
export const FALL_DUST_MS = 900
export const FALL_TOTAL_MS = FALL_MS + FALL_DUST_MS
const DROP = 320
/** It goes this much deeper into the snow than it stands, then comes back up to its place */
const SINK = 14
/** The snow closes around its foot as it goes in */
const HILL_FROM_MS = 540

/** The fall at `t` ms: `y` over its place, `squash` its height, `hill` the height of the snow around its foot, `dust` 0 to 1 */
export function fallPose(t: number) {
    "worklet"
    const u = Math.min(1, t / FALL_MS), after = Math.max(0, t - FALL_MS), up = Math.max(0, t - HILL_FROM_MS)
    return {
        y: t < FALL_MS ? -DROP * (1 - u * u) + SINK * u * u : SINK * Math.exp(-after / 95) * Math.cos(after / 150),
        opacity: Math.min(1, t / 110),
        squash: 1 - 0.13 * Math.exp(-after / 110) * Math.sin(after / 62),
        hill: up === 0 ? 0 : 1 - Math.exp(-up / 48) * Math.cos(up / 74),
        dust: after / FALL_DUST_MS,
    }
}

/** Whether a sideways swipe of `x` dp, let go at `velocity` dp/s, sends it away; a flick back never does */
export function isSentAway(x: number, velocity: number): boolean {
    "worklet"
    const along = velocity * Math.sign(x), far = Math.abs(x)
    return along > -300 && (far >= 76 || (far >= 20 && along >= 650))
}

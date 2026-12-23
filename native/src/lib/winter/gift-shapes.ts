// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")

/** The parcel in dp at its usual size. `side` is the visible right side next to the front, `knot` the height of the bow. */
export const GIFT = { width: 250, height: 375, side: 7, knot: 150, strips: 4, tilt: -2 } as const

/** The small parcel on the home page inside its picture */
export const HOME_GIFT = { width: 58, height: 87, tilt: 7 } as const

/**
 * Every picture in dp at a 250 dp wide parcel, and the point in it that is placed.
 * x, y: see the table at the top of gift-art.tsx for what the point means.
 */
export const GIFT_PICTURES = {
    paper: { width: 257, height: 375, x: 0, y: 0 },
    tear: { width: 257, height: 18, x: 0, y: 12 },
    flap: { width: 270, height: 119.75, x: 257, y: 9 },
    fold: { width: 44, height: 119.75, x: 4, y: 9 },
    bandAcross: { width: 257, height: 32, x: 0, y: 16 },
    bandDown: { width: 32, height: 375, x: 16, y: 0 },
    bow: { width: 236, height: 188, x: 114, y: 70 },
    loose: { width: 220, height: 116, x: 110, y: 62 },
    tag: { width: 184, height: 186, x: 12, y: 3 },
    slip: { width: 116, height: 52, x: 58, y: 24 },
    scrapFront: { width: 150, height: 94, x: 75, y: 51 },
    scrapBack: { width: 124, height: 86, x: 62, y: 47 },
    cap: { width: 290, height: 66, x: 18, y: 35 },
    ground: { width: 900, height: 380, x: 450, y: 118 },
    lip: { width: 330, height: 85, x: 165, y: 45 },
} as const

export type GiftPicture = keyof typeof GIFT_PICTURES

/** Where the text of the tag sits in its picture: centre, room and tilt of the card */
export const TAG_TEXT = { x: 105, y: 137, width: 104, height: 48, tilt: 7 } as const

/** Home page pictures: the point is the middle of the lower edge, which stands on the bar */
export const HOME_PICTURE = { width: 112, height: 132, x: 56, y: 132, giftX: 55, giftY: 72 } as const

const MIN_WIDTH = 180
const TABLET_WIDTH = 320

/** Width of the parcel for a screen: 250 dp on phones, 320 on tablets, smaller where height is short */
export function giftWidth(screenWidth: number, screenHeight: number) {
    const wish = Math.min(screenWidth, screenHeight) >= 600 ? TABLET_WIDTH : GIFT.width
    const room = Math.min(screenWidth * .66, screenHeight * .46 / 1.5)
    return Math.round(Math.max(MIN_WIDTH, Math.min(wish, room)))
}

/** Height of the front for a width */
export const giftHeight = (width: number) => width * GIFT.height / GIFT.width

/** The frame of a picture whose point lies on x, y (dp) next to a parcel of `width` */
export function placePicture(name: GiftPicture, width: number, x = 0, y = 0) {
    const p = GIFT_PICTURES[name], k = width / GIFT.width
    return { left: x - p.x * k, top: y - p.y * k, width: p.width * k, height: p.height * k }
}

/** Upper edge and height of a strip, on whole device pixels, so that neighbours meet without a gap */
export function stripBounds(index: number, width: number, pixelRatio = 1) {
    const edge = (i: number) => Math.round(giftHeight(width) * i / GIFT.strips * pixelRatio) / pixelRatio
    const top = edge(index)
    return { top, height: edge(index + 1) - top }
}

/**
 * Paper that is pulled off lies back on itself: with the finger `pulled` dp from the edge the fold is at half of it.
 * `sheet` is the left edge of the flap picture and `roll` that of the fold picture, both in the strip, in dp.
 */
export function peel(pulled: number, width: number) {
    "worklet"
    const k = width / 250
    const end = Math.max(0, Math.min(pulled, width * 2)), fold = end / 2
    return { fold, end, sheet: end - 257 * k, roll: fold - 4 * k }
}

/**
 * Brightness between the 400 and 500 step of an accent: silk that is neither pale nor heavy.
 * Gold and ice stay lighter, for they turn brown and grey when deep. Dull steps get some of their colour back.
 */
export function silk(light: readonly number[], deep: readonly number[]) {
    const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(v, high))
    const share = .62 + clamp((light[0] * .3 + light[1] * .55 + light[2] * .15 - 166) / 15, 0, 1) * .16
    const mix = light.map((v, i) => v * share + deep[i] * (1 - share)), mean = (mix[0] + mix[1] + mix[2]) / 3
    const gain = clamp(1 + (120 - Math.max(...mix) + Math.min(...mix)) / 100, 1, 1.5)
    return `rgb(${mix.map(v => Math.round(clamp(mean + (v - mean) * gain, 0, 255))).join(",")})`
}

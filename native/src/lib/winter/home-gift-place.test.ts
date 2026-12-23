// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { describe, expect, it } from "vitest"
import { HOME_PICTURE } from "./gift-shapes"
import { FALL_MS, FALL_TOTAL_MS, fallPose, fallWait, glide, homeGiftShows, homeGiftSpot, isSentAway } from "./home-gift-place"
import { blanketPlace, snowBlanket, snowTop } from "./snow-shapes"

const HALF = HOME_PICTURE.width / 2
const classic = { ...blanketPlace({ windowWidth: 412, inset: 0, barHeight: 76, rail: false, pill: null }), depth: 9.5, seed: 2026 }
const pill = { ...blanketPlace({ windowWidth: 412, inset: 0, barHeight: 76, rail: false, pill: { left: 12, width: 388, height: 62, gap: 8 } }), depth: 9.5, seed: 2026 }

describe("where the gift stands on Home", () => {
    it("stands at the right end of the snow, on the left in Arabic", () => {
        expect(homeGiftSpot(classic, 412, false)?.x).toBe(412 - HALF)
        expect(homeGiftSpot(classic, 412, true)?.x).toBe(HALF)
    })
    it("keeps off the round ends of the floating bar, where the snow runs out", () => {
        const right = homeGiftSpot(pill, 412, false)!.x, left = homeGiftSpot(pill, 412, true)!.x
        expect(right + HALF).toBeLessThan(412 - pill.right)
        expect(left - HALF).toBeGreaterThan(pill.left)
        expect(left + right).toBe(412)
    })
    it("stands at the page's end beside a tablet's rail", () => {
        const rail = { ...blanketPlace({ windowWidth: 1280, inset: 0, barHeight: 76, rail: true, pill: null }), depth: 12, seed: 2026 }
        expect(rail.bottom).toBe(0)
        expect(homeGiftSpot(rail, 1196, false)?.x).toBe(1196 - HALF)
    })
    it("knows the height of the snow under it, measured from the blanket's own end", () => {
        for (const place of [classic, pill]) {
            const spot = homeGiftSpot(place, 412, false)!, width = 412 - place.left - place.right
            expect(spot.snow).toBeCloseTo(snowTop(snowBlanket(width, place.depth, place.seed, place.ends), spot.x - place.left))
            expect(spot.snow).toBeGreaterThan(3)
        }
    })
    it("has no place before the page is measured or on a blanket too narrow", () => {
        expect(homeGiftSpot(classic, 0, false)).toBeNull()
        expect(homeGiftSpot(pill, 190, false)).toBeNull()
    })
})

describe("when it shows", () => {
    const phone = { lies: true, isTablet: false, window: { width: 412, height: 915 } }
    it("shows on a phone held upright and on a tablet either way", () => {
        expect(homeGiftShows(phone)).toBe(true)
        expect(homeGiftShows({ ...phone, isTablet: true, window: { width: 1280, height: 800 } })).toBe(true)
    })
    it("is gone on a phone held sideways and while the snow is out of sight", () => {
        expect(homeGiftShows({ ...phone, window: { width: 915, height: 412 } })).toBe(false)
        expect(homeGiftShows({ ...phone, lies: false })).toBe(false)
    })
    it("glides away as Home scrolls down and is back at the top", () => {
        expect(glide(-40)).toBe(0)
        expect(glide(0)).toBe(0)
        expect(glide(60)).toBeGreaterThan(0)
        expect(glide(60)).toBeLessThan(1)
        expect(glide(4000)).toBe(1)
    })
})

describe("when it falls", () => {
    it("falls after a short moment on a day without a greeting", () => {
        const wait = fallWait({ first: false, greetingFrom: null, now: 1000 })
        expect(wait).toBeGreaterThan(0)
        expect(wait).toBeLessThan(1500)
    })
    it("does not fall while the first snow has yet to come", () => {
        expect(fallWait({ first: true, greetingFrom: null, now: 1000 })).toBeNull()
    })
    it("waits until the greeting is gone: 2 s to it, 4 s of it", () => {
        const wait = fallWait({ first: false, greetingFrom: 1000, now: 1000 })!
        expect(wait).toBeGreaterThan(6000)
        expect(wait).toBeLessThan(8000)
        expect(fallWait({ first: false, greetingFrom: 1000, now: 4000 })).toBe(wait - 3000)
    })
    it("does not wait again for a greeting long gone", () => {
        expect(fallWait({ first: false, greetingFrom: 1000, now: 60_000 })).toBe(fallWait({ first: false, greetingFrom: null, now: 0 }))
    })
    it("comes from above, faster and faster, and touches down at 600 ms", () => {
        expect(FALL_MS).toBe(600)
        expect(fallPose(0)).toMatchObject({ opacity: 0, squash: 1, hill: 0 })
        const ys = [0, 150, 300, 450, 600].map(t => fallPose(t).y)
        expect(ys[0]).toBeLessThan(-200)
        for (let i = 2; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(ys[i - 1] - ys[i - 2])
    })
    it("goes in deeper than it stands, with the snow already around its foot, and comes to rest within the dust", () => {
        const { y, hill } = fallPose(FALL_MS)
        expect(y).toBeGreaterThan(8)
        expect(y).toBeLessThan(20)
        // its cut edge is never seen: the snow is higher than what is missing of the parcel
        for (let t = FALL_MS - 4; t <= FALL_TOTAL_MS; t += 4) expect(fallPose(t).y + 27 * fallPose(t).hill).toBeGreaterThan(26)
        expect(hill).toBeGreaterThan(0.7)
        expect(Math.abs(fallPose(FALL_MS + 500).y)).toBeLessThan(0.3)
    })
    it("never jumps and ends exactly as it stands", () => {
        for (let t = 4; t <= FALL_TOTAL_MS; t += 4) {
            const [a, b] = [fallPose(t - 4), fallPose(t)]
            expect(Math.abs(b.y - a.y)).toBeLessThan(6)
            expect(Math.abs(b.squash - a.squash)).toBeLessThan(0.02)
            expect(Math.abs(b.hill - a.hill)).toBeLessThan(0.13)
        }
        const end = fallPose(FALL_TOTAL_MS)
        expect(end.opacity).toBe(1)
        expect(end.y).toBeCloseTo(0, 1)
        expect(end.squash).toBeCloseTo(1, 2)
        expect(end.hill).toBeCloseTo(1, 2)
    })
})

describe("a swipe to the side", () => {
    it("sends it away over a good distance or with a flick, to either side", () => {
        for (const side of [1, -1]) {
            expect(isSentAway(90 * side, 0)).toBe(true)
            expect(isSentAway(30 * side, 900 * side)).toBe(true)
        }
    })
    it("lets it spring back after a short pull, a twitch, or a flick back", () => {
        expect(isSentAway(40, 100)).toBe(false)
        expect(isSentAway(6, 2000)).toBe(false)
        expect(isSentAway(90, -900)).toBe(false)
        expect(isSentAway(30, -900)).toBe(false)
    })
})

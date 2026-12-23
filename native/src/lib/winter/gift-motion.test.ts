// geschrieben nach: eigener Entwurf (Winter-Special "Das Geschenk")
import { describe, expect, it } from "vitest"
import { afterTear, bowFinger, bowOpens, bowPull, cut, fingerFor, flapFall, grabAt, hop, LAST_PAUSE, lean, loosePlace, parcelPoint, pulledFor, REVEAL, runOut, scrapPlace, scrapStart, slipPlace, stripAt, tearsOff, unwrapPlan, wobble } from "./gift-motion"
import { giftHeight } from "./gift-shapes"

const WIDTHS = [180, 250, 320]

describe("the flap under the finger", () => {
    it("gives little at first, then tears loose and stays under the finger", () => {
        expect(pulledFor(0, 30)).toBe(0)
        expect(pulledFor(10, 30)).toBeLessThan(5)
        // far out it moves exactly as much as the finger does
        expect(pulledFor(121, 30) - pulledFor(120, 30)).toBeCloseTo(1)
        expect(pulledFor(120, 30)).toBe(150)
    })
    it("never jumps and never runs back while the finger goes on", () => {
        for (let d = 0; d < 300; d++) {
            const step = pulledFor(d + 1, 36) - pulledFor(d, 36)
            expect(step).toBeGreaterThan(0)
            expect(step).toBeLessThanOrEqual(2.01)
        }
    })
    it("can be picked up again anywhere without a jump", () => {
        for (const grab of [0, 12, 36]) for (const p of [0, 3, 20, 60, 200]) expect(pulledFor(fingerFor(p, grab), grab)).toBeCloseTo(p)
    })
    it("holds the paper at most 36 dp behind its loose edge, from both sides", () => {
        expect(grabAt(10, 250, 1)).toBe(10)
        expect(grabAt(240, 250, -1)).toBe(10)
        expect(grabAt(125, 250, 1)).toBe(36)
        expect(grabAt(-8, 250, 1)).toBe(0)
    })
})

describe("when a strip comes off", () => {
    it.each(WIDTHS)("from 45 % of the width at %i dp", width => {
        expect(tearsOff(width * .44, 0, width)).toBe(false)
        expect(tearsOff(width * .46, 0, width)).toBe(true)
    })
    it("on a quick swipe, but not on a twitch and not on a swipe back", () => {
        expect(tearsOff(40, 900, 250)).toBe(true)
        expect(tearsOff(8, 900, 250)).toBe(false)
        expect(tearsOff(40, -900, 250)).toBe(false)
        expect(tearsOff(150, -900, 250)).toBe(false)
    })
    it("leaves nothing of the strip behind, not even the parcel's side", () => {
        expect(cut(0, 250, 1)).toBe(0)
        expect(cut(0, 250, -1)).toBeCloseTo(0)
        expect(cut(60, 250, 1)).toBe(60)
        expect(cut(60, 250, -1)).toBe(-67)
        expect(cut(250, 250, 1)).toBeCloseTo(257)
        expect(cut(250, 250, -1)).toBeCloseTo(-257)
    })
    it("runs out faster the faster the hand was, within limits", () => {
        expect(runOut(120, 3000, 250)).toBeLessThan(runOut(120, 400, 250))
        expect(runOut(120, 9000, 250)).toBeGreaterThanOrEqual(150)
        expect(runOut(0, 0, 250)).toBeLessThanOrEqual(320)
    })
})

describe("which strip", () => {
    it("is the one under the finger, a lower one first is fine", () => {
        expect(stripAt(10, 250, [0, 0, 0, 0])).toBe(0)
        expect(stripAt(370, 250, [0, 0, 0, 0])).toBe(3)
    })
    it("is the nearest left when that one is gone, and none when all are", () => {
        expect(stripAt(10, 250, [1, 0, 0, 0])).toBe(1)
        expect(stripAt(200, 250, [0, 1, 1, 0])).toBe(3)
        expect(stripAt(-20, 250, [0, 0, 0, 0])).toBe(0)
        expect(stripAt(100, 250, [1, 1, 1, 1])).toBe(-1)
    })
    it("knows that the parcel leans", () => {
        const p = parcelPoint(125, 375, 250)
        expect(p.x).toBeCloseTo(125)
        expect(p.y).toBeCloseTo(375)
        expect(parcelPoint(125, 0, 250).x).toBeGreaterThan(130)
    })
})

describe("the bow", () => {
    it("follows with a little resistance, in the direction of the finger", () => {
        const p = bowPull(30, 40)
        expect(p.y / p.x).toBeCloseTo(4 / 3)
        const way = Math.hypot(p.x, p.y)
        expect(way).toBeGreaterThan(25)
        expect(way).toBeLessThan(50)
        expect(bowPull(0, 0)).toEqual({ x: 0, y: 0 })
    })
    it("can be caught again on its way back without a jump", () => {
        const f = bowFinger(-20, 30), p = bowPull(f.x, f.y)
        expect(p.x).toBeCloseTo(-20)
        expect(p.y).toBeCloseTo(30)
        expect(bowFinger(0, 0)).toEqual({ x: 0, y: 0 })
    })
    it("opens from 60 dp or on a quick pull, any direction", () => {
        expect(bowOpens(0, 59, 0, 0)).toBe(false)
        expect(bowOpens(-60, 0, 0, 0)).toBe(true)
        expect(bowOpens(20, 10, 900, 300)).toBe(true)
        expect(bowOpens(4, 0, 2000, 0)).toBe(false)
        expect(bowOpens(20, 0, -1500, 0)).toBe(false)
    })
})

describe("shaking", () => {
    it("leans to alternating sides, never far enough to fall over", () => {
        expect(Math.sign(wobble(0))).toBe(-Math.sign(wobble(1)))
        for (let i = 0; i < 9; i++) expect(Math.abs(wobble(i))).toBeLessThanOrEqual(7)
        expect(Math.abs(lean(4000))).toBeLessThanOrEqual(3)
        expect(lean(-30)).toBeLessThan(0)
    })
})

describe("what flies", () => {
    const from = { x: 125, y: 20 }, to = { x: 260, y: 420 }
    it("starts and ends exactly in place and goes up before it falls", () => {
        expect(hop(0, from, to, 50)).toMatchObject(from)
        expect(hop(1, from, to, 50).x).toBeCloseTo(260)
        expect(hop(1, from, to, 50).y).toBeCloseTo(420)
        const ys = Array.from({ length: 101 }, (_, i) => hop(i / 100, from, to, 50).y)
        expect(Math.min(...ys)).toBeCloseTo(-30, 0)
        expect(Math.max(...ys)).toBeLessThanOrEqual(420.01)
    })
    it("moves without a jump", () => {
        for (let i = 0; i < 200; i++) expect(Math.abs(hop((i + 1) / 200, from, to, 50).y - hop(i / 200, from, to, 50).y)).toBeLessThan(12)
    })
    it("the torn strip begins where it lay and is gone at the end", () => {
        expect(flapFall(0, 250, 0)).toEqual({ x: 0, y: 0, turn: 0, scale: 1, opacity: 1 })
        expect(flapFall(1, 250, 0).opacity).toBe(0)
        expect(flapFall(1, 250, 0).y).toBeGreaterThan(100)
    })
    it.each(WIDTHS)("the lowest strip is all but gone before it reaches the title at %i dp", width => {
        const height = giftHeight(width), title = height + 81
        for (let t = 0; t <= 1; t += .05) {
            const f = flapFall(t, width, 3)
            if (height + f.y > title) expect(f.opacity).toBeLessThan(.35)
        }
    })
    it("a scrap comes out of the strip that has just sailed off", () => {
        for (const strip of [0, 1, 2, 3]) {
            const p = scrapStart(strip, 1, 250)
            expect(p.x).toBeGreaterThan(250)
            expect(p.y).toBeGreaterThan((strip + .5) * giftHeight(250) / 4)
        }
        expect(scrapStart(1, -1, 250).x).toBeLessThan(0)
    })
})

describe("where things lie", () => {
    // 412 dp screen with a 250 parcel; the page puts its title 81 dp below the parcel's foot once the cover is out
    it.each(WIDTHS)("below the parcel and above the title at %i dp", width => {
        const k = width / 250, foot = giftHeight(width)
        for (const i of [0, 1, 2]) {
            const s = slipPlace(i, width)
            expect(s.y - 34 * k).toBeGreaterThanOrEqual(foot - .5)
            expect(s.y).toBeLessThanOrEqual(foot + 74 * k)
            expect(Math.abs(s.x - width / 2)).toBeLessThanOrEqual(142 * k)
        }
        for (const p of [loosePlace(width), scrapPlace(0, 1, width), scrapPlace(1, -1, width)]) expect(p.y).toBeLessThanOrEqual(foot + 50 * k)
    })
    it("no slip lies on another", () => {
        const [a, b, c] = [0, 1, 2].map(i => slipPlace(i, 250)).sort((p, q) => p.x - q.x)
        expect(b.x - a.x).toBeGreaterThanOrEqual(130)
        expect(c.x - b.x).toBeGreaterThanOrEqual(130)
    })
    it("a scrap falls to the side it was pulled to", () => {
        expect(scrapPlace(0, 1, 250).x).toBeGreaterThan(125)
        expect(scrapPlace(0, -1, 250).x).toBeLessThan(125)
    })
})

describe("unwrapping by itself", () => {
    it("takes about 1.8 s from the closed parcel", () => {
        const plan = unwrapPlan(false, [0, 0, 0, 0])
        expect(plan.bow).toBe(0)
        expect(plan.strips.map(s => s.index)).toEqual([0, 1, 2, 3])
        const end = plan.strips[3].at + LAST_PAUSE + REVEAL
        expect(end).toBeGreaterThan(1600)
        expect(end).toBeLessThan(2000)
    })
    it("does only what is left, from above, and starts at once", () => {
        const plan = unwrapPlan(true, [1, 0, 1, 0])
        expect(plan.bow).toBeNull()
        expect(plan.strips.map(s => s.index)).toEqual([1, 3])
        expect(plan.strips[0].at).toBe(0)
        expect(unwrapPlan(true, [1, 1, 1, 1]).strips).toEqual([])
    })
    it("pulls to alternating sides", () => {
        const [a, b] = unwrapPlan(false, [0, 0, 0, 0]).strips
        expect(a.side).toBe(-b.side)
    })
})

describe("afterTear", () => {
    it("counts the strips that are gone and leaves the old list alone", () => {
        const before = [0, 1, 0, 0]
        expect(afterTear(before, 2)).toEqual({ gone: [0, 1, 1, 0], count: 2 })
        expect(before).toEqual([0, 1, 0, 0])
        expect(afterTear([1, 1, 1, 0], 3).count).toBe(4)
    })
})

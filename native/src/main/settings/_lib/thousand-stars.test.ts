import { describe, expect, it } from "vitest"
import {
    crownStars,
    DOTS_PER_WAVE,
    seeded,
    STAR_COUNT,
    STAR_GOLD,
    STARS_TIME,
    stageEvents,
    stageLayout,
    thousandDots,
    VIEW,
    WAVES,
    wavePath,
} from "./thousand-stars"

const CELLS: { x: number, y: number }[] = (() => {
    const one = [".#", "##", ".#", ".#", ".#", ".#", ".#"]
    const zero = [".##.", "#..#", "#..#", "#..#", "#..#", "#..#", ".##."]
    const cells: { x: number, y: number }[] = []
    for (const [rows, x0] of [[one, 0], [zero, 28], [zero, 76], [zero, 124]] as const) {
        rows.forEach((row, r) => {
            for (let c = 0; c < row.length; c++) if (row[c] === "#") cells.push({ x: x0 + c * 10, y: r * 10 })
        })
    }
    return cells
})()

describe("seeded", () => {
    it("gives the same sequence for the same seed, always 0 <= r < 1", () => {
        const a = seeded(5)
        const b = seeded(5)
        for (let i = 0; i < 200; i++) {
            const r = a()
            expect(r).toBe(b())
            expect(r).toBeGreaterThanOrEqual(0)
            expect(r).toBeLessThan(1)
        }
    })
})

describe("the 1,000 dots", () => {
    const waves = thousandDots()
    const all = waves.flat()

    it("come as 10 waves of 100, exactly 1,000 together", () => {
        expect(waves).toHaveLength(WAVES)
        expect(waves.every(w => w.length === DOTS_PER_WAVE)).toBe(true)
        expect(all).toHaveLength(1000)
    })

    it("are the same for the same seed and different for another", () => {
        expect(thousandDots()).toEqual(waves)
        expect(thousandDots(seeded(1000))).toEqual(waves)
        expect(thousandDots(seeded(7))).not.toEqual(waves)
    })

    it("lie inside 0 to 164 and 0 to 70", () => {
        for (const dot of all) {
            expect(dot.x).toBeGreaterThanOrEqual(0)
            expect(dot.x).toBeLessThanOrEqual(VIEW.width)
            expect(dot.y).toBeGreaterThanOrEqual(0)
            expect(dot.y).toBeLessThanOrEqual(VIEW.height)
        }
    })

    it("fill the 50 cells of the grid with exactly 20 dots each", () => {
        expect(CELLS).toHaveLength(50)
        const counts = new Map<string, number>()
        for (const dot of all) {
            const cell = CELLS.find(c => dot.x >= c.x && dot.x < c.x + 10 && dot.y >= c.y && dot.y < c.y + 10)
            expect(cell).toBeDefined()
            const key = `${cell!.x},${cell!.y}`
            counts.set(key, (counts.get(key) ?? 0) + 1)
        }
        expect(counts.size).toBe(50)
        expect([...counts.values()].every(n => n === 20)).toBe(true)
    })

    it("keep at least 1.0 units between any two dots", () => {
        let min = Infinity
        for (let i = 0; i < all.length; i++) {
            for (let j = i + 1; j < all.length; j++) {
                const d = Math.hypot(all[i]!.x - all[j]!.x, all[i]!.y - all[j]!.y)
                if (d < min) min = d
            }
        }
        expect(min).toBeGreaterThanOrEqual(1)
    })
})

describe("wavePath", () => {
    it("has one move per dot, no trailing space and no NaN", () => {
        for (const wave of thousandDots()) {
            const d = wavePath(wave)
            expect(d.match(/M/g)).toHaveLength(100)
            expect(d.endsWith(" ")).toBe(false)
            expect(d).not.toContain("NaN")
        }
    })
})

describe("stageLayout", () => {
    const cases = [
        { w: 360, h: 800, tablet: false, side: false },
        { w: 800, h: 360, tablet: false, side: true },
        { w: 800, h: 1280, tablet: true, side: false },
        { w: 1280, h: 800, tablet: true, side: false },
    ]
    for (const { w, h, tablet, side } of cases) {
        it(`fits ${w} x ${h}${tablet ? " tablet" : ""}`, () => {
            const layout = stageLayout(w, h, tablet)
            expect(layout.side).toBe(side)
            expect(Number.isInteger(layout.emblemWidth)).toBe(true)
            expect(layout.emblemWidth + 48).toBeLessThanOrEqual(w)
            if (layout.side) expect(layout.emblemHeight).toBeLessThanOrEqual(h - 64)
            expect(layout.numberHeight).toBeCloseTo(layout.emblemWidth * 70 / 164, 6)
            expect(layout.numberTop).toBeCloseTo(layout.emblemWidth * 0.32, 6)
            expect(layout.emblemHeight).toBeCloseTo(layout.numberTop + layout.numberHeight, 6)
        })
    }
})

describe("crownStars", () => {
    for (const [w, h, tablet] of [[360, 800, false], [800, 360, false], [800, 1280, true]] as const) {
        it(`puts 20 stars above the number on ${w} x ${h}`, () => {
            const layout = stageLayout(w, h, tablet)
            const stars = crownStars(layout, tablet, h)
            expect(stars).toHaveLength(STAR_COUNT)
            for (const star of stars) {
                expect(star.x).toBeGreaterThanOrEqual(0)
                expect(star.x).toBeLessThanOrEqual(layout.emblemWidth)
                expect(star.y + star.size / 2).toBeLessThanOrEqual(layout.numberTop)
            }
            for (let i = 0; i < STAR_COUNT; i++) {
                expect(Math.abs(stars[i]!.x + stars[STAR_COUNT - 1 - i]!.x - layout.emblemWidth)).toBeLessThanOrEqual(0.5)
                expect(stars[i]!.color).toBe(STAR_GOLD[i % 2])
                expect(stars[i]!.size).toBe(i % 2 === 0 ? (tablet ? 20 : 16) : (tablet ? 14 : 11))
                if (i > 0) expect(stars[i]!.delay - stars[i - 1]!.delay).toBe(STARS_TIME.starStep)
            }
            expect(stars[0]!.delay).toBe(STARS_TIME.starStart)
        })
    }
})

describe("stageEvents", () => {
    it("runs ten waves, the peak after the last wave and the crown at 3925", () => {
        const events = stageEvents(false)
        expect(events.map(e => e.at)).toEqual([...events.map(e => e.at)].sort((a, b) => a - b))
        const waves = events.filter(e => e.kind === "wave")
        expect(waves.map(e => (e.kind === "wave" ? e.count : 0))).toEqual([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000])
        const lastWaveEnd = waves[9]!.at + STARS_TIME.waveFade
        const peak = events.find(e => e.kind === "peak")!
        const crowned = events.find(e => e.kind === "crowned")!
        expect(peak.at).toBeGreaterThanOrEqual(lastWaveEnd)
        expect(crowned.at).toBe(3925)
        expect(crowned.at).toBeLessThan(4500)
        expect(events).toHaveLength(12)
    })

    it("with reduced motion only the peak and the crown, both at 0", () => {
        expect(stageEvents(true)).toEqual([{ at: 0, kind: "peak" }, { at: 0, kind: "crowned" }])
    })
})

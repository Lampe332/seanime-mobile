import { describe, expect, it } from "vitest"
import {
    breathAt,
    cardSparks,
    type CrownStar,
    crownStars,
    DOWNLOADS,
    GLINTS,
    glintAt,
    glowSteps,
    lightScatter,
    numberPath,
    numberPicture,
    seeded,
    SHIMMER,
    shimmerAt,
    shootAt,
    starAt,
    starFlights,
    STARS,
    STARS_TIME,
    stageEvents,
    stageLayout,
    thousandDots,
    trailAt,
    VIEW,
    waveAt,
    waveCount,
    WAVES,
    wavePath,
} from "./thousand-stars"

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

describe("the state on GitHub", () => {
    it("is written down as whole numbers, the downloads in full hundreds", () => {
        expect(DOWNLOADS % 100).toBe(0)
        expect(DOWNLOADS).toBeGreaterThan(0)
        expect(Number.isInteger(STARS)).toBe(true)
        expect(STARS).toBeGreaterThan(0)
    })
})

/** For every dot the distance to its nearest neighbour; sorted by x, so only the dots close by are compared. */
function nearestGaps(dots: { x: number, y: number }[]): number[] {
    const sorted = [...dots].sort((a, b) => a.x - b.x)
    return sorted.map((dot, i) => {
        let min = Infinity
        for (const step of [-1, 1]) {
            for (let j = i + step; j >= 0 && j < sorted.length && Math.abs(sorted[j]!.x - dot.x) < min; j += step) {
                min = Math.min(min, Math.hypot(dot.x - sorted[j]!.x, dot.y - sorted[j]!.y))
            }
        }
        return min
    })
}

describe("the lights", () => {
    // the state now, the next ones, every digit, and a number that needs smaller digits
    for (const downloads of [...new Set([DOWNLOADS, 1000, 3700, 4589, 9999, 12345])]) {
        const { waves, size } = thousandDots(downloads)
        const all = waves.flat()

        it(`are exactly ${downloads}, in ten waves of the same size`, () => {
            expect(all).toHaveLength(downloads)
            expect(waves).toHaveLength(WAVES)
            waves.forEach((wave, k) => {
                expect(wave).toHaveLength(waveCount(k + 1, downloads) - waveCount(k, downloads))
                expect(Math.abs(wave.length - downloads / WAVES)).toBeLessThanOrEqual(1)
            })
        })

        it(`stay inside the room for the number ${downloads}`, () => {
            expect(all.filter(dot => !(dot.x >= 0 && dot.x <= VIEW.width && dot.y >= 0 && dot.y <= VIEW.height))).toEqual([])
        })

        it(`are single lights, evenly spread, in ${downloads}`, () => {
            const near = nearestGaps(all).sort((a, b) => a - b)
            // dots of `size` across: next to none touch, and no light stands alone
            expect(near.filter(gap => gap < size).length).toBeLessThan(downloads * 0.03)
            expect(near[0]).toBeGreaterThan(size * 0.55)
            expect(near[near.length - 1]).toBeLessThan(size * 2.6)
        })
    }

    it("are the same for the same seed and different for another", () => {
        expect(thousandDots()).toEqual(thousandDots(DOWNLOADS, seeded(1000)))
        expect(thousandDots(DOWNLOADS, seeded(7))).not.toEqual(thousandDots())
    })

    it("do not crash for any state in between", () => {
        for (let downloads = 100; downloads <= 20000; downloads += 700) expect(thousandDots(downloads).waves.flat()).toHaveLength(downloads)
    }, 20000)
})

describe("the paths", () => {
    it("have one move per light and no NaN", () => {
        const { waves } = thousandDots()
        const { waves: paths, glow } = numberPicture()
        expect(paths).toEqual(waves.map(wavePath))
        expect(paths.join("").match(/M/g)).toHaveLength(DOWNLOADS)
        expect(paths.join("") + glow.d).not.toMatch(/NaN|undefined|e-/)
    })

    it("are computed once and then kept", () => {
        expect(numberPicture()).toBe(numberPicture())
    })

    it("have a glow for every digit", () => {
        for (let digit = 0; digit <= 9; digit++) expect(numberPath(digit * 1111 || 10000).d).toMatch(/^M[-\d. MLA]+$/)
    })
})

describe("stageLayout", () => {
    const cases = [
        { w: 360, h: 800, tablet: false, side: false },
        { w: 800, h: 360, tablet: false, side: true },
        { w: 800, h: 1280, tablet: true, side: false },
        { w: 1280, h: 800, tablet: true, side: true },
        { w: 840, h: 800, tablet: true, side: false },
        { w: 360, h: 640, tablet: false, side: false },
    ]
    for (const { w, h, tablet, side } of cases) {
        it(`fits ${w} x ${h}${tablet ? " tablet" : ""}`, () => {
            const layout = stageLayout(w, h, tablet)
            expect(layout.side).toBe(side)
            expect(Number.isInteger(layout.emblemWidth)).toBe(true)
            expect(layout.emblemWidth + 48).toBeLessThanOrEqual(w)
            if (layout.side) expect(layout.emblemHeight).toBeLessThanOrEqual(h - 64)
            // stacked, the words and the card need the larger part of the height
            else expect(layout.emblemHeight).toBeLessThanOrEqual(h * 0.4)
            expect(layout.numberHeight).toBeCloseTo(layout.emblemWidth * 70 / 164, 6)
            expect(layout.numberTop).toBeCloseTo(layout.emblemWidth * 0.32, 6)
            expect(layout.emblemHeight).toBeCloseTo(layout.numberTop + layout.numberHeight, 6)
        })
    }
})

describe("the lights before they gather", () => {
    for (const [w, h, tablet] of [[412, 915, false], [915, 412, false], [800, 1280, true], [1280, 800, true]] as const) {
        const layout = stageLayout(w, h, tablet)
        const scatter = lightScatter(w, h)
        const { waves } = thousandDots()
        const scale = layout.emblemWidth / VIEW.width

        it(`are spread over the whole window on ${w} x ${h}`, () => {
            expect(scatter).toHaveLength(WAVES)
            // each quarter of the window (around the number) holds a fair share of the visible lights
            const quarters = [0, 0, 0, 0]
            waves.forEach((wave, k) => {
                const at = waveAt(scatter[k]!, 0)
                const angle = at.rotate * Math.PI / 180
                for (const dot of wave) {
                    const x = (dot.x - VIEW.width / 2) * scale * at.scale
                    const y = (dot.y - VIEW.height / 2) * scale * at.scale
                    const px = at.x + x * Math.cos(angle) - y * Math.sin(angle)
                    const py = at.y + x * Math.sin(angle) + y * Math.cos(angle)
                    if (Math.abs(px) <= w / 2 && Math.abs(py) <= h / 2) quarters[(px > 0 ? 1 : 0) + (py > 0 ? 2 : 0)]! += 1
                }
            })
            for (const n of quarters) expect(n).toBeGreaterThan(DOWNLOADS * 0.08)
        })

        it(`end exactly as the number on ${w} x ${h}`, () => {
            for (const wave of scatter) {
                const at = waveAt(wave, 1)
                expect(at.x).toBeCloseTo(0, 9)
                expect(at.y).toBeCloseTo(0, 9)
                expect(at.rotate).toBeCloseTo(0, 9)
                expect(at.scale).toBeCloseTo(1, 9)
                expect(at.opacity).toBe(1)
            }
        })
    }

    it("come out of the dark and get brighter all the way", () => {
        const wave = lightScatter(412, 915)[0]!
        let last = -1
        for (let v = -0.1; v <= 1.0001; v += 0.05) {
            const { opacity } = waveAt(wave, v)
            expect(opacity).toBeGreaterThanOrEqual(last)
            expect(opacity).toBeLessThanOrEqual(1)
            last = opacity
        }
        expect(waveAt(wave, -0.1).opacity).toBe(0)
    })
})

describe("glowSteps", () => {
    it("gets brighter with every wave and stays under the peak", () => {
        const steps = glowSteps()
        expect(steps).toHaveLength(WAVES)
        steps.forEach((level, k) => expect(level).toBeGreaterThan(k ? steps[k - 1]! : 0))
        expect(steps[WAVES - 1]).toBeLessThan(1)
    })
})

describe("the crown", () => {
    const sizes = [[360, 800, false], [800, 360, false], [360, 640, false], [800, 1280, true], [1280, 800, true]] as const
    for (const count of [...new Set([STARS, 20, 38, 104])]) {
        for (const [w, h, tablet] of sizes) {
            const layout = stageLayout(w, h, tablet)
            const stars = crownStars(layout, count)
            const arc = stars.slice(0, -1)
            const top = stars[count - 1]!

            it(`puts exactly ${count} stars above the number on ${w} x ${h}`, () => {
                expect(stars).toHaveLength(count)
                for (const star of stars) {
                    expect(star.x - star.size / 2).toBeGreaterThanOrEqual(0)
                    expect(star.x + star.size / 2).toBeLessThanOrEqual(layout.emblemWidth)
                    expect(star.y - star.size / 2).toBeGreaterThanOrEqual(0)
                    expect(star.y + star.size / 2).toBeLessThanOrEqual(layout.numberTop)
                }
                // no two stars touch
                for (let i = 0; i < count; i++) {
                    for (let j = i + 1; j < count; j++) {
                        const gap = Math.hypot(stars[i]!.x - stars[j]!.x, stars[i]!.y - stars[j]!.y)
                        expect(gap).toBeGreaterThan((stars[i]!.size + stars[j]!.size) * 0.45)
                    }
                }
            })

            it(`is symmetric with the biggest of ${count} stars on top on ${w} x ${h}`, () => {
                const twin = (star: CrownStar) => arc.some(other => Math.abs(star.x + other.x - layout.emblemWidth) < 1e-6
                    && Math.abs(star.y - other.y) < 1e-6 && Math.abs(star.size - other.size) < 1e-6)
                for (const star of arc) {
                    expect(twin(star)).toBe(true)
                    expect(top.y).toBeLessThan(star.y)
                    expect(top.size).toBeGreaterThan(star.size)
                }
                expect(top.x).toBeCloseTo(layout.emblemWidth / 2, 6)
            })

            it(`flies in as a few swarms with all ${count} stars, the top star last on ${w} x ${h}`, () => {
                const flights = starFlights(stars, layout, w, h)
                expect(flights.length).toBeLessThanOrEqual(7)
                expect(new Set(flights.flatMap(flight => flight.stars)).size).toBe(count)
                expect(flights[0]!.delay).toBe(STARS_TIME.starStart)
                const last = flights[flights.length - 1]!
                expect(last.stars).toEqual([top])
                for (const flight of flights.slice(0, -1)) expect(flight.delay + flight.flight).toBeLessThan(last.delay + last.flight)
                // the ends of the crown come first
                expect(Math.abs(flights[0]!.x - w / 2)).toBeGreaterThan(0)
                expect(flights.map(flight => flight.delay)).toEqual(flights.map(flight => flight.delay).sort((a, b) => a - b))
            })
        }
    }

    it("holds for every number of stars from 1 on", () => {
        const layout = stageLayout(412, 915, false)
        for (let count = 1; count <= 150; count++) {
            const stars = crownStars(layout, count)
            expect(stars).toHaveLength(count)
            const flights = starFlights(stars, layout, 412, 915)
            expect(flights.flatMap(flight => flight.stars)).toHaveLength(count)
            for (const flight of flights) expect(Number.isFinite(flight.x + flight.y + flight.delay + flight.fromX)).toBe(true)
        }
    })

    it("lands every swarm upright in its place, without a trail", () => {
        const layout = stageLayout(412, 915, false)
        for (const flight of starFlights(crownStars(layout), layout, 412, 915)) {
            const start = starAt(flight, 0)
            expect(Math.hypot(start.x, start.y)).toBeGreaterThan(915 * 0.3)
            const end = starAt(flight, 1)
            expect(end.x).toBeCloseTo(0, 9)
            expect(end.y).toBeCloseTo(0, 9)
            expect(end.opacity).toBe(1)
            expect(end.scale).toBe(1)
            // the swarm keeps its shape: turned by a whole turn or not at all; the top star may come in upside down
            expect(Math.abs(end.rotate % (flight.stars.length > 1 ? 360 : 90))).toBeCloseTo(0, 6)
        }
        expect(trailAt(1)).toBe(0)
        expect(trailAt(0.3)).toBeGreaterThan(0.5)
    })

    it("points a swarm where it flies", () => {
        const layout = stageLayout(412, 915, false)
        const flight = starFlights(crownStars(layout), layout, 412, 915)[0]!
        const a = starAt(flight, 0.4)
        const b = starAt(flight, 0.4001)
        const heading = Math.atan2(b.x - a.x, -(b.y - a.y)) * 180 / Math.PI
        expect(a.rotate).toBeCloseTo(heading, 1)
    })
})

describe("the clock at rest", () => {
    const parts = {
        breath: breathAt,
        ...Object.fromEntries(Object.values(SHIMMER).map(turns => [`shimmer ${turns}`, (clock: number) => shimmerAt(clock, turns)])),
        ...Object.fromEntries(Array.from({ length: GLINTS }, (_, group) => [`glint ${group}`, (clock: number) => glintAt(clock, group)])),
        "shooting star": shootAt,
    }
    for (const [name, at] of Object.entries(parts)) {
        it(`${name}: stays between 0 and 1, and the round closes without a jump`, () => {
            for (let clock = 0; clock <= 1; clock += 0.001) {
                expect(at(clock)).toBeGreaterThanOrEqual(0)
                expect(at(clock)).toBeLessThanOrEqual(1)
            }
            expect(at(0.9999)).toBeCloseTo(at(0.0001), 1)
            expect(at(0.0001)).toBeCloseTo(at(0), 1)
        })
    }

    it("sends the shooting star shortly after the card's light and then every few seconds", () => {
        expect(shootAt(1000 / STARS_TIME.idle)).toBe(0)
        expect(shootAt(1500 / STARS_TIME.idle)).toBeGreaterThan(0.5)
        expect(shootAt(4000 / STARS_TIME.idle)).toBe(0)
    })
})

describe("cardSparks", () => {
    it("lie inside the gold field and are always the same", () => {
        const sparks = cardSparks()
        expect(cardSparks()).toEqual(sparks)
        for (const spark of sparks) {
            expect(spark.left).toBeGreaterThanOrEqual(0)
            expect(spark.left).toBeLessThanOrEqual(100)
            expect(spark.top).toBeGreaterThanOrEqual(0)
            expect(spark.top).toBeLessThanOrEqual(100)
        }
    })
})

describe("stageEvents", () => {
    it("runs ten waves, the peak after the last wave and the crown when the top star lands", () => {
        const events = stageEvents(false)
        expect(events.map(e => e.at)).toEqual([...events.map(e => e.at)].sort((a, b) => a - b))
        const waves = events.filter(e => e.kind === "wave")
        expect(waves.map(e => (e.kind === "wave" ? e.count : 0))).toEqual(Array.from({ length: WAVES }, (_, k) => Math.round((k + 1) * DOWNLOADS / WAVES)))
        const peak = events.find(e => e.kind === "peak")!
        const crowned = events.find(e => e.kind === "crowned")!
        expect(peak.at).toBe(STARS_TIME.gatherStart + (WAVES - 1) * STARS_TIME.gatherStep + STARS_TIME.gather)
        expect(peak.at).toBe(STARS_TIME.peak)
        expect(crowned.at).toBe(STARS_TIME.topStart + STARS_TIME.topFlight)
        expect(events).toHaveLength(12)
    })

    it("is complete within 6 seconds, with the buttons there before 4.5", () => {
        expect(STARS_TIME.card + STARS_TIME.cardIn).toBeLessThanOrEqual(4500)
        expect(stageEvents(false)[11]!.at).toBeLessThanOrEqual(4500)
        expect(STARS_TIME.sheenStart + STARS_TIME.sheen).toBeLessThanOrEqual(6000)
    })

    it("with reduced motion only the peak and the crown, both at 0", () => {
        expect(stageEvents(true)).toEqual([{ at: 0, kind: "peak" }, { at: 0, kind: "crowned" }])
    })
})

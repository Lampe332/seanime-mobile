import { describe, expect, it } from "vitest"
import { FIRST_SNOW_ACCENT } from "@/lib/theme/first-snow"
import { buildPalette, contrastRatio, isAccentId } from "@/lib/theme/palette"
import { STARDUST_ACCENT } from "@/lib/theme/stardust"
import { blanketPlace, farPose, FLAKES_MAX, flakePose, powderPose, snowBlanket, snowPowder, snowScene, snowTop } from "./snow-shapes"

const SCREENS = [[412, 915], [915, 412], [1180, 800], [360, 640]] as const

describe("the snow scene", () => {
    it("is the same picture for the same seed", () => {
        expect(snowScene(412, 915, 5, 7)).toEqual(snowScene(412, 915, 5, 7))
        expect(snowScene(412, 915, 5, 7)).not.toEqual(snowScene(412, 915, 5, 8))
    })

    it("moves at most 14 surfaces: two far layers and at most 12 flakes", () => {
        for (const [w, h] of SCREENS) {
            const scene = snowScene(w, h, 8, 3)
            expect(scene.far).toHaveLength(2)
            expect(scene.flakes.length).toBeLessThanOrEqual(FLAKES_MAX)
            expect(scene.far.length + scene.flakes.length).toBeLessThanOrEqual(14)
        }
    })

    it("keeps every far dot whole inside its layer, and the layer over the whole screen at any time", () => {
        for (const [w, h] of SCREENS) for (const seconds of [5, 8]) for (const layer of snowScene(w, h, seconds, 3).far) {
            for (const dot of layer.dots) {
                expect(dot.x - dot.r).toBeGreaterThanOrEqual(0)
                expect(dot.x + dot.r).toBeLessThanOrEqual(layer.width)
                expect(dot.y - dot.r).toBeGreaterThanOrEqual(0)
                expect(dot.y + dot.r).toBeLessThanOrEqual(layer.height)
            }
            for (let t = 0; t <= seconds; t += 0.25) {
                const pose = farPose(layer, t, seconds)
                expect(pose.x).toBeLessThanOrEqual(0)
                expect(pose.x + layer.width).toBeGreaterThanOrEqual(w)
                expect(pose.y).toBeLessThanOrEqual(0)
                expect(pose.y + layer.height).toBeGreaterThanOrEqual(h)
            }
        }
    })

    it("keeps the flakes between the sides, falling, and gone at both ends", () => {
        for (const [w, h] of SCREENS) for (const flake of snowScene(w, h, 8, 3).flakes) {
            expect(flakePose(flake, 0, 8, h).opacity).toBe(0)
            expect(flakePose(flake, 8, 8, h).opacity).toBe(0)
            for (let t = 0.25; t <= 8; t += 0.25) {
                const pose = flakePose(flake, t, 8, h)
                expect(pose.x).toBeGreaterThan(-flake.r)
                expect(pose.x).toBeLessThan(w + flake.r)
                expect(pose.opacity).toBeLessThanOrEqual(1)
                const before = flakePose(flake, t - 0.25, 8, h)
                // on, or back above the top edge after leaving at the bottom
                expect(pose.y > before.y || pose.y < flake.speed * 0.32).toBe(true)
            }
        }
    })

    it("has three depths: the nearer, the larger and the faster", () => {
        const { far, flakes } = snowScene(412, 915, 8, 3)
        const largest = (i: number) => Math.max(...far[i].dots.map(d => d.r))
        expect(largest(0)).toBeLessThan(largest(1))
        expect(largest(1)).toBeLessThan(Math.min(...flakes.map(f => f.r)))
        expect(far[0].speed).toBeLessThan(far[1].speed)
        expect(far[1].speed).toBeLessThan(Math.min(...flakes.map(f => f.speed)))
    })
})

const DEPTHS = [3, 8, 11, 14.5]

describe("the blanket of snow", () => {
    it("is the same picture for the same seed, and grows without changing its shape", () => {
        expect(snowBlanket(412, 9, 2026, "open")).toEqual(snowBlanket(412, 9, 2026, "open"))
        expect(snowBlanket(412, 9, 2026, "open").body).not.toBe(snowBlanket(412, 9, 2027, "open").body)
        const [low, high] = [snowBlanket(412, 8, 2026, "open"), snowBlanket(412, 14, 2026, "open")]
        for (let x = 0; x <= 412; x += 20) expect(snowTop(high, x)).toBeCloseTo(snowTop(low, x) * 14 / 8, 5)
    })

    it("begins and ends on the bar, stays inside its picture and is never higher than 20 dp", () => {
        for (const width of [310, 412, 915, 1196]) for (const depth of DEPTHS) for (const ends of ["open", "round"] as const) {
            const { body, height, points } = snowBlanket(width, depth, 2026, ends)
            expect(body.startsWith(`M0 ${height}`)).toBe(true)
            expect(body.endsWith(`L${width} ${height}Z`)).toBe(true)
            const tops = points.map(p => p.top)
            expect(Math.max(...tops)).toBeLessThanOrEqual(20)
            expect(Math.max(...tops)).toBeLessThan(height)
            expect(Math.min(...tops)).toBeGreaterThanOrEqual(0)
            expect(points[0].x).toBe(0)
            expect(points.at(-1)?.x).toBe(width)
        }
    })

    it("is no even strip: uneven mounds around today's depth", () => {
        for (const depth of DEPTHS) {
            const tops = snowBlanket(412, depth, 2026, "open").points.map(p => p.top)
            expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(depth * 0.4)
            expect(tops.reduce((sum, top) => sum + top, 0) / tops.length / depth).toBeGreaterThan(0.75)
        }
    })

    it("rounds off to nothing at both ends on the floating bar only", () => {
        const round = snowBlanket(340, 10, 2026, "round")
        expect(snowTop(round, 0)).toBe(0)
        expect(snowTop(round, 340)).toBe(0)
        expect(snowTop(round, 170)).toBeGreaterThan(5)
        expect(snowTop(snowBlanket(412, 10, 2026, "open"), 0)).toBeGreaterThan(5)
    })

    it("lies its glints on the snow, not beside it", () => {
        const blanket = snowBlanket(412, 9, 2026, "round")
        expect(blanket.glints.length).toBeGreaterThan(3)
        for (const { x, y } of blanket.glints) expect(blanket.height - y).toBeLessThan(snowTop(blanket, x))
    })
})

describe("where the blanket lies", () => {
    const phone = { windowWidth: 412, inset: 24, barHeight: 76, rail: false, pill: null }
    it("lies on the bar's top edge over the whole width", () => {
        expect(blanketPlace(phone)).toEqual({ bottom: 100, left: 0, right: 0, ends: "open" })
    })
    it("lies on the straight piece of the floating bar", () => {
        const pill = { left: 12, width: 388, height: 62, gap: 8 }
        expect(blanketPlace({ ...phone, pill })).toEqual({ bottom: 94, left: 36, right: 36, ends: "round" })
        expect(blanketPlace({ ...phone, windowWidth: 915, pill: { ...pill, left: 217.5, width: 480 } })).toMatchObject({ left: 241.5, right: 241.5 })
    })
    it("lies on the lower edge beside the tablet's rail", () => {
        expect(blanketPlace({ ...phone, rail: true })).toEqual({ bottom: 0, left: 0, right: 0, ends: "open" })
    })
})

describe("stirring the snow up", () => {
    it("is 24 flakes in three pictures, in one while it snows", () => {
        for (const groups of [1, 3]) {
            const powder = snowPowder(412, groups, 5)
            expect(powder).toHaveLength(groups)
            expect(powder.reduce((sum, group) => sum + group.dots.length, 0)).toBe(24)
        }
        // the fall (14), the blanket, one cloud
        expect(2 + FLAKES_MAX + 1 + snowPowder(412, 1, 5).length).toBeLessThanOrEqual(16)
    })
    it("starts and ends unseen, rises fast and sinks slowly", () => {
        for (const { rise, drift, delay } of snowPowder(412, 3, 5)) {
            const at = (t: number) => powderPose({ rise, drift, delay }, t)
            expect(at(0).opacity).toBe(0)
            expect(at(1).opacity).toBe(0)
            expect(at(0.35).opacity).toBeGreaterThan(0.6)
            expect(at(0.45).y).toBeLessThan(at(0).y - rise * 0.8)
            expect(at(1).y).toBeGreaterThan(at(0.45).y)
        }
    })
})

describe("First Snow, the color under it", () => {
    it("stays readable on the light and the dark ground, as text and as a control", () => {
        for (const mode of ["light", "dark"] as const) {
            const { css } = buildPalette(FIRST_SNOW_ACCENT, false, mode)
            const rgb = (name: string) => [1, 3, 5].map(i => parseInt(css[name].slice(i, i + 2), 16)) as [number, number, number]
            for (const ground of ["--color-background", "--color-sm-surface"]) {
                expect(contrastRatio(rgb("--color-sm-accent"), rgb(ground))).toBeGreaterThanOrEqual(4.5)
                expect(contrastRatio(rgb("--color-sm-accent-strong"), rgb(ground))).toBeGreaterThanOrEqual(3)
            }
        }
    })
    it("is an own color of its own, apart from Stardust", () => {
        expect(isAccentId(FIRST_SNOW_ACCENT)).toBe(true)
        expect(FIRST_SNOW_ACCENT).not.toBe(STARDUST_ACCENT)
    })
})

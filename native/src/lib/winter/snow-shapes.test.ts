import { describe, expect, it } from "vitest"
import { farPose, FLAKES_MAX, flakePose, snowScene } from "./snow-shapes"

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

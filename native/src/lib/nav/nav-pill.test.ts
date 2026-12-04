import { readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { NAV_PILL, NAV_PILL_COMPACT_SCALE, navBarShape, navPillGlass, navShrinkStep, type NavShrink } from "./nav-pill"

const run = (ys: number[]) => ys.reduce<NavShrink[]>((acc, y) => [...acc, navShrinkStep(acc[acc.length - 1], y)], [{ compact: false, anchor: 0 }]).slice(1)

describe("part navigation-bar", () => {
    it("Classic keeps the bar, New is the pill", () => {
        expect(navBarShape("classic")).toBe("bar")
        expect(navBarShape("new")).toBe("pill")
    })

    it("has exactly one switch point, in the main layout", () => {
        const src = resolve(__dirname, "../..")
        const hits = (readdirSync(src, { recursive: true }) as string[])
            .filter(f => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
            .filter(f => readFileSync(join(src, f), "utf8").includes(`usePart("navigation-bar")`))
            .map(f => f.replace(/\\/g, "/"))
        expect(hits).toEqual(["app/(main)/_layout.tsx"])
    })

    it("the pill's glass: 12 dp sides, 8 dp over the safe bottom, 62 dp high, radius 31; shrunk to a 48 dp capsule", () => {
        expect(navPillGlass(24)).toEqual([12, 32, 62, 31])
        expect(NAV_PILL.radius * 2).toBe(NAV_PILL.height)
        expect(NAV_PILL.height * NAV_PILL_COMPACT_SCALE).toBe(48)
    })
})

describe("navShrinkStep", () => {
    it("shrinks after 40 dp down from the lowest point", () => {
        expect(run([10, 39]).map(s => s.compact)).toEqual([false, false])
        expect(run([20, 40]).map(s => s.compact)).toEqual([false, true])
        // open again at 284: the next shrink counts from there (or from a lower point)
        expect(run([50, 300, 284, 323]).map(s => s.compact)).toEqual([true, true, false, false])
        expect(run([50, 300, 284, 270, 310]).map(s => s.compact)).toEqual([true, true, false, false, true])
    })

    it("grows after 16 dp up from the highest point, and always at the top", () => {
        expect(run([50, 300, 290, 285]).map(s => s.compact)).toEqual([true, true, true, true])
        expect(run([50, 300, 284]).at(-1)?.compact).toBe(false)
        expect(run([50, 60, 0]).at(-1)).toEqual({ compact: false, anchor: 0 })
    })
})

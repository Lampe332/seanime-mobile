import { describe, expect, it } from "vitest"
import { nextPartStage, partStaysOn } from "./page-parts-stage"

describe("partStaysOn", () => {
    it("keeps what was in the window when the page was left", () => {
        expect(partStaysOn({ top: 300, height: 340 }, 2000, 823)).toBe(true)
        expect(partStaysOn({ top: -200, height: 340 }, 2000, 823)).toBe(true)
    })
    it("keeps what is in the window with the page at its top, however far it was scrolled", () => {
        expect(partStaysOn({ top: -1400, height: 340 }, 2000, 823)).toBe(true)
    })
    it("lets go of what is in neither", () => {
        expect(partStaysOn({ top: 1000, height: 340 }, 0, 823)).toBe(false)
        // Discover's first row under the screen on the S22
        expect(partStaysOn({ top: 870, height: 351 }, 0, 823)).toBe(false)
        expect(partStaysOn({ top: -900, height: 340 }, 2000, 823)).toBe(false)
    })
    it("keeps a part without a size", () => {
        expect(partStaysOn({ top: 5000, height: 0 }, 0, 823)).toBe(true)
    })
})

describe("nextPartStage", () => {
    it("takes one part at a time, over gaps in the orders, and ends with all on", () => {
        const orders = [5, 1, 20, 3]
        const stages: number[] = []
        for (let stage = 0; stage !== Infinity;) stages.push(stage = nextPartStage(stage, orders))
        expect(stages).toEqual([2, 4, 6, Infinity])
    })
    it("is done at once without parts", () => {
        expect(nextPartStage(0, [])).toBe(Infinity)
    })
    it("takes parts of the same order together", () => {
        expect(nextPartStage(0, [2, 2, 4])).toBe(3)
        expect(nextPartStage(3, [2, 2, 4])).toBe(Infinity)
    })
})

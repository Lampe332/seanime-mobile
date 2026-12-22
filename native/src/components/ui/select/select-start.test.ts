import { describe, expect, it } from "vitest"
import { SELECT_ROW_HEIGHT as ROW, selectStartOffset } from "./select-start"

/** The row `index` of `count` in a list 388dp high (about 8 rows) */
const start = (index: number, count: number, visible = 388) =>
    selectStartOffset({ y: index * ROW, height: ROW, content: count * ROW, visible })

describe("where a select's list starts", () => {
    it("starts at the top while the chosen row shows there, or without one", () => {
        expect(start(0, 30)).toBe(0)
        expect(start(7, 30)).toBe(0)
        expect(start(-1, 30)).toBe(0)
        expect(start(3, 4)).toBe(0)
    })

    it("shows every chosen row in full", () => {
        for (let index = 0; index < 30; index++) {
            const offset = start(index, 30)
            expect(index * ROW).toBeGreaterThanOrEqual(offset)
            expect((index + 1) * ROW).toBeLessThanOrEqual(offset + 388)
        }
    })

    it("puts a row further down in the middle and stops at the end", () => {
        expect(start(15, 30)).toBe(15 * ROW - 170)
        expect(start(29, 30)).toBe(30 * ROW - 388)
        expect(start(8, 9)).toBe(9 * ROW - 388)
    })

    it("counts a taller row above the chosen one", () => {
        expect(selectStartOffset({ y: 600, height: 68, content: Infinity, visible: 388 })).toBe(440)
    })
})

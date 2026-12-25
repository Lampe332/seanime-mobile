import { describe, expect, it } from "vitest"
import { clockMoved, HOUR_MS } from "./clock-step"

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

describe("clockMoved", () => {
    it("stays within the same hour", () => {
        expect(clockMoved(at(21, 20, 1), at(21, 20, 58), HOUR_MS)).toBe(false)
    })
    it("moves on with the next hour and after a night in the background", () => {
        expect(clockMoved(at(21, 20, 58), at(21, 21, 1), HOUR_MS)).toBe(true)
        expect(clockMoved(at(21, 23, 30), at(22, 8), HOUR_MS)).toBe(true)
    })
    it("moves on at local midnight, however long the step is", () => {
        expect(clockMoved(at(21, 23, 59), at(22, 0, 1), 365 * 24 * HOUR_MS)).toBe(true)
    })
    it("follows a clock that was set back", () => {
        expect(clockMoved(at(22, 8, 30), at(22, 8, 10), HOUR_MS)).toBe(true)
    })
})

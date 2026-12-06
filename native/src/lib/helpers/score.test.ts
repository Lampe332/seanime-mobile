import { describe, expect, it } from "vitest"
import { formatAverageScore } from "./score"

describe("formatAverageScore", () => {
    it("shows the 0-100 score as 0-10 with one decimal", () => {
        expect(formatAverageScore(88)).toBe("8.8")
        expect(formatAverageScore(90)).toBe("9.0")
        expect(formatAverageScore(100)).toBe("10.0")
        expect(formatAverageScore(7)).toBe("0.7")
    })
    it("rounds a fractional score first, like the cover tabs", () => {
        expect(formatAverageScore(78.6)).toBe("7.9")
        expect(formatAverageScore(78.4)).toBe("7.8")
    })
    it("uses a decimal comma when asked", () => {
        expect(formatAverageScore(88, true)).toBe("8,8")
    })
    it("shows nothing without a score", () => {
        expect(formatAverageScore(0)).toBeNull()
        expect(formatAverageScore(undefined)).toBeNull()
        expect(formatAverageScore(null)).toBeNull()
        expect(formatAverageScore(-5)).toBeNull()
    })
})

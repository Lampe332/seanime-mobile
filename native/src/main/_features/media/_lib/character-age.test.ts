import { describe, expect, it } from "vitest"
import { formatCharacterAge } from "./character-age"

describe("character age (V16)", () => {
    it("reads a trailing dash as that age or more", () => {
        expect(formatCharacterAge("15-")).toEqual({ text: "15+", years: true })
        expect(formatCharacterAge(" 15 - ")).toEqual({ text: "15+", years: true })
        expect(formatCharacterAge("15+")).toEqual({ text: "15+", years: true })
    })
    it("keeps a plain age and joins a range with an en dash", () => {
        expect(formatCharacterAge("15")).toEqual({ text: "15", years: true })
        expect(formatCharacterAge("17-18")).toEqual({ text: "17–18", years: true })
        expect(formatCharacterAge("17 - 18")).toEqual({ text: "17–18", years: true })
    })
    it("leaves text and several ages without years old", () => {
        expect(formatCharacterAge("Unknown")).toEqual({ text: "Unknown", years: false })
        expect(formatCharacterAge("13 (Part 1), 16- (Part 2)")).toEqual({ text: "13 (Part 1), 16+ (Part 2)", years: false })
        expect(formatCharacterAge("12-13, 15")).toEqual({ text: "12–13, 15", years: false })
    })
    it("shows nothing for an empty age", () => {
        expect(formatCharacterAge(null)).toBeNull()
        expect(formatCharacterAge("  ")).toBeNull()
    })
})

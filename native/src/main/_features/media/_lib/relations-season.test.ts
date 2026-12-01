import { describe, expect, it } from "vitest"
import { relationsSeason } from "./cover-badges"

describe("relationsSeason", () => {
    it("a series with no earlier anime is season 1 (Devils' Crest: only its manga and novel)", () => {
        expect(relationsSeason("ONA", [{ relationType: "ALTERNATIVE", node: { type: "MANGA" } }, { relationType: "ADAPTATION", node: { type: "MANGA" } }])).toBe(1)
        expect(relationsSeason("TV", [])).toBe(1)
    })
    it("a series that follows another anime stays unknown", () => {
        expect(relationsSeason("TV", [{ relationType: "PREQUEL", node: { type: "ANIME" } }])).toBeNull()
        expect(relationsSeason("TV", [{ relationType: "PARENT", node: { type: "ANIME" } }])).toBeNull()
    })
    it("a manga prequel does not count, films and OVAs get none, missing relations stay unknown", () => {
        expect(relationsSeason("TV", [{ relationType: "PREQUEL", node: { type: "MANGA" } }])).toBe(1)
        expect(relationsSeason("MOVIE", [])).toBeNull()
        expect(relationsSeason("OVA", [])).toBeNull()
        expect(relationsSeason("TV", null)).toBeNull()
    })
})

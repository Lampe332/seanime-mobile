import { describe, expect, it } from "vitest"
import { TILE_PAD, TILE_RADIUS, tileInner } from "@/components/shared/glass-tile-metrics"
import { discoverLook } from "./discover-look"

describe("discoverLook (part discover)", () => {
    it("keeps Classic's spotlight and titles", () => {
        expect(discoverLook("classic")).toEqual({ fresh: false, spotlightRadius: 16, spotlightMinHeight: 216, titleClass: undefined })
    })

    it("switches every New slot together", () => {
        const look = discoverLook("new")
        expect(look.fresh).toBe(true)
        expect(look.spotlightRadius).toBeGreaterThan(discoverLook("classic").spotlightRadius)
        expect(look.spotlightMinHeight).toBeGreaterThan(216)
        expect(look.titleClass).toContain("font-bold")
    })

    it("rounds the tile concentric to the 12dp cover", () => {
        expect(TILE_RADIUS - TILE_PAD).toBe(12)
        expect(tileInner(120)).toBe(120 - 2 * TILE_PAD)
        expect(tileInner(4)).toBe(0)
    })
})

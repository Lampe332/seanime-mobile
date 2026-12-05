import { describe, expect, it } from "vitest"
import { LIST_TILE_PAD, listsSlots, tileCoverWidth } from "./lists-layout"

describe("listsSlots (part lists)", () => {
    it("keeps Classic as it was: no tile, the soft chosen chip", () => {
        expect(listsSlots("classic")).toEqual({ fresh: false, tilePad: 0, fillChosen: false })
    })

    it("New sets covers on tiles and fills the chosen status", () => {
        expect(listsSlots("new")).toEqual({ fresh: true, tilePad: LIST_TILE_PAD, fillChosen: true })
    })
})

describe("tileCoverWidth", () => {
    it("leaves the Classic cover at the cell's width", () => {
        expect(tileCoverWidth(110, listsSlots("classic"))).toBe(110)
    })

    it("takes the tile's inset off both sides in New", () => {
        expect(tileCoverWidth(110, listsSlots("new"))).toBe(110 - LIST_TILE_PAD * 2)
        expect(tileCoverWidth(4, listsSlots("new"))).toBe(0)
    })
})

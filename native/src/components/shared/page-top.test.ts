import { describe, expect, it } from "vitest"
import { PAGE_TOP_GAP, PAGE_TOP_GAP_RAIL, pageTop } from "./page-top"

describe("pageTop", () => {
    it("starts right under the camera cutout plus the small gap (S22: 97 px cutout at 3.75 px/dp)", () => {
        const cutout = 97 / 3.75
        expect(pageTop(cutout)).toBeCloseTo(cutout + PAGE_TOP_GAP)
        // no 56dp navbar or 80dp strip kept free any more
        expect(pageTop(cutout)).toBeLessThan(56)
    })

    it("follows the status bar when Android shows it", () => {
        expect(pageTop(36)).toBe(36 + PAGE_TOP_GAP)
    })

    it("keeps the roomier gap without inset (phone on its side, tablet without cutout) and never goes above the edge", () => {
        expect(pageTop(0)).toBe(PAGE_TOP_GAP_RAIL)
        expect(pageTop(-5)).toBe(PAGE_TOP_GAP_RAIL)
        expect(pageTop(Number.NaN)).toBe(PAGE_TOP_GAP_RAIL)
    })

    it("is never less than the inset, so a head never starts under the camera", () => {
        for (const inset of [0, 12, 24, 25.9, 48]) expect(pageTop(inset)).toBeGreaterThanOrEqual(inset)
    })

    it("keeps more room beside the tablet rail", () => {
        expect(pageTop(0, true)).toBe(PAGE_TOP_GAP_RAIL)
        expect(pageTop(24, true)).toBe(24 + PAGE_TOP_GAP_RAIL)
        expect(PAGE_TOP_GAP_RAIL).toBeGreaterThan(PAGE_TOP_GAP)
    })

    it("keeps the gap small", () => {
        expect(PAGE_TOP_GAP).toBeGreaterThan(0)
        expect(PAGE_TOP_GAP).toBeLessThanOrEqual(8)
    })
})

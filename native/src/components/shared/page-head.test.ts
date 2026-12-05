import { describe, expect, it } from "vitest"
import { effectivePart, partsForPreset } from "@/lib/theme/ui-settings"
import { floatingHeadGround, headSlots } from "./page-head"
import { HEAD_ACTION_OVERHANG, HEAD_ACTION_SIZE, HEAD_ACTIONS_STYLE, HEADING_LINE_HEIGHT } from "./page-head"

describe("page head row (r16)", () => {
    it("keeps the title row as tall as the title's line, buttons or not", () => {
        // the buttons' margin box is exactly the title's line, so the row's height does not depend on them
        expect(HEAD_ACTION_SIZE + 2 * HEAD_ACTIONS_STYLE.marginVertical).toBe(HEADING_LINE_HEIGHT)
    })
    it("lets the 48dp buttons reach 8dp above and below the line, centred on the title", () => {
        expect(HEAD_ACTION_OVERHANG).toBe(8)
        expect(HEAD_ACTIONS_STYLE).toEqual({ marginVertical: -8 })
    })
})

describe("part headers (4.6.0 package 8)", () => {
    it("floats the buttons only for New, Classic keeps the page's own head", () => {
        expect(headSlots("classic")).toEqual({ floating: false })
        expect(headSlots("new")).toEqual({ floating: true })
    })

    it("follows the layout presets: Classic stays as it was, New floats", () => {
        expect(headSlots(effectivePart("headers", partsForPreset("classic")))).toEqual({ floating: false })
        expect(headSlots(effectivePart("headers", partsForPreset("new")))).toEqual({ floating: true })
        expect(headSlots(effectivePart("headers", { ...partsForPreset("classic"), headers: "new" })).floating).toBe(true)
    })

    it("draws glass as a tint with a 1dp white rim (.25 top, .15 around), no dark outer edge, a soft shadow, glass off as the raised surface", () => {
        for (const light of [false, true]) {
            const glass = floatingHeadGround(true, light, "#222")
            expect(glass.boxShadow).toContain("inset 0px 1px 0px 0px rgba(255,255,255,0.25)")
            expect(glass.boxShadow).not.toContain("rgba(0,0,0,0.22)")
            expect(glass.backgroundColor).toMatch(/^rgba\(/)
            // no blur at level A: the tint must hide titles scrolling under the icons
            expect(Number(/,([\d.]+)\)$/.exec(glass.backgroundColor)?.[1])).toBeGreaterThanOrEqual(0.85)
            expect(floatingHeadGround(false, light, "#222").backgroundColor).toBe("#222")
        }
    })
})

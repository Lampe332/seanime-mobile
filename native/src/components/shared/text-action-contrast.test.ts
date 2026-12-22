import { ACCENT_IDS, buildPalette, contrastRatio, parseHexColor, type RGB } from "@/lib/theme/palette"
import { describe, expect, it } from "vitest"

/** a palette colour ("#rrggbb" or "rgb(r, g, b)") as numbers */
function rgbOf(color: string): RGB {
    const hex = parseHexColor(color)
    if (hex) return hex
    const [r, g, b] = color.match(/\d+/g)!.map(Number)
    return [r, g, b]
}

// "See all" (TextAction `brand`) uses the accent text in dark: brand 500 was measured at about 3.5:1 on black (VH6)
describe("the accent text button in dark", () => {
    it("reaches 4.5:1 on black and on the dark ground for every accent", () => {
        for (const id of ACCENT_IDS) {
            const accent = rgbOf(buildPalette(id, true, "dark").js.smAccent)
            for (const ground of [[0, 0, 0], [28, 28, 32]] as RGB[]) expect(contrastRatio(accent, ground), id).toBeGreaterThanOrEqual(4.5)
        }
    })
})

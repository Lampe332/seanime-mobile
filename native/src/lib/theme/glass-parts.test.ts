import { describe, expect, it } from "vitest"
import { glassParts, partClass, PARTS, type GlassPart } from "./glass-parts"
import { buildGlass, type GlassStop, type Rgba, type RGB } from "./palette"

const TONE = { light: false, accent: "rgb(200,150,60)" }

/** The blocks' classes before package 4c (fc7fb9b7); glass off must give exactly these */
const BEFORE: Record<GlassPart, string> = {
    buttonSecondary: "bg-sm-surface-control active:bg-sm-line-strong",
    buttonIcon: "active:bg-sm-surface-control",
    segmentTrack: "flex-row gap-1 rounded-surface-sm bg-sm-surface-sunken p-1",
    segmentBubble: "rounded-[8px] border border-sm-segment-line bg-sm-segment shadow-segment",
    pillBubble: "rounded-full bg-sm-accent-soft",
    pillIdle: "bg-sm-surface-raised active:bg-sm-surface-control",
    chipChosen: "bg-sm-accent-soft active:bg-sm-surface-control",
    chipIdle: "bg-sm-surface-raised active:bg-sm-surface-control",
    searchField: "min-h-12 flex-row items-center rounded-full bg-sm-surface-raised",
    card: "gap-1 rounded-surface bg-sm-surface-raised p-4",
    empty: "items-center gap-1.5 rounded-surface bg-sm-surface-raised px-4 py-6",
    row: "w-full flex-row items-center gap-3.5 bg-sm-surface-raised py-2.5 pl-4 pr-4",
    actionRow: "min-h-14 w-full flex-row items-center gap-3.5 bg-sm-surface-raised px-4 py-2.5 active:bg-sm-surface-control",
    switchRow: "min-h-[52px] w-full flex-row items-center justify-between gap-3 bg-sm-surface-raised px-4 py-2.5 active:bg-sm-surface-control",
    rowPress: "active:bg-sm-surface-control",
    sliderTrack: "mx-[10px] h-1 overflow-hidden rounded-full bg-sm-line-strong",
    sliderRange: "h-1 rounded-full bg-sm-accent-strong",
}

const sorted = (s: string) => s.split(/\s+/).filter(Boolean).sort()

describe("glass off keeps the blocks' classes", () => {
    it.each(Object.keys(PARTS) as GlassPart[])("%s", part => {
        expect(sorted(partClass(false, part))).toEqual(sorted(BEFORE[part]))
    })
    it("glass on drops every surface colour class", () => {
        for (const part of Object.keys(PARTS) as GlassPart[]) expect(partClass(true, part)).not.toMatch(/\bbg-|border-sm|shadow-segment/)
    })
})

// WCAG contrast of a label over a tint laid over the page
const lin = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const lum = (c: readonly number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
const over = (c: Rgba | GlassStop, bg: RGB): RGB => [0, 1, 2].map(i => c[i] * c[3] + bg[i] * (1 - c[3])) as unknown as RGB
const contrast = (a: readonly number[], b: readonly number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

describe("labels on small-part glass hold 4.5:1", () => {
    const pages: Record<"dark" | "light", RGB[]> = { dark: [[0, 0, 0], [24, 24, 26], [40, 40, 44]], light: [[255, 255, 255], [242, 242, 244], [226, 228, 232]] }
    for (const mode of ["dark", "light"] as const) for (const flavor of ["classic", "new"] as const) for (const accent of [[230, 180, 85], [99, 102, 241], [236, 72, 153]] as RGB[]) {
        it(`${mode} ${flavor} accent ${accent.join(",")}`, () => {
            const g = buildGlass(mode, flavor, accent)
            for (const blurs of [false, true]) {
                const s = blurs ? g.small.tint : g.small.tintA
                for (const page of pages[mode]) {
                    const tint = over(s, page)
                    expect(contrast(g.label, tint)).toBeGreaterThanOrEqual(4.5)
                    expect(contrast(g.labelMuted, tint)).toBeGreaterThanOrEqual(4.5)
                    for (const stop of g.capsule.tint) expect(contrast(g.capsule.label, over(stop, page))).toBeGreaterThanOrEqual(4.5)
                }
            }
            // the level A tint without a blur, the level B tint over one
            expect(glassParts(g, false, TONE).small.backgroundColor).not.toBe(glassParts(g, true, TONE).small.backgroundColor)
        })
    }
})

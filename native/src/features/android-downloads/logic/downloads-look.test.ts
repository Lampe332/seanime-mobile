import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { discoverLook } from "@/features/discover/logic/discover-look"
import { UI_PARTS } from "@/lib/theme/ui-settings"
import { gridLayout } from "@/components/shared/cover-layout"
import { downloadsGrid, downloadsLook } from "./downloads-look"

describe("downloadsGrid (V3-4)", () => {
    it("the tablet's covers are as large as My lists'", () => {
        for (const width of [700, 832, 1144]) {
            expect(downloadsGrid(width, true, 1)).toEqual(gridLayout(width, true, 1))
            expect(downloadsGrid(width, true, 1).width).toBeGreaterThanOrEqual(140)
        }
        expect(downloadsGrid(0, true, 1).width).toBe(0)
    })
    it("the phone keeps its own", () => {
        expect(downloadsGrid(328, false, 1)).toEqual({ columns: 3, gap: 12, rowGap: 16, width: (328 - 24) / 3 })
        expect(downloadsGrid(328, false, 1.6).columns).toBe(2)
        expect(downloadsGrid(0, false, 1).width).toBe(0)
    })
})

describe("downloadsLook (part downloads)", () => {
    it("is a real part of the kit", () => {
        expect(UI_PARTS).toContain("downloads")
    })
    it("keeps Classic untouched", () => {
        expect(downloadsLook("classic")).toEqual({ fresh: false, titleClass: undefined, emptyRadius: 16 })
    })
    it("New draws tiles and the bolder titles of Discover New", () => {
        const look = downloadsLook("new")
        expect(look.fresh).toBe(true)
        expect(look.titleClass).toBe(discoverLook("new").titleClass)
        expect(look.emptyRadius).toBeGreaterThan(downloadsLook("classic").emptyRadius)
    })
    it("has exactly one switch point, in the Downloads screen", () => {
        const src = fileURLToPath(new URL("../../../", import.meta.url))
        const reads = readdirSync(src, { recursive: true, encoding: "utf8" })
            .filter(file => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
            .flatMap(file => (readFileSync(join(src, file), "utf8").match(/usePart\("downloads"\)/g) ?? []).map(() => file.replaceAll("\\", "/")))
        expect(reads).toEqual(["features/android-downloads/downloads-phone.tsx"])
    })
})

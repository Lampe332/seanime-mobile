import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { discoverLook } from "@/main/discover/_lib/discover-look"
import { UI_PARTS } from "@/lib/theme/ui-settings"
import { downloadsLook } from "./downloads-look"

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
        expect(reads).toEqual(["main/android-downloads/_screens/downloads-phone.tsx"])
    })
})

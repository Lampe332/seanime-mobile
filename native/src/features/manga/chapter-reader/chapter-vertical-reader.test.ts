import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// the strip renders a FlashList and cannot run in Node; this reads its source for the rules that keep the page in place
const source = readFileSync(join(__dirname, "chapter-vertical-reader.tsx"), "utf8")

describe("long strip reader", () => {
    it("goes to the slider's page again while the pages above it load, until the reader drags", () => {
        const slider = source.slice(source.indexOf("if (scrollSignal === firstSignal.current) return"), source.indexOf("}, [scrollSignal])"))
        expect(slider).toContain("pending.current = pageIndex.current")
        expect(slider).not.toContain("pending.current = null")
        expect(source).toMatch(/onContentSizeChange=[\s\S]{0,300}if \(pending\.current !== null\) void list\.current\?\.scrollToIndex/)
    })

    it("holds the page being read when one above it loads, from the first drag on", () => {
        expect(source).toMatch(/onScrollBeginDrag=\{\(\) => \{\s+pending\.current = null\s+setDragged\(true\)/)
        expect(source).toContain("maintainVisibleContentPosition={{ disabled: !dragged }}")
    })
})

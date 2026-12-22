import { readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { describe, expect, it } from "vitest"
import { NAV_PILL, NAV_PILL_COMPACT_SCALE, NAV_PILL_MAX_WIDTH, NAV_RAIL_FLOAT, navBarShape, navLabelWidth, navPillFrame, navPillGlass, navPillLabels, navShrinkStep, type NavShrink } from "./nav-pill"
import { DEFAULT_NAV_ITEMS, moveToMenu, navItemTabLabel } from "./nav-items"

const run = (ys: number[]) => ys.reduce<NavShrink[]>((acc, y) => [...acc, navShrinkStep(acc[acc.length - 1], y)], [{ compact: false, anchor: 0 }]).slice(1)

describe("part navigation-bar", () => {
    it("Classic keeps the bar, New is the pill", () => {
        expect(navBarShape("classic")).toBe("bar")
        expect(navBarShape("new")).toBe("pill")
    })

    it("has exactly one switch point, shared by the main layout and the UI preview (R22)", () => {
        const src = resolve(__dirname, "../..")
        const hits = (readdirSync(src, { recursive: true }) as string[])
            .filter(f => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
            .filter(f => readFileSync(join(src, f), "utf8").includes(`usePart("navigation-bar")`))
            .map(f => f.replace(/\\/g, "/"))
        expect(hits).toEqual(["lib/nav/nav-frame.ts"])
    })

    it("the pill's glass: 12 dp sides, 8 dp over the safe bottom, 62 dp high, radius 31; shrunk to a 48 dp capsule", () => {
        expect(navPillGlass(24, 384)).toEqual([12, 32, 62, 31])
        expect(NAV_PILL.radius * 2).toBe(NAV_PILL.height)
        expect(NAV_PILL.height * NAV_PILL_COMPACT_SCALE).toBe(48)
    })
})

describe("navShrinkStep", () => {
    it("shrinks after 40 dp down from the lowest point", () => {
        expect(run([10, 39]).map(s => s.compact)).toEqual([false, false])
        expect(run([20, 40]).map(s => s.compact)).toEqual([false, true])
        // open again at 284: the next shrink counts from there (or from a lower point)
        expect(run([50, 300, 284, 323]).map(s => s.compact)).toEqual([true, true, false, false])
        expect(run([50, 300, 284, 270, 310]).map(s => s.compact)).toEqual([true, true, false, false, true])
    })

    it("grows after 16 dp up from the highest point, and always at the top", () => {
        expect(run([50, 300, 290, 285]).map(s => s.compact)).toEqual([true, true, true, true])
        expect(run([50, 300, 284]).at(-1)?.compact).toBe(false)
        expect(run([50, 60, 0]).at(-1)).toEqual({ compact: false, anchor: 0 })
    })
})

// S22 in dp: 384 wide upright, about 854 across in landscape
const S22_UP = 384
const S22_ACROSS = 854

describe("the pill's frame", () => {
    it("keeps 12 dp from the sides upright and centres at most 480 dp in landscape", () => {
        expect(navPillFrame(S22_UP)).toEqual({ left: 12, width: 360 })
        expect(navPillFrame(S22_ACROSS)).toEqual({ left: 187, width: NAV_PILL_MAX_WIDTH })
        // the liquid glass draws the same frame: its side is the pill's left edge
        expect(navPillGlass(0, S22_ACROSS)).toEqual([187, NAV_PILL.gap, NAV_PILL.height, NAV_PILL.radius])
        expect(navPillFrame(10).width).toBe(0)
    })
})

describe("the pill's overflow rule", () => {
    const labels = (language: "en" | "de" | "ja", count = 5) => DEFAULT_NAV_ITEMS.slice(0, count).map(item => navItemTabLabel(item, language))

    it("shows every label with the default five entries upright and in landscape", () => {
        for (const language of ["en", "de", "ja"] as const) {
            expect(navPillLabels(labels(language), 0, navPillFrame(S22_UP).width)).toEqual([true, true, true, true, true])
            expect(navPillLabels(labels(language), 0, navPillFrame(S22_ACROSS).width).every(Boolean)).toBe(true)
        }
    })

    it("keeps only the active label from six entries on", () => {
        const six = [...labels("en"), "History"]
        expect(navPillLabels(six, 2, 360)).toEqual([false, false, true, false, false, false])
        expect(navPillLabels([...six, "Updates"], 6, 360)).toEqual([false, false, false, false, false, false, true])
    })

    it("keeps only the active label when one label does not fit, and none when nothing is lit", () => {
        const long = ["Startseite", "Meine Listen", "Entdecken", "Herunterladungen", "Mehr"]
        expect(navPillLabels(long, 1, 300)).toEqual([false, true, false, false, false])
        expect(navPillLabels(long, -1, 300)).toEqual([false, false, false, false, false])
        // the same labels fit the landscape pill
        expect(navPillLabels(long, 1, navPillFrame(S22_ACROSS).width).every(Boolean)).toBe(true)
    })

    it("measures wide scripts wider than Latin", () => {
        expect(navLabelWidth("ホーム")).toBeGreaterThan(navLabelWidth("Home"))
        expect(navLabelWidth("Home")).toBeGreaterThan(20)
        expect(navLabelWidth("Home")).toBeLessThan(34)
    })
})

describe("the tour's anchors in the New layout", () => {
    const nav = readFileSync(resolve(__dirname, "../../components/navigation/app-navigation.tsx"), "utf8")
    const sheet = readFileSync(resolve(__dirname, "../../components/navigation/more-sheet.tsx"), "utf8")
    const tutorial = readFileSync(resolve(__dirname, "../../main/_features/tour/mobile-tutorial.tsx"), "utf8")
    const entry = nav.slice(nav.indexOf("function NavEntry("), nav.indexOf("const wrapPill"))
    const rail = nav.slice(nav.indexOf("export function NavRail("), nav.indexOf("function MenuRow("))

    it("the tour opens the marketplace itself instead of walking More", () => {
        expect(tutorial).toContain('router.navigate("/extensions?tab=marketplace" as Href)')
        expect(tutorial).not.toContain("TOUR_TARGETS.menu")
    })

    it("More never leaves the bar, so the pill and the rail always hold the anchor", () => {
        expect(DEFAULT_NAV_ITEMS.filter(item => item.isMenu && item.placement === "nav")).toHaveLength(1)
        expect(moveToMenu(DEFAULT_NAV_ITEMS, "menu")).toEqual({ refused: "fixed" })
    })

    it("the entry itself carries the anchor, also with its label hidden by the overflow rule", () => {
        expect(entry).toContain("useTourTarget(item.isMenu ? TOUR_TARGETS.menu : null)")
        expect(entry.indexOf("ref={tourRef}")).toBeGreaterThan(-1)
        expect(entry.indexOf("ref={tourRef}")).toBeLessThan(entry.indexOf("{showLabel &&"))
        expect(entry).toContain("pressTourTarget(TOUR_TARGETS.menu)")
    })

    it("the floating rail renders the same entries as the Classic rail", () => {
        expect(rail.match(/<NavEntry/g)).toHaveLength(1)
        expect(rail.match(/\{entries\}/g)).toHaveLength(2)
        expect(NAV_RAIL_FLOAT).toEqual({ inset: 8, radius: 24, capsuleInset: 6 })
    })

    it("the New More sheet keeps the Extensions anchor", () => {
        expect(sheet).toContain("TOUR_TARGETS.menuExtensions")
        expect(sheet).toContain("pressTourTarget(tourTarget)")
    })
})

import { navShrinkOpenAt as openAt, navShrinkStep as step } from "@/lib/nav/nav-pill"

describe("R17 (Stresstest 7): a page coming to the front", () => {
    it("opens the pill where the page stands", () => {
        expect(openAt(800)).toEqual({ compact: false, anchor: 800 })
        expect(openAt(-20)).toEqual({ compact: false, anchor: 0 })
    })
    it("does not shrink on the first small scroll after coming back scrolled down", () => {
        expect(step(openAt(800), 806).compact).toBe(false)
    })
})

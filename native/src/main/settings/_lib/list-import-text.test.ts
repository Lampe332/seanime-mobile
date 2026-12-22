import { describe, expect, it } from "vitest"
import type { ImportPlan } from "@/core/list-import/plan"
import { changeText, importResultText, notFoundList, planCounts, skippedText, statusText } from "./list-import-text"

const en = (english: string) => english
const de = (_: string, german: string) => german

describe("list import texts", () => {
    it("names statuses by list kind", () => {
        expect(statusText(en, "ANIME", "CURRENT")).toBe("Watching")
        expect(statusText(en, "MANGA", "CURRENT")).toBe("Reading")
        expect(statusText(de, "ANIME", "COMPLETED")).toBe("Abgeschlossen")
        expect(statusText(en, "ANIME", null)).toBe("Not on the list")
    })

    it("says what changes for a title on the list", () => {
        expect(changeText(en, "ANIME", [
            { field: "progress", from: 3, to: 12 },
            { field: "status", from: "CURRENT", to: "COMPLETED" },
        ])).toBe("Progress 3 → 12, Watching → Completed")
        expect(changeText(en, "ANIME", [{ field: "score", from: 0, to: 85 }])).toBe("Score – → 8.5")
        expect(changeText(en, "MANGA", [{ field: "startedAt", from: null, to: { year: 2024, month: 3, day: 9 } }])).toBe("Started – → 2024-03-09")
        expect(changeText(en, "ANIME", [])).toBe("No change")
    })

    it("marks a new title and shows only its target status", () => {
        expect(changeText(de, "MANGA", [
            { field: "status", from: null, to: "CURRENT" },
            { field: "progress", from: 0, to: 40 },
        ], true)).toBe("Neu, Lese ich, Kapitel 0 → 40")
    })

    it("counts the plan's groups", () => {
        const plan = { kind: "ANIME", matched: [{}, {}], uncertain: [{}], notFound: [{ malId: 1, title: "x" }], unchanged: [] } as unknown as ImportPlan
        expect(planCounts(en, plan)).toBe("2 new or updated, 1 unsure, 1 not found, 0 unchanged")
    })

    it("lists not-found titles for copying", () => {
        expect(notFoundList([{ malId: 5, title: "Cowboy Bebop: Tengoku no Tobira" }, { malId: 99999999, title: "" }]))
            .toBe("Cowboy Bebop: Tengoku no Tobira (MAL 5)\n? (MAL 99999999)")
    })

    it("names the titles still waiting to be sent apart from the imported ones", () => {
        expect(importResultText(en, { applied: 3, waiting: 0, aborted: false })).toBe("3 titles imported.")
        expect(importResultText(en, { applied: 2, waiting: 5, aborted: false })).toBe("2 titles imported. 5 waiting to be sent.")
        expect(importResultText(de, { applied: 0, waiting: 4, aborted: true })).toBe("Nach 4 Titeln abgebrochen. 4 noch nicht gesendet.")
    })

    it("says that nothing was imported instead of counting to 0", () => {
        const none = { applied: 0, waiting: 0, aborted: true }
        expect(importResultText(en, none)).toBe("Stopped before any title was imported.")
        expect(importResultText(en, none, 0)).toBe("The import failed before any title was imported. Try again.")
        expect(importResultText(de, none, 0)).toBe("Der Import ist fehlgeschlagen, bevor ein Titel importiert wurde. Versuch es noch einmal.")
    })

    it("names how far an import came that failed on the way", () => {
        expect(importResultText(en, { applied: 0, waiting: 0, aborted: true }, 7)).toBe("The import failed after 7 titles. Titles already imported stay in your list.")
    })

    it("names the file's entries without a MAL number, only when there are some", () => {
        expect(skippedText(en, 0)).toBeNull()
        expect(skippedText(en, 1)).toBe("1 entry without a MAL number is skipped.")
        expect(skippedText(de, 3)).toBe("3 Einträge ohne MAL-Nummer werden übersprungen.")
    })
})

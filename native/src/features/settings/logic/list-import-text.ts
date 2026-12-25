// geschrieben nach: Auftrag Listen-Import (Blatt unter Einstellungen › Konto) und core/list-import/plan.ts (FieldChange)

import type { ListKind } from "@/core/anilist/store"
import type { FuzzyDate } from "@/core/mal/mapping"
import type { ApplyResult } from "@/core/list-import/apply"
import type { FieldChange, ImportPlan } from "@/core/list-import/plan"
import { plural, type Translate } from "@/lib/language/app-language"

/*
 * The words of the list import sheet: one line per title saying what changes ("Progress 3 → 12, Watching → Completed"),
 * the counts of the preview and the not-found titles as text to copy.
 */

export function statusText(t: Translate, kind: ListKind, status: string | null): string {
    const manga = kind === "MANGA"
    switch (status) {
        case "CURRENT": return manga ? t("Reading", "Lese ich") : t("Watching", "Schaue ich")
        case "PLANNING": return t("Planning", "Geplant")
        case "COMPLETED": return t("Completed", "Abgeschlossen")
        case "DROPPED": return t("Dropped", "Abgebrochen")
        case "PAUSED": return t("Paused", "Pausiert")
        case "REPEATING": return manga ? t("Rereading", "Lese erneut") : t("Rewatching", "Schaue erneut")
        default: return t("Not on the list", "Nicht auf der Liste")
    }
}

function dateText(value: unknown): string {
    const date = value as FuzzyDate | null
    if (!date?.year) return "–"
    const pad = (n: number) => String(n).padStart(2, "0")
    return [date.year, date.month ? pad(date.month) : null, date.month && date.day ? pad(date.day) : null].filter(Boolean).join("-")
}

function scoreText(value: unknown): string {
    return typeof value === "number" && value > 0 ? String(value / 10) : "–"
}

/** "Progress 3 → 12, Watching → Completed"; a new title starts with "New" */
export function changeText(t: Translate, kind: ListKind, changes: readonly FieldChange[], isNew = false): string {
    const parts = changes.map(({ field, from, to }) => {
        switch (field) {
            case "status": return isNew ? statusText(t, kind, to as string | null) : `${statusText(t, kind, from as string | null)} → ${statusText(t, kind, to as string | null)}`
            case "progress": return `${kind === "MANGA" ? t("Chapters", "Kapitel") : t("Progress", "Fortschritt")} ${from ?? 0} → ${to ?? 0}`
            case "score": return `${t("Score", "Bewertung")} ${scoreText(from)} → ${scoreText(to)}`
            case "repeat": return `${kind === "MANGA" ? t("Rereads", "Erneut gelesen") : t("Rewatches", "Erneut geschaut")} ${from ?? 0} → ${to ?? 0}`
            case "startedAt": return `${t("Started", "Begonnen")} ${dateText(from)} → ${dateText(to)}`
            case "completedAt": return `${t("Finished", "Beendet")} ${dateText(from)} → ${dateText(to)}`
        }
        return ""
    }).filter(Boolean)
    if (isNew) parts.unshift(t("New", "Neu"))
    return parts.join(", ") || t("No change", "Keine Änderung")
}

/** "4 new or updated, 1 unsure, 1 not found, 0 unchanged" */
export function planCounts(t: Translate, plan: ImportPlan): string {
    return t(`${plan.matched.length} new or updated, ${plan.uncertain.length} unsure, ${plan.notFound.length} not found, ${plan.unchanged.length} unchanged`,
        `${plan.matched.length} neu oder geändert, ${plan.uncertain.length} unsicher, ${plan.notFound.length} nicht gefunden, ${plan.unchanged.length} unverändert`)
}

/** The file's entries that name no MAL number (ImportFile.skipped), or null without any */
export function skippedText(t: Translate, skipped: number): string | null {
    if (skipped <= 0) return null
    return plural(t, skipped, ["1 entry without a MAL number is skipped.", "{0} entries without a MAL number are skipped."],
        ["1 Eintrag ohne MAL-Nummer wird übersprungen.", "{0} Einträge ohne MAL-Nummer werden übersprungen."])
}

/** The titles nobody found, one per line with their MAL number, to paste elsewhere */
export function notFoundList(titles: readonly { malId: number, title: string }[]): string {
    return titles.map(({ malId, title }) => `${title || "?"} (MAL ${malId})`).join("\n")
}


/**
 * The import's outcome: titles written, and those kept in the queue until the list service answers again. `failedAfter`:
 * the import itself failed after so many titles (not a stop by the user).
 */
export function importResultText(t: Translate, result: Pick<ApplyResult, "applied" | "waiting" | "aborted">, failedAfter?: number): string {
    if (failedAfter === 0) return t("The import failed before any title was imported. Try again.", "Der Import ist fehlgeschlagen, bevor ein Titel importiert wurde. Versuch es noch einmal.")
    if (failedAfter !== undefined) return plural(t, failedAfter, ["The import failed after 1 title. Titles already imported stay in your list.", "The import failed after {0} titles. Titles already imported stay in your list."],
        ["Der Import ist nach 1 Titel fehlgeschlagen. Schon importierte Titel bleiben in deiner Liste.", "Der Import ist nach {0} Titeln fehlgeschlagen. Schon importierte Titel bleiben in deiner Liste."])
    if (result.aborted && result.applied + result.waiting === 0) return t("Stopped before any title was imported.", "Abgebrochen, bevor ein Titel importiert wurde.")
    const head = result.aborted ? t(`Stopped after ${result.applied + result.waiting} titles.`, `Nach ${result.applied + result.waiting} Titeln abgebrochen.`)
        : t(`${result.applied} titles imported.`, `${result.applied} Titel importiert.`)
    if (result.waiting === 0) return head
    return `${head} ${t(`${result.waiting} waiting to be sent.`, `${result.waiting} noch nicht gesendet.`)}`
}

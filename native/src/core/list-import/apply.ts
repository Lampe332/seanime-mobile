// geschrieben nach: Auftrag Listen-Import (Regeln für vorhandene Einträge), mal/ids.ts (MAL-Nummern auf AniList), anilist/changes.ts (Warteschlange); kein Server-Quelltext

import { saveImportedEntry } from "../anilist/changes"
import type { CoreEnvironment } from "../registry"
import type { ImportPlan, PlanEntry } from "./plan"

/*
 * Applying an import plan through the change queue (anilist/changes.ts), title by title, to the active account: AniList,
 * MyAnimeList while it is the list service, or the core's own lists for the local account. A change AniList cannot take
 * now waits in the queue like any other. Uncertain titles go along only when the user accepted them.
 */

export type ImportProgress = { done: number, total: number, entry: PlanEntry }
export type ApplyOptions = {
    /** MAL numbers of uncertain titles the user accepted */
    acceptUncertain?: readonly number[]
    onProgress?: (progress: ImportProgress) => void
    signal?: AbortSignal
}
/** `applied`: written now; `waiting`: kept in the queue until the list service can be reached */
export type ApplyResult = { applied: number, waiting: number, failed: { entry: PlanEntry, message: string }[], aborted: boolean }

/** The titles a plan would write with these options, in order */
export function entriesToApply(plan: ImportPlan, acceptUncertain: readonly number[] = []): PlanEntry[] {
    const accepted = new Set(acceptUncertain)
    return [...plan.matched, ...plan.uncertain.filter(entry => accepted.has(entry.malId))]
}

export async function applyImport(environment: CoreEnvironment, plan: ImportPlan, options: ApplyOptions = {}): Promise<ApplyResult> {
    const entries = entriesToApply(plan, options.acceptUncertain)
    const result: ApplyResult = { applied: 0, waiting: 0, failed: [], aborted: false }
    let done = 0
    for (const entry of entries) {
        if (options.signal?.aborted) {
            result.aborted = true
            break
        }
        try {
            if (await saveImportedEntry(environment, plan.kind, entry.anilistId, entry.fields) === "waiting") result.waiting++
            else result.applied++
        }
        catch (error) {
            result.failed.push({ entry, message: error instanceof Error ? error.message : String(error) })
        }
        done++
        options.onProgress?.({ done, total: entries.length, entry })
    }
    return result
}

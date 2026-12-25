// geschrieben nach: Auftrag Listen-Import und Hochladen der lokalen Listen (Regeln für vorhandene Einträge); kein Server-Quelltext

import type { EntryFields } from "../anilist/change-fields"
import type { FuzzyDate } from "../mal/mapping"

/*
 * What a list from elsewhere (an import, the local account's lists) may change on an entry that is already there. It
 * only ever adds:
 * - the progress only rises, and never on a rewatch (there it counts the current round);
 * - the status only moves forward: PLANNING < PAUSED/DROPPED < CURRENT < COMPLETED (a rewatch counts as completed),
 *   and becomes REPEATING only for a title not in the list yet;
 * - score, number of rewatches and dates only fill what is empty.
 * Nothing is ever set to 0 or taken away.
 */

export type EntryState = { status: string | null, progress: number, score: number, repeat: number, startedAt: FuzzyDate | null, completedAt: FuzzyDate | null }

const RANK: Record<string, number> = { PLANNING: 0, PAUSED: 1, DROPPED: 1, CURRENT: 2, COMPLETED: 3, REPEATING: 3 }

const whole = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)

function dateOf(value: unknown): FuzzyDate | null {
    const { year, month, day } = (typeof value === "object" && value !== null ? value : {}) as FuzzyDate
    if (typeof year !== "number" || year <= 0) return null
    return { year, month: typeof month === "number" ? month : null, day: typeof day === "number" ? day : null }
}

/** An entry of the core's lists in the plan's terms */
export function stateOf(entry: Record<string, unknown>): EntryState {
    return {
        status: typeof entry.status === "string" ? entry.status : null,
        progress: whole(entry.progress),
        score: whole(entry.score),
        repeat: whole(entry.repeat),
        startedAt: dateOf(entry.startedAt),
        completedAt: dateOf(entry.completedAt),
    }
}

/** What of `offer` is to be set, by the rules above; `before` null: the title has no entry */
export function better(offer: EntryFields, before: EntryState | null): EntryFields {
    const { status, progress, score, repeat, startedAt, completedAt } = stateOf(offer)
    const fields: EntryFields = {}
    if (!before) fields.status = status ?? (progress > 0 ? "CURRENT" : "PLANNING")
    else {
        const forward = status === "REPEATING" ? "CURRENT" : status
        if (forward && (before.status === null || (RANK[forward] ?? 0) > (RANK[before.status] ?? 0))) fields.status = forward
    }
    if (progress > (before?.progress ?? 0) && before?.status !== "REPEATING") fields.progress = progress
    if (score > 0 && !before?.score) fields.score = score
    if (repeat > 0 && !before?.repeat) fields.repeat = repeat
    if (startedAt && !before?.startedAt) fields.startedAt = offer.startedAt
    if (completedAt && !before?.completedAt) fields.completedAt = offer.completedAt
    return fields
}

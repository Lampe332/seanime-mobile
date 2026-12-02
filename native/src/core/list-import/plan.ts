// geschrieben nach: Auftrag Listen-Import (Regeln für vorhandene Einträge), mal/ids.ts (MAL-Nummern auf AniList), anilist/changes.ts (Warteschlange); kein Server-Quelltext

import { type EntryFields, localCollection, withoutAnilistAccount } from "../anilist/changes"
import { type ListKind, storedCollection, storedEntry } from "../anilist/store"
import { type FuzzyDate, scoreFromMal } from "../mal/mapping"
import type { CoreEnvironment } from "../registry"
import { type ImportMatch, matchImport } from "./match"
import { type ImportItem, ListImportError } from "./read"

/*
 * What an import would change in the list, title by title, before anything is written. With an entry already there:
 * - the higher progress (and number of rewatches) wins;
 * - the status only moves forward: PLANNING < PAUSED/DROPPED < CURRENT < COMPLETED (a rewatch counts as completed),
 *   so a completed title never becomes current again;
 * - Shikimori's "Rewatching" is REPEATING only for a title not in the list yet;
 * - the user's own score stays; the file's (MAL 0 to 10, as the core's 0 to 100 like mal/mapping.ts) only fills an empty one;
 * - a date is set only where the entry has none.
 */

type Json = Record<string, unknown>

export type EntryState = { status: string | null, progress: number, score: number, repeat: number, startedAt: FuzzyDate | null, completedAt: FuzzyDate | null }
export type FieldChange = { field: keyof EntryState, from: unknown, to: unknown }
export type PlanEntry = {
    malId: number
    title: string
    anilistId: number
    /** AniList's title of the number found */
    anilistTitle: string | null
    before: EntryState | null
    after: EntryState
    changes: FieldChange[]
    /** What goes into the queue (anilist/changes.ts) */
    fields: EntryFields
}
export type ImportPlan = {
    kind: ListKind
    matched: PlanEntry[]
    /** Found, but AniList's title does not match the file's: applied only when the user accepts it */
    uncertain: PlanEntry[]
    notFound: { malId: number, title: string }[]
    unchanged: PlanEntry[]
}

export const LIST_NOT_READ = "Your list is not loaded on this device yet. Open it once, then import again."

const RANK: Record<string, number> = { PLANNING: 0, PAUSED: 1, DROPPED: 1, CURRENT: 2, COMPLETED: 3, REPEATING: 3 }

const whole = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)

function dateOf(value: unknown): FuzzyDate | null {
    const { year, month, day } = (typeof value === "object" && value !== null ? value : {}) as FuzzyDate
    if (typeof year !== "number" || year <= 0) return null
    return { year, month: typeof month === "number" ? month : null, day: typeof day === "number" ? day : null }
}

/** An entry of the core's lists in the plan's terms */
export function stateOf(entry: Json): EntryState {
    return {
        status: typeof entry.status === "string" ? entry.status : null,
        progress: whole(entry.progress),
        score: whole(entry.score),
        repeat: whole(entry.repeat),
        startedAt: dateOf(entry.startedAt),
        completedAt: dateOf(entry.completedAt),
    }
}

function anilistTitleOf(media: Json | null): string | null {
    const title = (media?.title ?? {}) as Json
    const name = title.userPreferred ?? title.romaji ?? title.english ?? title.native
    return typeof name === "string" ? name : null
}

/** The fields to set for one title, by the rules above */
export function fieldsFor(item: ImportItem, before: EntryState | null): EntryFields {
    const fields: EntryFields = {}
    const score = item.score > 0 ? scoreFromMal(item.score) : 0
    if (!before) {
        fields.status = item.rewatching ? "REPEATING" : item.status ?? (item.progress > 0 ? "CURRENT" : "PLANNING")
        if (item.progress > 0) fields.progress = item.progress
        if (score > 0) fields.score = score
        if (item.repeat > 0) fields.repeat = item.repeat
        if (item.startedAt) fields.startedAt = item.startedAt
        if (item.completedAt) fields.completedAt = item.completedAt
        return fields
    }
    const status = item.status ?? (item.rewatching ? "CURRENT" : null)
    if (status && (before.status === null || RANK[status] > (RANK[before.status] ?? 0))) fields.status = status
    if (item.progress > before.progress) fields.progress = item.progress
    if (score > 0 && before.score === 0) fields.score = score
    if (item.repeat > before.repeat) fields.repeat = item.repeat
    if (item.startedAt && !before.startedAt) fields.startedAt = item.startedAt
    if (item.completedAt && !before.completedAt) fields.completedAt = item.completedAt
    return fields
}

function entryOf(match: ImportMatch, current: Json | null): PlanEntry {
    const before = current ? stateOf(current) : null
    const fields = fieldsFor(match.item, before)
    const base: EntryState = before ?? { status: null, progress: 0, score: 0, repeat: 0, startedAt: null, completedAt: null }
    const after: EntryState = { ...base, ...fields } as EntryState
    const changes = (Object.keys(fields) as (keyof EntryState)[]).map(field => ({ field, from: before ? before[field] : null, to: after[field] }))
    return { malId: match.item.malId, title: match.item.title, anilistId: match.anilistId as number, anilistTitle: anilistTitleOf(match.media), before, after, changes, fields }
}

/** The plan for matched titles against the entries there (`entryOf`: the list's entry of an AniList number, or null) */
export function planImport(kind: ListKind, matches: readonly ImportMatch[], existing: (anilistId: number) => Json | null): ImportPlan {
    const plan: ImportPlan = { kind, matched: [], uncertain: [], notFound: [], unchanged: [] }
    const seen = new Set<number>()
    for (const match of matches) {
        if (match.anilistId === null) {
            plan.notFound.push({ malId: match.item.malId, title: match.item.title })
            continue
        }
        // two lines of the file for one AniList title: the first one counts
        if (seen.has(match.anilistId)) continue
        seen.add(match.anilistId)
        const entry = entryOf(match, existing(match.anilistId))
        if (entry.changes.length === 0) plan.unchanged.push(entry)
        else if (match.uncertain) plan.uncertain.push(entry)
        else plan.matched.push(entry)
    }
    return plan
}

/**
 * Matches the file's titles and plans them against the active account's list as the core holds it (with the changes
 * still waiting on top). An account's list never read on this device cannot be planned against: ListImportError.
 */
export async function buildImportPlan(environment: CoreEnvironment, kind: ListKind, items: readonly ImportItem[]): Promise<ImportPlan> {
    const database = await environment.database()
    if (await withoutAnilistAccount(environment)) await localCollection(database, kind, environment.now())
    else if (!(await storedCollection(database, kind))) throw new ListImportError(LIST_NOT_READ)
    const matches = await matchImport(environment, kind, items)
    const entries = new Map<number, Json | null>()
    for (const match of matches) {
        if (match.anilistId !== null && !entries.has(match.anilistId)) entries.set(match.anilistId, await storedEntry(database, kind, match.anilistId))
    }
    return planImport(kind, matches, id => entries.get(id) ?? null)
}

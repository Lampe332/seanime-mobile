// geschrieben nach: Aufzeichnung api-anilist-schreibend vom 13.11.2026 (welcher Status nach einem Fortschritt steht) und der öffentlichen AniList-Doku (SaveMediaListEntry, FuzzyDateInput); kein Server-Quelltext

import { anilistChanges } from "../database/schema"
import { better, stateOf } from "../list-import/better"
import { type ListKind, withoutEmpty } from "./store"
import type { Json } from "../values"

type FuzzyDate = { year?: number | null, month?: number | null, day?: number | null }

/** What a change sets on the entry. A date that is null is taken away. */
export type Fields = { status?: string, score?: number, progress?: number, repeat?: number, startedAt?: FuzzyDate | null, completedAt?: FuzzyDate | null }

export type Change = {
    fields: Fields
    /** The status follows from the progress (an episode was marked as watched); nobody chose it */
    statusByProgress?: boolean
    /** The entry was removed before and that is not sent yet: AniList's entry goes first */
    afterDelete?: boolean
    /** Only the app itself wrote it (the player's progress): never the user's wish to go back */
    auto?: boolean
    /** What an import or the local lists bring: set only where it is better than the entry the service has */
    offer?: Fields
    /** The entry's progress before the first unsent change, null: there was no entry */
    base: { progress: number } | null
}

export type Row = typeof anilistChanges.$inferSelect

export const STATUSES = ["CURRENT", "PLANNING", "COMPLETED", "DROPPED", "PAUSED", "REPEATING"]

export const dateFields = "{ year month day }"

export function record(value: unknown): Json {
    return typeof value === "object" && value !== null ? value as Json : {}
}

export function wholeNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value)
}

export function dateOf(value: unknown): FuzzyDate | null {
    const { year, month, day } = record(value) as FuzzyDate
    if (!wholeNumber(year)) return null
    return { year, month: wholeNumber(month) ? month : null, day: wholeNumber(day) ? day : null }
}

/** What a change sets on the entry `there` is: its own fields, and of an offer what is better */
export function fieldsOn(there: Json | null, change: Pick<Change, "fields" | "offer">): Fields {
    const { fields, offer } = change
    if (!offer) return { ...fields }
    const before = there || Object.keys(fields).length > 0 ? stateOf({ ...there, ...fields }) : null
    return { ...fields, ...better(offer, before) }
}

export const hasOwnFields = (change: Change) => Object.keys(change.fields).length > 0
export const isOffer = (row: Row) => row.action === "save" && !!(row.change as Change).offer && !hasOwnFields(row.change as Change)

function today(now: number): FuzzyDate {
    const date = new Date(now)
    return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }
}

export const kindOf = (type: unknown): ListKind => (type === "manga" ? "MANGA" : "ANIME")

/**
 * The entry as it will stand once AniList took the change, as far as that can be known without asking: the fields set,
 * and the two dates AniList fills in by itself (recorded: a first progress starts the entry today, reaching the end
 * completes it today; an edit sets or clears both dates itself). `fillDates` false (a list import to the local account):
 * only the dates the change brings.
 */
export function entryAfter(current: Json | null, mediaId: number, change: Pick<Change, "fields" | "statusByProgress" | "afterDelete">, now: number, fillDates = true): Json {
    const { fields } = change
    const seconds = Math.floor(now / 1000)
    const before = change.afterDelete ? null : current
    // AniList's number of a new entry is not known before it answers; until then one of the core's own, below zero
    const entry: Json = before ? { ...before } : { id: -mediaId, score: 0, progress: 0, status: "CURRENT", repeat: 0, private: false, startedAt: {}, completedAt: {}, updatedAt: seconds, createdAt: seconds }
    if (fields.status !== undefined) entry.status = fields.status
    if (fields.score !== undefined) entry.score = fields.score
    if (fields.progress !== undefined) entry.progress = fields.progress
    if (fields.repeat !== undefined) entry.repeat = fields.repeat
    if ("startedAt" in fields) entry.startedAt = fields.startedAt ?? {}
    else if (fillDates && !before && change.statusByProgress && entry.status === "CURRENT") entry.startedAt = today(now)
    if ("completedAt" in fields) entry.completedAt = fields.completedAt ?? {}
    else if (fillDates && entry.status === "COMPLETED" && before?.status !== "COMPLETED" && !wholeNumber(record(entry.completedAt).year)) entry.completedAt = today(now)
    entry.updatedAt = seconds
    return withoutEmpty(entry) as Json
}

/** A date of an entry as the server's page of a title carries it (recorded: "2026-11-01T00:00:00Z") */
function dayText(value: unknown): string | undefined {
    const { year, month, day } = record(value) as FuzzyDate
    if (!wholeNumber(year)) return undefined
    const two = (part: number | null | undefined) => String(part || 1).padStart(2, "0")
    return `${String(year).padStart(4, "0")}-${two(month)}-${two(day)}T00:00:00Z`
}

/** A list entry as an anime page carries it (recorded form: no field for 0 or for no date) */
export function listDataOf(entry: Json): Json {
    const listData = {
        progress: entry.progress || undefined,
        score: entry.score || undefined,
        status: entry.status,
        repeat: entry.repeat || undefined,
        startedAt: dayText(entry.startedAt),
        completedAt: dayText(entry.completedAt),
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
    }
    return JSON.parse(JSON.stringify(listData)) as Json
}

/**
 * The dates AniList fills in on a status change, for the local account (nobody else does it there): a change to
 * COMPLETED without a completion date completes it today, a change to CURRENT without a start date starts it today.
 * A date the entry has or the change brings is never replaced.
 */
export function localEntryDates(current: Json | null, fields: Fields, now: number): Fields {
    const before = current?.status
    const status = fields.status ?? before
    if (status === before) return fields
    const hasDate = (field: "startedAt" | "completedAt") => !!dateOf(fields[field]) || !!dateOf(current?.[field])
    if (status === "COMPLETED" && !hasDate("completedAt")) return { ...fields, completedAt: today(now) }
    if (status === "CURRENT" && !hasDate("startedAt")) return { ...fields, startedAt: today(now) }
    return fields
}

/** The fields a change may set (list-import/apply.ts) */
export type EntryFields = Fields

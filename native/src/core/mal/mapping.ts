// geschrieben nach: Bauplan MAL Teil A (Stück S2, Abschnitt 4 „Abbildungsregeln"), der öffentlichen MyAnimeList-API-v2-Doku (myanimelist.net/apiconfig/references/api/v2: animelist, mangalist, my_list_status) und den aufgezeichneten AniList-Antworten (anilist.recorded.json: Form der Einträge und Listen); kein Server-Quelltext

import type { ListCollection, ListKind } from "../anilist/store"
import type { Json } from "../values"

/*
 * How MyAnimeList's list entries and AniList's stand for each other. Pure: no network, no database.
 *
 * - Status: one MAL status per AniList status; REPEATING is MAL's `is_rewatching` / `is_rereading` beside `completed`.
 *   Read, the flag wins over the status beside it.
 * - Score: the core counts 0 to 100 (POINT_100), MAL 0 to 10 in whole steps, 0 is no score.
 * - Progress: episodes, or chapters and volumes. What is sent is cut to MAL's total when that is known (0 is unknown).
 * - Dates: MAL's `YYYY-MM-DD` (or `YYYY`, `YYYY-MM`) and AniList's `{ year, month, day }`, missing parts left out;
 *   an empty date is `{}` on AniList's side and an empty field on MAL's.
 * - The form sent to MAL carries only what the change sets, never comments, tags, priority or rewatch_value.
 */

export type FuzzyDate = { year?: number | null, month?: number | null, day?: number | null }

/** One element of `data[]` in `/users/@me/animelist` or `/users/@me/mangalist` */
export type MalListItem = {
    node: { id: number, title?: string, num_episodes?: number, num_chapters?: number, num_volumes?: number, [field: string]: unknown }
    list_status?: MalListStatus
}

export type MalListStatus = {
    status?: string
    score?: number
    num_episodes_watched?: number
    num_chapters_read?: number
    num_volumes_read?: number
    is_rewatching?: boolean
    is_rereading?: boolean
    num_times_rewatched?: number
    num_times_reread?: number
    start_date?: string
    finish_date?: string
    updated_at?: string
    [field: string]: unknown
}

/** An entry of the lists without its title, in the form of `content` in `anilist_list_entries` */
export type ListEntryContent = {
    id: number
    status: string
    score: number
    progress: number
    repeat: number
    private: false
    startedAt: FuzzyDate
    completedAt: FuzzyDate
    updatedAt?: number
    createdAt?: number
}

/** What a change sets on an entry (changes.ts `Fields`), plus the volumes of a manga. A date that is null is taken away. */
export type MalChangeFields = {
    status?: string
    score?: number
    progress?: number
    progressVolumes?: number
    repeat?: number
    startedAt?: FuzzyDate | null
    completedAt?: FuzzyDate | null
}

/** What the core knows of the title on MAL; 0 or null is unknown */
export type MalTotals = { total?: number | null, totalVolumes?: number | null }

/** Told when an AniList title has no `idMal` and so cannot go into a MAL list */
export const NOT_ON_MAL = "This title is not on MyAnimeList"

const MAL_STATUS: Record<ListKind, Record<string, string>> = {
    ANIME: { CURRENT: "watching", PLANNING: "plan_to_watch", COMPLETED: "completed", PAUSED: "on_hold", DROPPED: "dropped" },
    MANGA: { CURRENT: "reading", PLANNING: "plan_to_read", COMPLETED: "completed", PAUSED: "on_hold", DROPPED: "dropped" },
}

/** The names AniList gives its lists (store.ts LIST_NAMES) */
const LIST_NAMES: Record<ListKind, Record<string, string>> = {
    ANIME: { CURRENT: "Watching", PLANNING: "Planning", COMPLETED: "Completed", DROPPED: "Dropped", PAUSED: "Paused", REPEATING: "Rewatching" },
    MANGA: { CURRENT: "Reading", PLANNING: "Planning", COMPLETED: "Completed", DROPPED: "Dropped", PAUSED: "Paused", REPEATING: "Rereading" },
}

/** The order of the lists as recorded (Completed, Dropped, Planning, Paused, Watching; Planning, Reading); Rewatching was not recorded */
const LIST_ORDER = ["COMPLETED", "DROPPED", "PLANNING", "PAUSED", "CURRENT", "REPEATING"]

const repeatingFlag = (kind: ListKind) => (kind === "ANIME" ? "is_rewatching" : "is_rereading")
const repeatCount = (kind: ListKind) => (kind === "ANIME" ? "num_times_rewatched" : "num_times_reread")

function count(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/** AniList's status of a MAL entry, or null for a status MAL does not document */
export function statusFromMal(listStatus: MalListStatus | undefined, kind: ListKind): string | null {
    if (!listStatus) return null
    if (listStatus[repeatingFlag(kind)] === true) return "REPEATING"
    const found = Object.entries(MAL_STATUS[kind]).find(([, mal]) => mal === listStatus.status)
    return found ? found[0] : null
}

/** MAL's status for an AniList status: REPEATING is `completed` with the flag set, every other one clears the flag */
export function statusToMal(status: string, kind: ListKind): { status: string, isRepeating: boolean } | null {
    if (status === "REPEATING") return { status: "completed", isRepeating: true }
    const mal = MAL_STATUS[kind][status]
    return mal ? { status: mal, isRepeating: false } : null
}

/** MAL's 0 to 10 as the core's 0 to 100 */
export function scoreFromMal(n: unknown): number {
    return Math.min(10, count(n)) * 10
}

/** The core's 0 to 100 as MAL's 0 to 10: 0 stays 0 (no score), anything else is at least 1 */
export function scoreToMal(points100: number): number {
    if (!Number.isFinite(points100) || points100 <= 0) return 0
    return Math.min(10, Math.max(1, Math.round(points100 / 10)))
}

/** `YYYY-MM-DD`, `YYYY-MM` or `YYYY` as `{ year, month, day }` with the missing parts left out; anything else is `{}` */
export function fuzzyFromMal(text: unknown): FuzzyDate {
    if (typeof text !== "string") return {}
    const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(text.trim())
    if (!match) return {}
    const year = Number(match[1])
    if (year <= 0) return {}
    const month = match[2] ? Number(match[2]) : 0
    if (month < 1 || month > 12) return { year }
    const day = match[3] ? Number(match[3]) : 0
    if (day < 1 || day > 31) return { year, month }
    return { year, month, day }
}

/** `{ year, month, day }` as MAL's date text; without a year it is "" (the date is cleared) */
export function dateToMal(date: FuzzyDate | null | undefined): string {
    const { year, month, day } = date ?? {}
    if (!wholeIn(year, 1, 9999)) return ""
    const yearText = String(year).padStart(4, "0")
    if (!wholeIn(month, 1, 12)) return yearText
    const monthText = `${yearText}-${String(month).padStart(2, "0")}`
    return wholeIn(day, 1, 31) ? `${monthText}-${String(day).padStart(2, "0")}` : monthText
}

function wholeIn(value: unknown, low: number, high: number): value is number {
    return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high
}

/** MAL's `updated_at` (ISO) in seconds, as AniList's `updatedAt`; null when it cannot be read */
export function secondsFromMal(iso: unknown): number | null {
    if (typeof iso !== "string" || iso === "") return null
    const time = Date.parse(iso)
    return Number.isFinite(time) ? Math.floor(time / 1000) : null
}

/** MAL's number of an AniList title (`idMal`), or null when the title is not on MAL */
export function idMalOf(media: unknown): number | null {
    const id = (media as Json | null)?.idMal
    return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null
}

/**
 * The entry of a MAL list item in AniList's form, without the title. Its number is MAL's number of the title (MAL has no
 * entry numbers). MAL keeps no creation time: `createdAt` is the time of the last change. Null for an unknown status.
 */
export function entryFromMal(item: MalListItem, kind: ListKind): ListEntryContent | null {
    const listStatus = item.list_status
    const status = statusFromMal(listStatus, kind)
    if (!listStatus || status === null || !wholeIn(item.node?.id, 1, Number.MAX_SAFE_INTEGER)) return null
    const updatedAt = secondsFromMal(listStatus.updated_at)
    const entry: ListEntryContent = {
        id: item.node.id,
        status,
        score: scoreFromMal(listStatus.score),
        progress: count(kind === "ANIME" ? listStatus.num_episodes_watched : listStatus.num_chapters_read),
        repeat: count(listStatus[repeatCount(kind)]),
        private: false,
        startedAt: fuzzyFromMal(listStatus.start_date),
        completedAt: fuzzyFromMal(listStatus.finish_date),
    }
    if (updatedAt !== null) {
        entry.updatedAt = updatedAt
        entry.createdAt = updatedAt
    }
    return entry
}

function cut(value: number, total: number | null | undefined): number {
    const whole = count(value)
    return total && total > 0 ? Math.min(whole, total) : whole
}

/**
 * The form for `PATCH /{anime|manga}/{id}/my_list_status`: only the fields the change sets. Progress is cut to MAL's
 * total when that is known; volumes go out only when the change has them. A status MAL does not know is left out.
 */
export function fieldsToMal(change: MalChangeFields, kind: ListKind, known: MalTotals): Record<string, string> {
    const form: Record<string, string> = {}
    if (change.status !== undefined) {
        const mal = statusToMal(change.status, kind)
        if (mal) {
            form.status = mal.status
            form[repeatingFlag(kind)] = String(mal.isRepeating)
        }
    }
    if (change.score !== undefined) form.score = String(scoreToMal(change.score))
    if (change.progress !== undefined) form[kind === "ANIME" ? "num_watched_episodes" : "num_chapters_read"] = String(cut(change.progress, known.total))
    if (kind === "MANGA" && change.progressVolumes !== undefined) form.num_volumes_read = String(cut(change.progressVolumes, known.totalVolumes))
    if (change.repeat !== undefined) form[repeatCount(kind)] = String(count(change.repeat))
    if ("startedAt" in change) form.start_date = dateToMal(change.startedAt)
    if ("completedAt" in change) form.finish_date = dateToMal(change.completedAt)
    return form
}

/** The name AniList gives the list of a status */
export function listNameOf(status: string, kind: ListKind): string {
    return LIST_NAMES[kind][status] ?? status
}

/**
 * Entries (with or without their titles) as a list collection: one list per status, in the recorded order, the entries
 * in the order given. A status without entries has no list, as with AniList; no entries make `{ lists: [] }`.
 */
export function groupIntoLists(entries: readonly Json[], kind: ListKind): ListCollection {
    const byStatus = new Map<string, Json[]>()
    for (const entry of entries) {
        const status = typeof entry.status === "string" ? entry.status : ""
        if (!LIST_ORDER.includes(status)) continue
        const list = byStatus.get(status)
        if (list) list.push(entry)
        else byStatus.set(status, [entry])
    }
    const lists = LIST_ORDER.filter(status => byStatus.has(status))
        .map(status => ({ status, name: listNameOf(status, kind), isCustomList: false, entries: byStatus.get(status) ?? [] }))
    return { MediaListCollection: { lists } }
}

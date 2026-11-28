// geschrieben nach: source-picker.ts (rein, ohne React) und docs: Seanime_Source_Checker_Plan.md §2, §3 (Punkt 7)
// Delivers kinds, test titles and states only. The words the screen shows are the screen's own.

import type { CheckAnswer, CheckMedia, CheckOutcome } from "@/core/extensions/manage/check"

/** What the source is for: its test titles are anime or manga */
export type CheckKind = "anime" | "manga"

export type CheckState = "idle" | "checking" | "offline" | CheckOutcome

export type CheckTone = "accent" | "warning" | "danger" | "muted"

export type CheckInput =
    | { phase: "idle" | "checking" }
    | { answer: CheckAnswer }
    | { error: unknown }
    | { offline: true }
    | { noTestTitle: true }

export type CheckView = {
    state: CheckState
    tone: CheckTone
    /** the core's answer (query, found, count, detail, ms) when there is one */
    answer: CheckAnswer | null
    /** set when no test title could be loaded (the screen says so; the state is "failed") */
    reason: "no-test-title" | null
}

/** A title of an AniList list, as far as the check reads it */
export type ListedMedia = {
    id?: number | null
    title?: { romaji?: string | null, english?: string | null } | null
    synonyms?: (string | null)[] | null
    startDate?: { year?: number | null } | null
    format?: string | null
    episodes?: number | null
    isAdult?: boolean | null
    status?: string | null
    countryOfOrigin?: string | null
}

const MOST = 3

/** The origins that stand in for "not Japanese", best first: Chinese animation, Korean or Chinese comics */
const OTHER_ORIGINS: Record<CheckKind, string[]> = { anime: ["CN"], manga: ["KR", "CN"] }

/** The kind of test titles a source of this type needs; null when it cannot be checked (plugins, custom sources) */
export function checkKindOf(type: string | null | undefined): CheckKind | null {
    if (type === "onlinestream-provider" || type === "anime-torrent-provider") return "anime"
    if (type === "manga-provider") return "manga"
    return null
}

/** The variables of the two lists to load for the test titles: the most popular finished ones, and those of another origin */
export function checkListVariables(kind: CheckKind): { main: Record<string, unknown>, other: Record<string, unknown> } {
    const main: Record<string, unknown> = { sort: ["POPULARITY_DESC"], status: ["FINISHED"], isAdult: false, perPage: 15, ...(kind === "anime" ? { format: "TV" } : {}) }
    return { main, other: { ...main, countryOfOrigin: OTHER_ORIGINS[kind][0] } }
}

function usable(item: ListedMedia | null | undefined): item is ListedMedia & { id: number } {
    if (!item || typeof item.id !== "number" || item.isAdult === true) return false
    return !!(item.title?.romaji?.trim() || item.title?.english?.trim())
}

function mediaOf(item: ListedMedia & { id: number }): CheckMedia {
    return {
        id: item.id,
        title: { romaji: item.title?.romaji ?? null, english: item.title?.english ?? null },
        synonyms: (item.synonyms ?? []).filter((name): name is string => typeof name === "string"),
        startDate: { year: item.startDate?.year ?? null },
        format: item.format ?? null,
        episodes: item.episodes ?? null,
        isAdult: false,
        status: item.status ?? null,
    }
}

/**
 * Up to 3 test titles from AniList lists, in the lists' order: two Japanese ones (a title without an origin counts as
 * one) and one of another origin, so a source about Chinese animation or Korean comics is not told "no results". When
 * the lists have no title of another origin, Japanese ones fill the place. Adult titles are never taken.
 */
export function checkQueriesOf(list: readonly (ListedMedia | null | undefined)[] | null | undefined, kind: CheckKind): CheckMedia[] {
    const seen = new Set<number>()
    const items = (list ?? []).filter(usable).filter(item => !seen.has(item.id) && !!seen.add(item.id))
    const origin = (item: ListedMedia) => (item.countryOfOrigin ?? "JP").toUpperCase()
    const japanese = items.filter(item => origin(item) === "JP")
    let other: (ListedMedia & { id: number }) | undefined
    for (const wanted of OTHER_ORIGINS[kind]) {
        other = items.find(item => origin(item) === wanted)
        if (other) break
    }
    const chosen = japanese.slice(0, other ? MOST - 1 : MOST)
    if (other) chosen.push(other)
    return chosen.map(mediaOf)
}

const TONES: Record<CheckState, CheckTone> = {
    "idle": "muted",
    "checking": "muted",
    "works": "accent",
    "partial": "warning",
    "no-results": "warning",
    "needs-setup": "warning",
    "human-check": "warning",
    "timeout": "warning",
    "offline": "warning",
    "failed": "danger",
    "not-checkable": "muted",
}

/** The state of one check, from what the screen knows: not started, running, the core's answer, an error, no network */
export function checkStateOf(input: CheckInput): CheckView {
    const view = (state: CheckState, answer: CheckAnswer | null = null, reason: CheckView["reason"] = null): CheckView => ({ state, tone: TONES[state], answer, reason })
    if ("phase" in input) return view(input.phase)
    if ("offline" in input) return view("offline")
    if ("noTestTitle" in input) return view("failed", null, "no-test-title")
    if ("error" in input) return view("failed")
    return view(input.answer.outcome, input.answer)
}

/** True while a check runs: its button shows the spinner and every other one is locked */
export function isChecking(view: Pick<CheckView, "state">): boolean {
    return view.state === "checking"
}

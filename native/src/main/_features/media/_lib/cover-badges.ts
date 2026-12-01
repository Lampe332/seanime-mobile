import { localStore } from "@/lib/storage"
import React from "react"

/*
 * What the cover cards show on the picture (4.5.1, Nick): the AniList score as 0 to 10, the season number from the title
 * and whether a dub is known. Kept apart from the card so it can be tested without React Native.
 */

/** AniList's mean score (0–100) as an IMDb-style 0–10 with one decimal: 87 → "8.7" (German "8,7"); none → null */
export function coverScore(meanScore: number | null | undefined, decimalComma: boolean): string | null {
    if (!meanScore || meanScore <= 0) return null
    const text = (Math.round(meanScore) / 10).toFixed(1)
    return decimalComma ? text.replace(".", ",") : text
}

const ROMAN: Record<string, number> = { II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 }

/**
 * The season number a title names ("Season 4", "4th Season", "S4", "Part II" is not a season, a trailing "II"/"III" is),
 * else null. Season 1 is not marked: only a later season needs telling apart from the first.
 */
export function coverSeason(titles: (string | null | undefined)[]): number | null {
    for (const title of titles) {
        if (!title) continue
        const match = /\bseason\s*(\d{1,2})\b/i.exec(title)
            ?? /\b(\d{1,2})(?:st|nd|rd|th)\s+season\b/i.exec(title)
            ?? /\bS(\d{1,2})\b/.exec(title)
            ?? /\b(\d{1,2})(?:\.|\s)?\s*Staffel\b/i.exec(title)
            ?? /\bStaffel\s*(\d{1,2})\b/i.exec(title)
        if (match) {
            const n = Number(match[1])
            if (n >= 2 && n <= 40) return n
            continue
        }
        const roman = /\s(II|III|IV|V|VI|VII|VIII|IX|X)$/.exec(title.trim())
        if (roman && !/\bpart\s+\w+$/i.test(title.trim())) return ROMAN[roman[1]]
    }
    return null
}

/*
 * English dubs by MyAnimeList id: the community list of MAL-Dubs (github.com/MAL-Dubs/MAL-Dubs, AGPL-3.0), loaded at most
 * once a day and kept on the device. Nothing about the user is sent; without the list the cards only know the dubs seen
 * on anime pages (onlinestream sub/dub counts).
 */
const DUB_LIST_URL = "https://raw.githubusercontent.com/MAL-Dubs/MAL-Dubs/main/data/dubInfo.json"
const DUB_LIST_KEY = "sea-cover-dub-list"
const DAY_MS = 24 * 60 * 60 * 1000

let dubIds: Set<number> | null = null
let loading = false
const listeners = new Set<() => void>()

/** The MAL ids with an English dub from a dubInfo.json body ({ dubbed: number[] }), or null when it is not that */
export function parseDubList(body: unknown): number[] | null {
    if (!body || typeof body !== "object") return null
    const dubbed = (body as { dubbed?: unknown }).dubbed
    if (!Array.isArray(dubbed)) return null
    return dubbed.filter((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0)
}

function loadDubList() {
    if (dubIds || loading) return
    loading = true
    let fetchedAt = 0
    try {
        const kept = JSON.parse(localStore.getItem(DUB_LIST_KEY) ?? "null") as { at: number, ids: number[] } | null
        if (kept?.ids?.length) {
            dubIds = new Set(kept.ids)
            fetchedAt = kept.at
        }
    } catch {
        // a broken copy is fetched again
    }
    if (Date.now() - fetchedAt < DAY_MS) {
        loading = false
        listeners.forEach(listener => listener())
        return
    }
    void fetch(DUB_LIST_URL)
        .then(response => response.ok ? response.json() : null)
        .then(body => {
            const ids = parseDubList(body)
            if (!ids?.length) return
            dubIds = new Set(ids)
            localStore.setItem(DUB_LIST_KEY, JSON.stringify({ at: Date.now(), ids }))
        })
        .catch(() => {})
        .finally(() => {
            loading = false
            listeners.forEach(listener => listener())
        })
}

/** Whether MAL-Dubs lists an English dub for this MAL id (false while the list is not there) */
export function useEnglishDub(idMal: number | null | undefined): boolean {
    const subscribe = React.useCallback((listener: () => void) => {
        listeners.add(listener)
        loadDubList()
        return () => {
            listeners.delete(listener)
        }
    }, [])
    return React.useSyncExternalStore(subscribe, () => !!idMal && !!dubIds?.has(idMal))
}

/*
 * Which mark takes which corner of a cover (4.6.0, Nick): every corner holds at most one tab, so nothing on the cover
 * overlaps. Top left the score (the library mark in the same tab), top right the season, lower left the card's own mark
 * (new episodes, unread) in one tab with the progress, the aired episode or "Releasing" (only without progress), lower
 * right SUB/DUB. The user's own score goes to the line under the cover.
 */
export type CoverCorner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight"
export type CoverMark = "library" | "score" | "season" | "badge" | "episode" | "progress" | "status" | "audio" | "userScore"
export type CoverMarks = Partial<Record<CoverMark, boolean>>
export type CoverLayout = {
    /** each corner's one tab, as the marks it shows side by side */
    corners: Partial<Record<CoverCorner, CoverMark[]>>
    /** marks in the line under the cover */
    below: CoverMark[]
    /** marks that give way to a more telling one of the same corner ("Releasing" behind the progress) */
    dropped: CoverMark[]
}

export function coverCorners(marks: CoverMarks): CoverLayout {
    const corners: CoverLayout["corners"] = {}
    const below: CoverMark[] = []
    const dropped: CoverMark[] = []
    const topLeft = (["library", "score"] as const).filter(mark => marks[mark])
    if (topLeft.length) corners.topLeft = [...topLeft]
    if (marks.season) corners.topRight = ["season"]
    const main = (["episode", "progress", "status"] as const).find(mark => marks[mark])
    for (const mark of ["episode", "progress", "status"] as const) if (marks[mark] && mark !== main) dropped.push(mark)
    const bottomLeft: CoverMark[] = [...(marks.badge ? ["badge" as const] : []), ...(main ? [main] : [])]
    if (bottomLeft.length) corners.bottomLeft = bottomLeft
    if (marks.audio) corners.bottomRight = ["audio"]
    if (marks.userScore) below.push("userScore")
    return { corners, below, dropped }
}

/**
 * The season ani.zip's episodes name (TVDB's numbering) when the title names none: only when every regular episode names
 * the same season above 0. A film, a music video and a single OVA or special have no season.
 */
export function metadataSeason(metadata: unknown, format: string | null | undefined): number | null {
    if (format === "MOVIE" || format === "MUSIC") return null
    const episodes = metadata && typeof metadata === "object" ? (metadata as { episodes?: unknown }).episodes : null
    if (!episodes || typeof episodes !== "object") return null
    const seasons = new Set<number>()
    let regular = 0
    for (const [key, episode] of Object.entries(episodes as Record<string, unknown>)) {
        if (!/^\d+$/.test(key)) continue
        regular++
        const season = episode && typeof episode === "object" ? (episode as { seasonNumber?: unknown }).seasonNumber : null
        seasons.add(typeof season === "number" && Number.isInteger(season) ? season : 0)
    }
    if (seasons.size !== 1) return null
    if ((format === "OVA" || format === "SPECIAL") && regular < 2) return null
    const [season] = [...seasons]
    return season! > 0 && season! <= 40 ? season! : null
}

type RelationEdge = { relationType?: string | null, node?: { type?: string | null } | null } | null

/**
 * A first season by AniList's relations, when neither the title nor ani.zip names one: a series (TV, TV short or ONA)
 * with no earlier anime it follows (no PREQUEL or PARENT anime) is season 1 (Black Clover, Devils' Crest). Anything else
 * stays unknown.
 */
export function relationsSeason(format: string | null | undefined, edges: readonly RelationEdge[] | null | undefined): number | null {
    if (format !== "TV" && format !== "TV_SHORT" && format !== "ONA") return null
    if (!edges) return null
    const follows = edges.some(edge => (edge?.relationType === "PREQUEL" || edge?.relationType === "PARENT") && edge.node?.type === "ANIME")
    return follows ? null : 1
}

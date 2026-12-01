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

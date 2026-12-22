import { localStore } from "@/lib/storage"
import { formatAverageScore } from "@/lib/helpers/score"
import React from "react"

/*
 * What the cover cards show on the picture (4.5.1, Nick): the AniList score as 0 to 10, the season number from the title
 * and whether a dub is known. Kept apart from the card so it can be tested without React Native.
 */

/** AniList's mean score (0–100) as an IMDb-style 0–10 with one decimal: 87 → "8.7" (German "8,7"); none → null */
export function coverScore(meanScore: number | null | undefined, decimalComma: boolean): string | null {
    return formatAverageScore(meanScore, decimalComma)
}

const ROMAN: Record<string, number> = { II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 }
const ORDINAL_WORDS = ["second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"]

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
        const word = /\b(second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s+season\b/i.exec(title)
        if (word) return ORDINAL_WORDS.indexOf(word[1].toLowerCase()) + 2
        const act = /\bact\s+(II|III|IV|V|VI|VII|VIII|IX|X)\b/.exec(title)
        if (act) return ROMAN[act[1]]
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
 * right DUB where a dub is known. The user's own score goes to the line under the cover.
 */
export type CoverCorner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight"
export type CoverMark = "library" | "score" | "season" | "badge" | "episode" | "progress" | "status" | "dub" | "userScore"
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
    if (marks.dub) corners.bottomRight = ["dub"]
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

export type BadgeTitle = { english?: string | null, romaji?: string | null, userPreferred?: string | null } | null | undefined
export type BadgeEdge = { relationType?: string | null, node?: { id?: number | null, type?: string | null, format?: string | null } | null } | null
/** what the cover's top right tab needs of an anime: its format, its title and (when known) its AniList relations */
export type BadgeMedia = { id: number, format?: string | null, episodes?: number | null, title?: BadgeTitle, relations?: { edges?: readonly BadgeEdge[] | null } | null }
/** the prequel chain so far: the seasons counted, whether it reached the first series, else the id whose data is missing */
export type SeasonChain = { season: number, complete: boolean, missing: number | null }

const SERIES = new Set(["TV", "TV_SHORT", "ONA"])
const FORMAT_TAB: Record<string, string> = { MOVIE: "MOV", SPECIAL: "SPC", OVA: "OVA", MUSIC: "MV" }

/** A later part or cour of one season ("Stone Ocean Part 2", "Cour 2"): it shares the season of the part before it */
export function laterPart(title: BadgeTitle): boolean {
    return [title?.romaji, title?.english].some(name => {
        const match = name && /\b(?:part|cour)\s*(\d{1,2}|II|III|IV|V)\s*$|\b(\d)(?:nd|rd|th)\s+cour\s*$/i.exec(name.trim())
        if (!match) return false
        const value = match[1] ?? match[2]!
        return (ROMAN[value.toUpperCase()] ?? Number(value)) >= 2
    })
}

/** The anime this one follows (a series first, then any), null when none, undefined while its relations are unknown */
function prequelOf(media: BadgeMedia): number | null | undefined {
    const edges = media.relations?.edges
    if (!edges) return undefined
    const prequels = edges.filter(edge => edge?.relationType === "PREQUEL" && (edge.node?.type ?? "ANIME") === "ANIME" && typeof edge.node?.id === "number")
    const prequel = prequels.find(edge => SERIES.has(edge?.node?.format ?? "")) ?? prequels[0]
    return prequel?.node?.id ?? null
}

/**
 * The season by AniList's relations (4.6.0, Nick): the PREQUEL chain back to the first anime, counting only series (TV,
 * TV short, ONA) and not a later part of the same season; films, specials and OVAs in between do not count, nor does an ONA
 * of one episode before it (ONE PIECE's pilot).
 */
export function chainSeason(media: BadgeMedia, lookup: (id: number) => BadgeMedia | undefined): SeasonChain {
    let node = media, season = 0
    const seen = new Set<number>()
    for (;;) {
        const single = node !== media && node.format === "ONA" && node.episodes === 1
        if (SERIES.has(node.format ?? "") && !laterPart(node.title) && !single) season++
        seen.add(node.id)
        const prequel = prequelOf(node)
        if (prequel === undefined) return { season, complete: false, missing: node.id }
        if (prequel === null || seen.has(prequel) || seen.size > 40) return { season: Math.max(season, 1), complete: true, missing: null }
        const next = lookup(prequel)
        if (!next) return { season, complete: false, missing: prequel }
        node = next
    }
}

/**
 * The top right tab of an anime's cover, never empty: "S<n>" for a series (by the whole prequel chain, else by the title),
 * MOV, SPC, OVA and MV for the other formats, TV when AniList names no format. A chain known only in part gives no number
 * (TV): its count would grow with every anime page opened (S2, then S3).
 */
export function coverBadge(media: BadgeMedia, lookup: (id: number) => BadgeMedia | undefined): string {
    const format = media.format
    if (format && FORMAT_TAB[format]) return FORMAT_TAB[format]
    if (!format || !SERIES.has(format)) return "TV"
    const chain = chainSeason(media, lookup)
    if (chain.complete) return `S${chain.season}`
    const named = coverSeason([media.title?.english, media.title?.romaji, media.title?.userPreferred])
    return named ? `S${named}` : "TV"
}

/**
 * The top right tab of a series group (My lists, 4.6.0): the seasons of its series parts ("S1-3", one season "S2", with a
 * season in another list "S1-2+4"), else (only films, specials, OVAs) the tab of its first part; TV until the season of
 * every series part is known. `parts` by start date, as the group keeps them.
 */
export function groupBadge(parts: readonly BadgeMedia[], lookup: (id: number) => BadgeMedia | undefined): string {
    const tabs = parts.map(part => coverBadge(part, lookup))
    if (parts.some((part, i) => SERIES.has(part.format ?? "") && tabs[i] === "TV")) return "TV"
    const seasons = tabs.flatMap(tab => /^S(\d+)$/.exec(tab) ? [Number(tab.slice(1))] : [])
    if (!seasons.length) return parts.length ? coverBadge(parts[0]!, lookup) : "TV"
    const runs: [number, number][] = []
    for (const season of [...new Set(seasons)].sort((a, b) => a - b)) {
        const run = runs.at(-1)
        if (run && season === run[1] + 1) run[1] = season
        else runs.push([season, season])
    }
    return `S${runs.map(([low, high]) => low === high ? low : `${low}-${high}`).join("+")}`
}

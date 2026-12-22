/*
 * Part "home-rows" (Seanime_4.6.0_UI_Plan.md, package 10b): New draws three of Home's existing sections in their own way and
 * leaves every other one as it is. Customize Home still decides which sections show and in which order; New only changes
 * how these three look, and only when there is something to show (else the section stays as it was).
 */

export type HomeRowKind = "resume" | "airing-today" | "top-ten"

type HomeItemLike = { type: string, options?: Record<string, unknown> | null }

/** The one switch point of the part: which New row a saved Home section becomes, or null for the section as it was */
export function homeRowKind(variant: "classic" | "new", item: HomeItemLike): HomeRowKind | null {
    if (variant !== "new") return null
    switch (item.type) {
        case "anime-continue-watching":
            return "resume"
        case "library-upcoming-episodes":
            return "airing-today"
        case "anime-carousel":
            // AniList's trending order (plan decision 8): a carousel sorted that way is the Top 10
            return item.options?.sorting === "TRENDING_DESC" ? "top-ten" : null
        default:
            return null
    }
}

export const TOP_TEN = 10

/** The upcoming episodes still to air today (local day), soonest first; aired ones are Continue watching's ("New") */
export function airingToday<T extends { airingAt: number }>(episodes: T[], now: number): T[] {
    const end = new Date(now)
    end.setHours(24, 0, 0, 0)
    return episodes.filter(e => e.airingAt * 1000 > now && e.airingAt * 1000 < end.getTime())
        .sort((a, b) => a.airingAt - b.airingAt)
}

/** Time until airing as whole hours and minutes, the minutes rounded up so a close episode never reads "0m" */
export function countdownParts(airingAt: number, now: number): { hours: number, minutes: number } {
    const total = Math.max(1, Math.ceil((airingAt * 1000 - now) / 60000))
    return { hours: Math.floor(total / 60), minutes: total % 60 }
}

/** Local clock time "18:30" */
export function clockTime(airingAt: number): string {
    const d = new Date(airingAt * 1000)
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
}

/**
 * The play knob on a picture (Seanime_Glas_vs_iOS27.md 2.5): content, not a control layer, so no blur; a small round dark
 * ground with a 1px light inner rim and a white glyph.
 */
export const PLAY_KNOB = { size: 34, ground: "rgba(0,0,0,0.35)", rim: "rgba(255,255,255,0.30)", glyph: "#ffffff" } as const

type CarouselOptions = Record<string, unknown> | undefined

/** A carousel section's AniList query (anime adds the season); Classic's carousel and the Top 10 ask the same */
export function carouselVariables(options: CarouselOptions, type: "anime" | "manga") {
    const genres = options?.genres as string[] | undefined
    const status = options?.status as string[] | undefined
    const base = {
        page: 1,
        perPage: 20,
        // AniList calls "A to Z" just TITLE_ROMAJI: with the options' "_ASC" it refuses the whole question
        sort: [typeof options?.sorting === "string" && options.sorting ? options.sorting.replace(/_ASC$/, "") : "SCORE_DESC"],
        genres: genres?.length ? genres : undefined,
        format: options?.format || undefined,
        status: Array.isArray(status) && status.length ? status : ["RELEASING", "FINISHED"],
        isAdult: options?.isAdult || undefined,
        countryOfOrigin: options?.countryOfOrigin || undefined,
    }
    return type === "anime"
        ? { ...base, season: options?.season || undefined, seasonYear: options?.year || undefined }
        : { ...base, year: options?.year || undefined }
}

const DAY_MS = 86_400_000
/** An episode counts as new for a week, until the next one is due */
export const FRESH_DAYS = 7

type FreshEpisodeLike = {
    episodeNumber: number
    episodeMetadata?: { airDate?: string | null } | null
    baseAnime?: { nextAiringEpisode?: { airingAt: number, episode: number } | null } | null
}

/** A plain date as local midnight ("2026-12-22" alone would be read as UTC) */
function localDay(date: string | null | undefined): number | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date ?? "")
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime() : null
}

/**
 * Whether an episode came out today or within the last week; null when it is older, not out yet or its day is unknown.
 * AniList names only the next episode's time, so the one before it is put a week earlier. Its own air date wins when both
 * are more than a day and a half apart (the show had a break).
 */
export function freshEpisode(episode: FreshEpisodeLike, now: number): "today" | "new" | null {
    const next = episode.baseAnime?.nextAiringEpisode
    const day = localDay(episode.episodeMetadata?.airDate)
    let aired = day
    if (next && next.episode - 1 === episode.episodeNumber) {
        const weekBefore = next.airingAt * 1000 - 7 * DAY_MS
        if (day === null || Math.abs(weekBefore - day) <= 1.5 * DAY_MS) aired = weekBefore
    }
    if (aired === null || aired > now) return null
    if (new Date(aired).toDateString() === new Date(now).toDateString()) return "today"
    return now - aired < FRESH_DAYS * DAY_MS ? "new" : null
}

/** The widest a Continue watching tile gets on a tablet */
export const RESUME_TILE_MAX = 560

/** Tablet: one or two episodes get wider tiles, so the row does not end in an empty half; three and more keep the usual width */
export function resumeTileWidth(base: number, count: number, content: number, gap: number): number {
    if (count < 1 || count > 2) return base
    return Math.max(base, Math.min(RESUME_TILE_MAX, Math.floor((content - gap * (count - 1)) / count)))
}

/**
 * Tablet: two library lists in a row whose cards all fit into half the page stand side by side. Returns the lists' indices
 * line by line, in their order.
 */
export function pairShortLists(counts: readonly number[], perHalf: number): number[][] {
    const lines: number[][] = []
    for (let i = 0; i < counts.length; i++) {
        if (i + 1 < counts.length && counts[i] <= perHalf && counts[i + 1] <= perHalf) lines.push([i, ++i])
        else lines.push([i])
    }
    return lines
}

export type HomeBone = "banner" | "resume" | "covers"

/** What stands in for the first sections while Home loads, in the shape of the sections that will be there */
export function homeBones(items: readonly HomeItemLike[]): HomeBone[] {
    return items.filter(item => item.type !== "centered-title").slice(0, 3).map(item => item.type === "discover-header" ? "banner"
        : item.type === "anime-continue-watching" || item.type === "anime-continue-watching-header" ? "resume" : "covers")
}

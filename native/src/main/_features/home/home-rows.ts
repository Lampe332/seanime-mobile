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
        sort: options?.sorting ? [options.sorting] : ["SCORE_DESC"],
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

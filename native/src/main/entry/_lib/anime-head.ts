import { FLOATING_HEAD_ROW } from "@/components/shared/page-head"
import { formatAverageScore } from "@/lib/helpers/score"

/*
 * 4.6.0 package 11a, part "anime-header": the one decision of the anime page's head. Classic keeps its own head (cover beside
 * the title, progress strip, "Episodes & playback", About). New shows the banner in the cover's colour, the primary button with
 * the tappable source row, the progress row, score and rank in one line, the short synopsis and the floating glass buttons
 * instead of a head bar.
 */
export type AnimeHeadSlots = {
    /** the New head instead of the Classic one */
    fresh: boolean
    /** the floating back and More buttons over the page */
    floating: boolean
    /** extra room above the content for the floating buttons' row */
    topRoom: number
}

export function animeHeadSlots(variant: "classic" | "new"): AnimeHeadSlots {
    const fresh = variant === "new"
    return { fresh, floating: fresh, topRoom: fresh ? FLOATING_HEAD_ROW : 0 }
}

/** "#12 Highest Rated" first, then "#45 Popular": the line under the title shows score and rank together */
export function scoreRankParts(meanScore: number | null | undefined, badges: { type: "POPULAR" | "RATED", rank: number }[],
    decimalComma = false) {
    const parts: { kind: "score" | "RATED" | "POPULAR", value: string }[] = []
    // 0-10 like the cover tabs (Nick: never "88%")
    const score = formatAverageScore(meanScore, decimalComma)
    if (score) parts.push({ kind: "score", value: score })
    for (const type of ["RATED", "POPULAR"] as const) {
        const b = badges.find(x => x.type === type)
        if (b) parts.push({ kind: type, value: `#${b.rank}` })
    }
    return parts
}

/** "#RRGGBB" to "r,g,b" for gradients; anything else gives null */
export function hexToRgb(hex?: string | null): string | null {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex?.trim() ?? "")
    if (!m) return null
    const n = parseInt(m[1], 16)
    return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`
}

/** "Continue" only for an episode after the watched ones: a finished anime offers its last, watched episode again ("Play") */
export function continuesWatching(progress: number, nextProgressNumber: number): boolean {
    return progress > 0 && nextProgressNumber > progress
}

export type PrimaryAction =
    | { kind: "library", continues: boolean }
    | { kind: "stream", number: number }
    | { kind: "wait", number: number }
    | { kind: "episodes" }

/**
 * What the head's big button does. A library file only counts when it is newer than the progress (or the anime is watched
 * to its end and plays again); an episode that is not out yet is announced; else the next one plays from a stream source.
 * - `fileProgress`: the progress number of the library's next file, null without one
 * - `airingEpisode`: the next episode to air, null when none is announced
 */
export function primaryAction({ fileProgress, progress, total, airingEpisode, canStream }: {
    fileProgress: number | null
    progress: number
    total?: number | null
    airingEpisode?: number | null
    canStream: boolean
}): PrimaryAction {
    const finished = !!total && progress >= total
    if (fileProgress !== null && (finished || fileProgress > progress)) {
        return { kind: "library", continues: !finished && continuesWatching(progress, fileProgress) }
    }
    if (progress <= 0 || finished) return { kind: "episodes" }
    const number = progress + 1
    if (airingEpisode && number >= airingEpisode) return { kind: "wait", number }
    return canStream ? { kind: "stream", number } : { kind: "episodes" }
}

/**
 * What the list progress of the head counts against: the anime's length, else the episodes out so far ("6/8", as the cards'
 * cardProgressLabel), else null and the progress stands alone.
 */
export function headProgressTotal(episodes: number | null | undefined, nextEpisode: number | null | undefined, progress: number): number | null {
    if (episodes) return episodes
    const aired = nextEpisode && nextEpisode > 1 ? nextEpisode - 1 : 0
    return aired ? Math.max(aired, progress) : null
}

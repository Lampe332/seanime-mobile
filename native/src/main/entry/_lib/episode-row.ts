/*
 * 4.6.0 package 11b, part "episode-list": the one decision of the episode rows (EpisodeRow in episode-section.tsx). Classic
 * keeps its hairline rows; New draws each episode as a card: the picture with its number and progress, "Episode 8 · 24 min"
 * (and "Up next" for the next one) over the title, the watched mark on the right.
 */
export type EpisodeListSlots = {
    /** the New card rows instead of the Classic hairline rows */
    fresh: boolean
}

export function episodeListSlots(variant: "classic" | "new"): EpisodeListSlots {
    return { fresh: variant === "new" }
}

export type EpisodeRowLine = {
    /** "Episode 8" */
    label: string
    /** the episode's own title, null when it only repeats the label */
    heading: string | null
    /** whole minutes, null when unknown */
    minutes: number | null
    /** the episode after the list progress */
    upNext: boolean
    /** the mark on the right; null without a list progress */
    status: "watched" | "open" | null
}

const plain = (s: string) => s.replaceAll("`", "'")

export function episodeRowLine({ title, episodeTitle, length, episodeNumber, watchedProgress, isWatched }: {
    title: string
    episodeTitle?: string | null
    length?: number | string | null
    episodeNumber?: number
    watchedProgress?: number
    isWatched?: boolean
}): EpisodeRowLine {
    const n = Number(length)
    const known = typeof watchedProgress === "number"
    return {
        label: plain(title),
        heading: episodeTitle && episodeTitle !== title ? plain(episodeTitle) : null,
        minutes: Number.isFinite(n) && n > 0 ? Math.round(n) : null,
        upNext: !isWatched && known && episodeNumber === watchedProgress + 1,
        status: isWatched ? "watched" : known ? "open" : null,
    }
}

/** The page of a list that may have got shorter since it was chosen (another anime, episodes saved on the phone) */
export function pageWithin(page: number, pages: number): number {
    return Math.min(Math.max(1, page), Math.max(1, pages))
}

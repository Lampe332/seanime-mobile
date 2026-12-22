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
    /** the episode's own title, null when it only repeats the label (ownEpisodeTitle) */
    heading: string | null
    /** whole minutes, null when unknown */
    minutes: number | null
    /** the episode after the list progress */
    upNext: boolean
    /** the mark on the right; null without a list progress */
    status: "watched" | "open" | null
}

const plain = (s: string) => s.replaceAll("`", "'")

/** The episode's own title; null without one, when it repeats the label or is the placeholder "Episode 8" of that number */
export function ownEpisodeTitle(title: string, episodeTitle?: string | null, episodeNumber?: number): string | null {
    if (!episodeTitle || episodeTitle === title) return null
    const placeholder = /^(?:episode|folge|ep\.?)\s*(\d+)\.?$/i.exec(episodeTitle.trim())
    const number = episodeNumber ?? Number(/\d+/.exec(title)?.[0])
    return placeholder && Number(placeholder[1]) === number ? null : episodeTitle
}

export function episodeRowLine({ title, episodeTitle, length, episodeNumber, watchedProgress, isWatched }: {
    title: string
    episodeTitle?: string | null
    length?: number | string | null
    episodeNumber?: number
    watchedProgress?: number
    isWatched?: boolean
}): EpisodeRowLine {
    const n = Number(length)
    const own = ownEpisodeTitle(title, episodeTitle, episodeNumber)
    const known = typeof watchedProgress === "number"
    return {
        label: plain(title),
        heading: own && plain(own),
        minutes: Number.isFinite(n) && n > 0 ? Math.round(n) : null,
        upNext: !isWatched && known && episodeNumber === watchedProgress + 1,
        status: isWatched ? "watched" : known ? "open" : null,
    }
}

/** The page of a list that may have got shorter since it was chosen (another anime, episodes saved on the phone) */
export function pageWithin(page: number, pages: number): number {
    return Math.min(Math.max(1, page), Math.max(1, pages))
}

/** "Episode 8" of the episode data in the app's language ("Folge 8"), a film's one episode "Film"; every other title stays (VT3) */
export function episodeTitleText(t: (en: string, de: string) => string, title: string, format?: string | null): string {
    if (format === "MOVIE" && title === "Episode 1") return t("Movie", "Film")
    const plain = /^Episode (\d+)$/.exec(title)?.[1]
    if (plain) return t(`Episode ${plain}`, `Folge ${plain}`)
    return title.replace(/^Episode (?=\d)/, `${t("Episode", "Folge")} `)
}

/** The page of a long list with the first unwatched episode (CA8); the first one once all are watched */
export function firstOpenPage(numbers: number[], progress: number, size: number): number {
    const index = numbers.findIndex(number => number > progress)
    return index < 0 ? 1 : Math.floor(index / size) + 1
}

/** What a page button says: the episodes on it, "25–48" */
export function pageRange(numbers: number[], page: number, size: number): string {
    const on = numbers.slice((page - 1) * size, page * size)
    return on.length > 1 ? `${on[0]}–${on[on.length - 1]}` : `${on[0] ?? page}`
}

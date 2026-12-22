import type { AL_ListRecentAnime_Page_AiringSchedules, AL_MediaListStatus } from "@/api/generated/types"
import type { Translate } from "@/lib/app-language"
import { formatAverageScore } from "@/lib/helpers/score"

/** Pure helpers of the Android phone Discover tab: tabs, season math, "See all" links, labels, the line to the schedule. */

export type DiscoverTab = "anime" | "manga"

/** The tab to show: unknown types, and Manga while manga is turned off, fall back to Anime. */
export function pickDiscoverTab(type: string | null | undefined, mangaEnabled: boolean): DiscoverTab {
    if (type === "manga" && mangaEnabled) return "manga"
    return "anime"
}

export const DISCOVER_SEASONS = ["WINTER", "SPRING", "SUMMER", "FALL"] as const
export type DiscoverSeason = typeof DISCOVER_SEASONS[number]
export type SeasonYear = { season: DiscoverSeason, year: number }

/**
 * This season by month (Jan-Mar Winter … Oct-Dec Fall) and the one before it; Winter's is last year's Fall. On purpose not
 * AniList's months (core/anilist/season.ts): in December the Fall anime still air, and Winter's have not begun.
 */
export function discoverSeasons(date: Date): { current: SeasonYear, previous: SeasonYear } {
    const index = Math.floor(date.getMonth() / 3)
    const year = date.getFullYear()
    return {
        current: { season: DISCOVER_SEASONS[index], year },
        previous: index === 0 ? { season: "FALL", year: year - 1 } : { season: DISCOVER_SEASONS[index - 1], year },
    }
}

/** A Search URL from the row's query, in the parameter order Search links use elsewhere; empty values are left out. */
function searchLink(params: Record<string, string | number | null | undefined>) {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
        if (value != null && value !== "") search.set(key, String(value))
    }
    return `/search?${search.toString()}`
}

/** "See all" targets: Search with the same sorting and filters as the row. */
export const seeAllLinks = {
    trending: (genre?: string | null) => searchLink({ sorting: "TRENDING_DESC", genre }),
    season: ({ season, year }: SeasonYear, genre?: string | null) => searchLink({ sorting: "SCORE_DESC", season, year, genre }),
    upcoming: () => searchLink({ sorting: "TRENDING_DESC", status: "NOT_YET_RELEASED" }),
    // the row leaves out unreleased films; Search takes one status, and a released film is finished
    movies: () => searchLink({ sorting: "TRENDING_DESC", format: "MOVIE", status: "FINISHED" }),
    manga: (country: string, genre?: string | null) => searchLink({ type: "manga", sorting: "TRENDING_DESC", country, genre }),
}

/**
 * "Aired recently": the last 14 days up to now, rounded down to five minutes and taken once per visit. The desktop row
 * builds the window from Date.now() on every render, which makes a new query key (and a new request) each second.
 */
export function recentWindow(now: number) {
    const lesser = Math.floor(now / 300_000) * 300
    return { airingAt_greater: lesser - 14 * 86_400, airingAt_lesser: lesser }
}

export type Airing = AL_ListRecentAnime_Page_AiringSchedules

/** Discover's line to the schedule: "Today: 23 new episodes" / "Heute: 23 neue Folgen"; nothing while the count loads or failed. */
export function todayEpisodesLabel(t: Translate, count: number | undefined) {
    if (count === undefined) return undefined
    if (count === 0) return t("Today: no new episodes", "Heute: keine neuen Folgen")
    return count === 1 ? t("Today: 1 new episode", "Heute: 1 neue Folge") : t(`Today: ${count} new episodes`, `Heute: ${count} neue Folgen`)
}

/**
 * The schedule with "All anime" shown for this visit; the source saved in the schedule (Menu, Home) stays as it was.
 * `at` makes every tap a fresh open, as Discover's own "?type=manga" links do.
 */
export function scheduleAllAnimeHref(now: number) {
    return `/schedule?source=all&at=${now}`
}

/** The desktop rows' filter: Japanese anime for a general audience, no TV shorts. */
function isListedAiring(item: Airing | null | undefined): item is Airing {
    const media = item?.media
    return !!media && media.isAdult === false && media.type === "ANIME" && media.countryOfOrigin === "JP" && media.format !== "TV_SHORT"
}

/** One card per show with its newest aired episode, newest first (desktop shows a card per airing). */
export function latestAiredPerShow(items: Airing[] | null | undefined): Airing[] {
    const seen = new Set<number>()
    return (items ?? []).filter(isListedAiring).sort((a, b) => b.airingAt - a.airingAt).filter(item => {
        if (seen.has(item.media!.id)) return false
        seen.add(item.media!.id)
        return true
    })
}

/** "17h ago" (as Home's aired row) / "vor 17 Std." */
export function airedAgoLabel(t: Translate, airingAt: number, now: number) {
    const minutes = Math.max(0, Math.floor((now / 1000 - airingAt) / 60))
    if (minutes < 1) return t("Just now", "Gerade eben")
    if (minutes < 60) return t(`${minutes}m ago`, `vor ${minutes} Min.`)
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return t(`${hours}h ago`, `vor ${hours} Std.`)
    const days = Math.floor(hours / 24)
    return days === 1 ? t("1d ago", "vor 1 Tag") : t(`${days}d ago`, `vor ${days} Tagen`)
}

/** Cover mark of an aired episode: "Ep 2/11" / "Folge 2/11", a movie says so. */
export function episodeTag(t: Translate, item: Airing) {
    if (item.media?.format === "MOVIE") return t("Movie", "Film")
    const total = item.media?.episodes
    return `${t(`Ep ${item.episode}`, `Folge ${item.episode}`)}${total ? `/${total}` : ""}`
}

/**
 * The spotlight: the first trending titles. The anime one skips titles that are not out yet, as the desktop hero does
 * (the manga hero does not). With adult covers blurred, adult titles stay in the rows (veiled) but are not featured.
 */
export function pickSpotlight<T extends { status?: string | null, isAdult?: boolean | null }>(media: T[] | null | undefined,
    { hideAdult = false, skipUnreleased = false }: { hideAdult?: boolean, skipUnreleased?: boolean } = {}, count = 5): T[] {
    return (media ?? []).filter(item => !!item && !(skipUnreleased && item.status === "NOT_YET_RELEASED") && !(hideAdult && item.isAdult)).slice(0, count)
}

/** The trending row after the spotlight: the featured titles are not shown twice, unless nothing else would be left. */
export function withoutFeatured<T extends { id: number }>(media: T[] | undefined, featured: T[]): T[] | undefined {
    if (!media || !featured.length) return media
    const ids = new Set(featured.map(item => item.id))
    const rest = media.filter(item => !ids.has(item.id))
    return rest.length ? rest : media
}

/** Top rows sort by mean score on the client as well, as the desktop rows do; unscored titles go last. */
export function byMeanScore<T extends { meanScore?: number | null }>(media: T[] | null | undefined): T[] {
    return [...(media ?? [])].filter(Boolean).sort((a, b) => (b.meanScore ?? 0) - (a.meanScore ?? 0))
}

/** AniList's mean score as 0–10 like the cover tabs (4.5.1, Nick: no percent): "★ 8.2" / "★ 8,2" */
export function scoreLabel(t: Translate, score: number | null | undefined, hidden = false) {
    // "Hide audience score" (anilist.hideAudienceScore) leaves it out
    const tenth = hidden ? null : formatAverageScore(score)
    if (!tenth) return ""
    return t(`★ ${tenth}`, `★ ${tenth.replace(".", ",")}`)
}

const LIST_STATUS_LABELS: Record<AL_MediaListStatus, { anime: [string, string], manga: [string, string] }> = {
    CURRENT: { anime: ["Watching", "Schaue ich"], manga: ["Reading", "Lese ich"] },
    PLANNING: { anime: ["Planning", "Geplant"], manga: ["Planning", "Geplant"] },
    COMPLETED: { anime: ["Completed", "Abgeschlossen"], manga: ["Completed", "Abgeschlossen"] },
    PAUSED: { anime: ["Paused", "Pausiert"], manga: ["Paused", "Pausiert"] },
    DROPPED: { anime: ["Dropped", "Abgebrochen"], manga: ["Dropped", "Abgebrochen"] },
    REPEATING: { anime: ["Rewatching", "Schaue erneut"], manga: ["Rereading", "Lese erneut"] },
}

/** The user's list status in the words of the list editor ("Watching" / "Schaue ich"); empty when not on a list. */
export function listStatusLabel(t: Translate, type: "anime" | "manga", status: AL_MediaListStatus | null | undefined) {
    const labels = status ? LIST_STATUS_LABELS[status]?.[type] : undefined
    return labels ? t(...labels) : ""
}

/** The 18 genres of the genre chips (Search's list) with German names; AniList still gets the English value. */
const GENRE_LABELS: Record<string, [string, string]> = {
    "Action": ["[genre] Action", "Action"], "Adventure": ["[genre] Adventure", "Abenteuer"], "Comedy": ["[genre] Comedy", "Komödie"], "Drama": ["[genre] Drama", "Drama"],
    "Ecchi": ["[genre] Ecchi", "Ecchi"], "Fantasy": ["[genre] Fantasy", "Fantasy"], "Horror": ["[genre] Horror", "Horror"], "Mahou Shoujo": ["[genre] Mahou Shoujo", "Mahou Shoujo"],
    "Mecha": ["[genre] Mecha", "Mecha"], "Music": ["[genre] Music", "Musik"], "Mystery": ["[genre] Mystery", "Mystery"], "Psychological": ["[genre] Psychological", "Psychologisch"],
    "Romance": ["[genre] Romance", "Romantik"], "Sci-Fi": ["[genre] Sci-Fi", "Sci-Fi"], "Slice of Life": ["[genre] Slice of Life", "Slice of Life"], "Sports": ["[genre] Sports", "Sport"],
    "Supernatural": ["[genre] Supernatural", "Übernatürlich"], "Thriller": ["[genre] Thriller", "Thriller"],
}

export function genreLabel(t: Translate, genre: string) {
    return GENRE_LABELS[genre] ? t(...GENRE_LABELS[genre]) : genre
}

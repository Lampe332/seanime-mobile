// geschrieben nach: Mihon/Kotatsu Verlauf (zuletzt gelesen, nach Tag gruppiert), Kern-Route GET /api/v1/continuity/history (playback.ts) und dem Manga-Lesestand der App (manga-chapter-reader.atoms.ts)

import type { Continuity_WatchHistory } from "@/api/generated/types"
import { type AppLanguage, translate } from "@/lib/app-language"
import { formatDate, formatTime } from "@/lib/i18n/format"
import type { MangaReaderResumeLocation } from "@/main/manga/_lib/manga-chapter-reader.atoms"

/*
 * The History screen without the screen: what was watched (the core's watch history, one row per anime) and read (the
 * reader's resume page, one per manga), newest first, in days ("Today", "Yesterday", a date).
 */

export type HistoryEntry = {
    kind: "anime" | "manga"
    mediaId: number
    /** episode or chapter as shown; "" when the player or the reader did not note its number */
    number: string
    /** when, in ms */
    at: number
    /** anime: seconds watched of the episode and its length */
    currentTime?: number
    duration?: number
    /** manga: the page (from 0) */
    pageIndex?: number
}

export function animeHistory(history: Continuity_WatchHistory | null | undefined): HistoryEntry[] {
    return Object.values(history ?? {}).flatMap(item => {
        const at = Date.parse(item?.timeUpdated ?? "")
        if (!item?.mediaId || !Number.isFinite(at)) return []
        return [{ kind: "anime" as const, mediaId: item.mediaId, number: typeof item.episodeNumber === "number" ? String(item.episodeNumber) : "", at, currentTime: item.currentTime, duration: item.duration }]
    })
}

export function mangaHistory(locations: Record<string, MangaReaderResumeLocation> | null | undefined): HistoryEntry[] {
    return Object.entries(locations ?? {}).flatMap(([key, location]) => {
        const mediaId = Number(key)
        if (!Number.isInteger(mediaId) || mediaId <= 0 || !Number.isFinite(location?.updatedAt)) return []
        return [{ kind: "manga" as const, mediaId, number: location.chapterNumber ?? "", at: location.updatedAt, pageIndex: location.pageIndex }]
    })
}

/** Both, newest first */
export function historyEntries(anime: HistoryEntry[], manga: HistoryEntry[]): HistoryEntry[] {
    return [...anime, ...manga].sort((a, b) => b.at - a.at)
}

export type HistoryDay = { key: string, label: string, entries: HistoryEntry[] }

const dayKey = (time: number) => {
    const date = new Date(time)
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

/** The entries (newest first) in days of the device's time zone */
export function groupByDay(entries: HistoryEntry[], now: number, language: AppLanguage): HistoryDay[] {
    const today = dayKey(now)
    const yesterday = new Date(now)
    yesterday.setDate(yesterday.getDate() - 1)
    const thisYear = new Date(now).getFullYear()
    const days: HistoryDay[] = []
    for (const entry of entries) {
        const key = dayKey(entry.at)
        let day = days[days.length - 1]
        if (!day || day.key !== key) {
            const date = new Date(entry.at)
            const label = key === today ? translate(language, "Today", "Heute")
                : key === dayKey(yesterday.getTime()) ? translate(language, "Yesterday", "Gestern")
                    : formatDate(date, language, date.getFullYear() !== thisYear ? "shortDayYear" : "shortDay")
            day = { key, label, entries: [] }
            days.push(day)
        }
        day.entries.push(entry)
    }
    return days
}

/** "21:04" */
export function timeOfDay(at: number, language: string): string {
    return formatTime(new Date(at), language)
}

/** "Episode 3 · 12 min left" / "Chapter 12 · Page 5", in the app language (the catalogs hold these texts with {0}) */
export function entryLine(entry: HistoryEntry, language: string): string {
    const tr = (en: string, de: string) => translate(language as AppLanguage, en, de)
    if (entry.kind === "anime") {
        const parts = entry.number ? [tr(`Episode ${entry.number}`, `Folge ${entry.number}`)] : []
        if (entry.currentTime && entry.duration && entry.currentTime / entry.duration < 0.9) {
            const left = Math.max(1, Math.round((entry.duration - entry.currentTime) / 60))
            parts.push(tr(`${left} min left`, `noch ${left} Min.`))
        }
        return parts.join(" · ") || tr("Watched", "Gesehen")
    }
    const parts = entry.number ? [tr(`Chapter ${entry.number}`, `Kapitel ${entry.number}`)] : []
    if (entry.pageIndex !== undefined) parts.push(tr(`Page ${entry.pageIndex + 1}`, `Seite ${entry.pageIndex + 1}`))
    return parts.join(" · ") || tr("[done] Read", "Gelesen")
}

/** The resume pages without this manga */
export function withoutManga(locations: Record<string, MangaReaderResumeLocation>, mediaId: number): Record<string, MangaReaderResumeLocation> {
    const { [String(mediaId)]: _gone, ...rest } = locations
    return rest
}

/** A title as the core keeps it (lists, details, History's own copy): any of AniList's names and covers may be missing */
export type HistoryMedia = {
    title?: { userPreferred?: string | null, romaji?: string | null, english?: string | null, native?: string | null } | null
    coverImage?: { extraLarge?: string | null, large?: string | null, medium?: string | null } | null
}

/** V14: the name shown for a kept title: the preferred one, else romaji, English, native; "" when none is kept */
export function historyTitle(media: HistoryMedia | null | undefined): string {
    const title = media?.title
    return title?.userPreferred || title?.romaji || title?.english || title?.native || ""
}

/** V14: its cover, the size the row needs first */
export function historyCover(media: HistoryMedia | null | undefined): string {
    const cover = media?.coverImage
    return cover?.large || cover?.medium || cover?.extraLarge || ""
}

/**
 * V14: the rows to show once the titles have loaded: an entry without a kept title (never opened, AniList out of reach)
 * leaves the list instead of reading only "Anime" with a grey box; `hidden` says how many wait for their title.
 * While titles load, the ones known so far show (none yet: the page keeps its placeholder rows) and nothing counts as missing.
 */
export function titledEntries(entries: HistoryEntry[], media: Record<string, HistoryMedia | null | undefined> | null | undefined, loaded: boolean): { shown: HistoryEntry[], hidden: number } {
    const shown = entries.filter(entry => historyTitle(media?.[String(entry.mediaId)]) !== "")
    return { shown, hidden: loaded ? entries.length - shown.length : 0 }
}

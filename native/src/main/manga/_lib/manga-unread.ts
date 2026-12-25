import { Manga_MangaLatestChapterNumberItem } from "@/api/generated/types"
import { MangaEntryFilters } from "./manga-preferences"

export type MangaUnreadState = { known: boolean, latest: number | null, unread: number }

type LatestChapterNumbers = Record<number, Manga_MangaLatestChapterNumberItem[]>

/** The newest chapter of the manga's source, within its language and translators; storedFilters is keyed by media id. */
export function getMangaEntryLatestChapterNumber(
    mangaId: string | number,
    latestChapterNumbers: LatestChapterNumbers,
    storedProviders: Record<string, string>,
    storedFilters: Record<string, MangaEntryFilters>,
): number | null {
    const provider = storedProviders[String(mangaId)]
    if (!provider) return null
    const { language, scanlators } = storedFilters[String(mangaId)] ?? {}
    const numbers = (latestChapterNumbers[Number(mangaId)] ?? [])
        .filter(item => item.provider === provider
            && (!language || item.language === language)
            && (!scanlators?.length || scanlators.includes(item.scanlator)))
        .map(item => item.number)
    return numbers.length ? Math.max(0, ...numbers) : null
}

/**
 * One total for the card, "Continue reading", the manga page and the save button. AniList has no count for a running
 * manga. A source that ends below the progress does not know the chapters: 7 read and 2 in Local is 7/-, not 7/2 (r18).
 */
export function getMangaChapterTotal(anilistChapters: number | null | undefined, latest: number | null | undefined, progress?: number | null): number | null {
    const fromSource = latest && latest >= (progress ?? 0) ? latest : 0
    return Math.max(anilistChapters ?? 0, fromSource) || null
}

export function getMangaEntryUnreadState(
    mangaId: string | number,
    progress: number,
    latestChapterNumbers: LatestChapterNumbers,
    storedProviders: Record<string, string>,
    storedFilters: Record<string, MangaEntryFilters>,
): MangaUnreadState {
    const latest = getMangaEntryLatestChapterNumber(mangaId, latestChapterNumbers, storedProviders, storedFilters)
    if (latest === null || !Number.isFinite(latest)) return { known: false, latest: null, unread: 0 }
    return { known: true, latest, unread: Math.max(0, latest - progress) }
}

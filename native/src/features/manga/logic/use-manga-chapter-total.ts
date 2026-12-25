import { useMangaSources } from "@/api/hooks/extensions.hooks"
import { useLatestChapterNumbers } from "@/api/hooks/manga.hooks"
import { useStoredMangaFilters, useStoredMangaProviders } from "@/features/manga/logic/use-manga-selected-provider"
import { getMangaChapterTotal, getMangaEntryLatestChapterNumber } from "@/features/manga/logic/manga-unread"

/**
 * A manga's chapter total as the library shows it (getMangaChapterTotal): AniList's count or the newest chapter of the
 * saved source with its filters, whichever is larger. The manga page and the reader use it, so all three agree.
 */
export function useMangaChapterTotal(mediaId: number, anilistChapters: number | null | undefined, progress: number | null | undefined) {
    const { data: latestChapterNumbers } = useLatestChapterNumbers()
    const { data: extensions } = useMangaSources()
    const { activeProviders: storedProviders } = useStoredMangaProviders(extensions)
    const { storedFilters } = useStoredMangaFilters(extensions, storedProviders)
    const latest = getMangaEntryLatestChapterNumber(mediaId, latestChapterNumbers ?? {}, storedProviders, storedFilters)
    return getMangaChapterTotal(anilistChapters, latest, progress)
}

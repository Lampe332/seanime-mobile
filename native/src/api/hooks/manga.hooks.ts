import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type {
    MangaSearchInput,
    MangaChapterListInput,
    MangaPagesInput,
    MangaMatchInput,
    SaveMangaMatchInput,
    SearchMangaMatchInput,
    PreviewMangaMatchInput,
    RemoveMangaMatchInput,
    StartMangaSourceRefreshInput,
    UpdateMangaProgressInput,
} from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type {
    MangaSearchPage,
    AnilistMangaLists,
    AnilistMangaDetails,
    MangaMatch,
    MangaChapters,
    MangaShelf,
    MangaEntry,
    LatestChapterNumber,
    MangaPreferences,
    MangaSourceRefresh,
    MangaMatchPreview,
    MangaMatchAnswer,
    MangaPages,
} from "@/api/types"
import { MANGA_LIST_KEYS, reloadTitleThenLists } from "@/api/hooks/list-reload"
import { MANUAL_SEARCH_LIMIT_MS, sourceTimeLimit } from "@/api/hooks/onlinestream.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { getEntryPreloadStaleTime } from "@/lib/entry-preloader"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"

const { MANGA } = API_ENDPOINTS

type Id = Nullish<string | number>

// as for the anime collections (anilist.hooks.ts): shared by many screens, every change invalidates it
const COLLECTION_STALE_TIME = 120_000

export function useAnilistMangaLists() {
    return useCoreQuery<AnilistMangaLists>(MANGA.GetRawAnilistMangaCollection, { staleTime: COLLECTION_STALE_TIME })
}

export function useMangaListTags() {
    return useCoreQuery<Record<number, string[]>>(MANGA.GetRawAnilistMangaCollectionTags, { staleTime: COLLECTION_STALE_TIME })
}

export function useMangaLibrary() {
    return useCoreQuery<MangaShelf>(MANGA.GetMangaCollection, { staleTime: COLLECTION_STALE_TIME })
}

export function useLatestChapterNumbers() {
    return useCoreQuery<Record<number, LatestChapterNumber[]>>(MANGA.GetMangaLatestChapterNumbersMap)
}

export function useMangaSearch(variables: MangaSearchInput, enabled?: boolean) {
    return useCoreQuery<MangaSearchPage>(MANGA.AnilistListManga, { key: [variables], data: variables, enabled: enabled ?? true })
}

export function useStoredMangaPreferences() {
    return useCoreQuery<MangaPreferences>(MANGA.GetMangaPreferences)
}

export function useImportMangaPreferences() {
    return useCoreMutation<MangaPreferences, MangaPreferences>(MANGA.ImportMangaPreferences)
}

/*
 * The background check of the sources for new chapters
 */

export function useMangaSourceRefresh(enabled = true) {
    return useCoreQuery<MangaSourceRefresh | null>(MANGA.GetMangaSourceRefresh, { enabled, retry: false })
}

function useKeepSourceRefresh() {
    const queryClient = useQueryClient()
    return (job: MangaSourceRefresh | null | undefined) => {
        queryClient.setQueryData([MANGA.GetMangaSourceRefresh.key], job)
    }
}

export function useStartMangaSourceRefresh() {
    return useCoreMutation<MangaSourceRefresh, StartMangaSourceRefreshInput>(MANGA.StartMangaSourceRefresh, {
        onSuccess: useKeepSourceRefresh(),
    })
}

export function useStopMangaSourceRefresh() {
    return useCoreMutation<MangaSourceRefresh | null>(MANGA.StopMangaSourceRefresh, { onSuccess: useKeepSourceRefresh() })
}

/*
 * One manga
 */

export function useMangaEntryData(id: Id) {
    return useCoreQuery<MangaEntry>(MANGA.GetMangaEntry, { id, enabled: !!id, staleTime: getEntryPreloadStaleTime("manga", id) })
}

export function useMangaDetails(id: Id) {
    return useCoreQuery<AnilistMangaDetails>(MANGA.GetMangaEntryDetails, {
        id,
        enabled: !!id,
        staleTime: getEntryPreloadStaleTime("manga", id),
    })
}

export function useMangaChapterList(variables: Partial<MangaChapterListInput>) {
    const { mediaId, provider } = variables
    return useCoreQuery<MangaChapters>(MANGA.GetMangaEntryChapters, {
        key: [String(mediaId), provider],
        data: variables,
        enabled: !!mediaId && !!provider,
        muteError: true,
    })
}

export function useMangaPages(variables: Partial<MangaPagesInput>) {
    const { mediaId, provider, chapterId, doublePage } = variables
    return useCoreQuery<MangaPages>(MANGA.GetMangaEntryPages, {
        key: [String(mediaId), provider, chapterId, doublePage],
        data: variables,
        enabled: !!mediaId && !!provider && !!chapterId,
        // as long as the core keeps them: asking again gives new picture addresses, and every page would load twice
        staleTime: 600_000,
    })
}

export function useUpdateMangaProgress(id: Id) {
    const queryClient = useQueryClient()
    return useCoreMutation<boolean, UpdateMangaProgressInput>(MANGA.UpdateMangaProgress, {
        onSuccess: () => reloadTitleThenLists(queryClient, [MANGA.GetMangaEntry.key, String(id)], MANGA_LIST_KEYS),
    })
}

/*
 * Matching a manga with a source by hand
 */

const MAPPED = [MANGA.GetMangaEntryChapters, MANGA.GetMangaEntryPages, MANGA.GetMangaMapping]

export function useSearchMangaMatch(mediaId: Nullish<number>, provider: Nullish<string>) {
    return useCoreMutation<MangaMatch[], SearchMangaMatchInput>(MANGA.MangaManualSearch, {
        key: [String(mediaId), provider],
        gcTime: 0,
        // no endless spinner (stress test 4.5.0 B-F5)
        timeLimit: sourceTimeLimit(MANUAL_SEARCH_LIMIT_MS),
    })
}

export function usePreviewMangaMatch() {
    return useCoreMutation<MangaMatchPreview, PreviewMangaMatchInput>(MANGA.PreviewMangaMapping)
}

export function useSaveMangaMatch() {
    const reload = useReload()
    return useCoreMutation<boolean, SaveMangaMatchInput>(MANGA.MangaManualMapping, {
        onSuccess: () => {
            toast.success(tr("Match saved", "Zuordnung gespeichert"))
            // not waited for: the sheet closes while the chapters load
            void reload(...MAPPED)
        },
    })
}

export function useMangaMatch(variables: Partial<MangaMatchInput>) {
    const { mediaId, provider } = variables
    return useCoreQuery<MangaMatchAnswer>(MANGA.GetMangaMapping, {
        key: [String(mediaId), provider],
        data: variables,
        enabled: !!mediaId && !!provider,
    })
}

export function useRemoveMangaMatch() {
    const reload = useReload()
    return useCoreMutation<boolean, RemoveMangaMatchInput>(MANGA.RemoveMangaMapping, {
        onSuccess: async () => {
            toast.info(tr("Match removed", "Zuordnung entfernt"))
            await reload(...MAPPED)
        },
    })
}

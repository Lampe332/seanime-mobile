import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type {
    AnilistListManga_Variables,
    GetMangaEntryChapters_Variables,
    GetMangaEntryPages_Variables,
    GetMangaMapping_Variables,
    MangaManualMapping_Variables,
    MangaManualSearch_Variables,
    PreviewMangaMapping_Variables,
    RemoveMangaMapping_Variables,
    StartMangaSourceRefresh_Variables,
    UpdateMangaProgress_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type {
    AL_ListManga,
    AL_MangaCollection,
    AL_MangaDetailsById_Media,
    HibikeManga_SearchResult,
    Manga_ChapterContainer,
    Manga_Collection,
    Manga_Entry,
    Manga_MangaLatestChapterNumberItem,
    Manga_MangaPreferences,
    Manga_MangaSourceRefreshJob,
    Manga_MappingPreview,
    Manga_MappingResponse,
    Manga_PageContainer,
} from "@/api/generated/types"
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

export function useGetRawAnilistMangaCollection() {
    return useCoreQuery<AL_MangaCollection>(MANGA.GetRawAnilistMangaCollection, { staleTime: COLLECTION_STALE_TIME })
}

export function useGetRawAnilistMangaCollectionTags() {
    return useCoreQuery<Record<number, string[]>>(MANGA.GetRawAnilistMangaCollectionTags, { staleTime: COLLECTION_STALE_TIME })
}

export function useGetMangaCollection() {
    return useCoreQuery<Manga_Collection>(MANGA.GetMangaCollection, { staleTime: COLLECTION_STALE_TIME })
}

export function useGetMangaLatestChapterNumbersMap() {
    return useCoreQuery<Record<number, Manga_MangaLatestChapterNumberItem[]>>(MANGA.GetMangaLatestChapterNumbersMap)
}

export function useAnilistListManga(variables: AnilistListManga_Variables, enabled?: boolean) {
    return useCoreQuery<AL_ListManga>(MANGA.AnilistListManga, { key: [variables], data: variables, enabled: enabled ?? true })
}

export function useGetMangaPreferences() {
    return useCoreQuery<Manga_MangaPreferences>(MANGA.GetMangaPreferences)
}

export function useImportMangaPreferences() {
    return useCoreMutation<Manga_MangaPreferences, Manga_MangaPreferences>(MANGA.ImportMangaPreferences)
}

/*
 * The background check of the sources for new chapters
 */

export function useGetMangaSourceRefresh(enabled = true) {
    return useCoreQuery<Manga_MangaSourceRefreshJob | null>(MANGA.GetMangaSourceRefresh, { enabled, retry: false })
}

function useKeepSourceRefresh() {
    const queryClient = useQueryClient()
    return (job: Manga_MangaSourceRefreshJob | null | undefined) => {
        queryClient.setQueryData([MANGA.GetMangaSourceRefresh.key], job)
    }
}

export function useStartMangaSourceRefresh() {
    return useCoreMutation<Manga_MangaSourceRefreshJob, StartMangaSourceRefresh_Variables>(MANGA.StartMangaSourceRefresh, {
        onSuccess: useKeepSourceRefresh(),
    })
}

export function useStopMangaSourceRefresh() {
    return useCoreMutation<Manga_MangaSourceRefreshJob | null>(MANGA.StopMangaSourceRefresh, { onSuccess: useKeepSourceRefresh() })
}

/*
 * One manga
 */

export function useGetMangaEntry(id: Id) {
    return useCoreQuery<Manga_Entry>(MANGA.GetMangaEntry, { id, enabled: !!id, staleTime: getEntryPreloadStaleTime("manga", id) })
}

export function useGetMangaEntryDetails(id: Id) {
    return useCoreQuery<AL_MangaDetailsById_Media>(MANGA.GetMangaEntryDetails, {
        id,
        enabled: !!id,
        staleTime: getEntryPreloadStaleTime("manga", id),
    })
}

export function useGetMangaEntryChapters(variables: Partial<GetMangaEntryChapters_Variables>) {
    const { mediaId, provider } = variables
    return useCoreQuery<Manga_ChapterContainer>(MANGA.GetMangaEntryChapters, {
        key: [String(mediaId), provider],
        data: variables,
        enabled: !!mediaId && !!provider,
        muteError: true,
    })
}

export function useGetMangaEntryPages(variables: Partial<GetMangaEntryPages_Variables>) {
    const { mediaId, provider, chapterId, doublePage } = variables
    return useCoreQuery<Manga_PageContainer>(MANGA.GetMangaEntryPages, {
        key: [String(mediaId), provider, chapterId, doublePage],
        data: variables,
        enabled: !!mediaId && !!provider && !!chapterId,
        // as long as the core keeps them: asking again gives new picture addresses, and every page would load twice
        staleTime: 600_000,
    })
}

export function useUpdateMangaProgress(id: Id) {
    const queryClient = useQueryClient()
    return useCoreMutation<boolean, UpdateMangaProgress_Variables>(MANGA.UpdateMangaProgress, {
        onSuccess: () => reloadTitleThenLists(queryClient, [MANGA.GetMangaEntry.key, String(id)], MANGA_LIST_KEYS),
    })
}

/*
 * Matching a manga with a source by hand
 */

const MAPPED = [MANGA.GetMangaEntryChapters, MANGA.GetMangaEntryPages, MANGA.GetMangaMapping]

export function useMangaManualSearch(mediaId: Nullish<number>, provider: Nullish<string>) {
    return useCoreMutation<HibikeManga_SearchResult[], MangaManualSearch_Variables>(MANGA.MangaManualSearch, {
        key: [String(mediaId), provider],
        gcTime: 0,
        // no endless spinner (stress test 4.5.0 B-F5)
        timeLimit: sourceTimeLimit(MANUAL_SEARCH_LIMIT_MS),
    })
}

export function usePreviewMangaMapping() {
    return useCoreMutation<Manga_MappingPreview, PreviewMangaMapping_Variables>(MANGA.PreviewMangaMapping)
}

export function useMangaManualMapping() {
    const reload = useReload()
    return useCoreMutation<boolean, MangaManualMapping_Variables>(MANGA.MangaManualMapping, {
        onSuccess: () => {
            toast.success(tr("Match saved", "Zuordnung gespeichert"))
            // not waited for: the sheet closes while the chapters load
            void reload(...MAPPED)
        },
    })
}

export function useGetMangaMapping(variables: Partial<GetMangaMapping_Variables>) {
    const { mediaId, provider } = variables
    return useCoreQuery<Manga_MappingResponse>(MANGA.GetMangaMapping, {
        key: [String(mediaId), provider],
        data: variables,
        enabled: !!mediaId && !!provider,
    })
}

export function useRemoveMangaMapping() {
    const reload = useReload()
    return useCoreMutation<boolean, RemoveMangaMapping_Variables>(MANGA.RemoveMangaMapping, {
        onSuccess: async () => {
            toast.info(tr("Match removed", "Zuordnung entfernt"))
            await reload(...MAPPED)
        },
    })
}

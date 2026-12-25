import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type {
    AnimeEntryBulkAction_Variables,
    AnimeEntryManualMatch_Variables,
    FetchAnimeEntrySuggestions_Variables,
    ToggleAnimeEntrySilenceStatus_Variables,
    UpdateAnimeEntryProgress_Variables,
    UpdateAnimeEntryRepeat_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { AL_BaseAnime, Anime_Entry, Anime_LocalFile, Anime_UpcomingEpisodes } from "@/api/generated/types"
import { ANIME_LIST_KEYS, reloadAll, reloadTitleThenLists } from "@/api/hooks/list-reload"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { getEntryPreloadStaleTime } from "@/lib/entry-preloader"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"

const { ANIME_COLLECTION, ANIME_ENTRIES, LIBRARY_EXPLORER } = API_ENDPOINTS

type Id = Nullish<string | number>

export function useGetAnimeEntry(id: Id) {
    return useCoreQuery<Anime_Entry>(ANIME_ENTRIES.GetAnimeEntry, { id, enabled: !!id, staleTime: getEntryPreloadStaleTime("anime", id) })
}

export function useAnimeEntryBulkAction(id?: Nullish<number>, onSuccess?: () => void) {
    const queryClient = useQueryClient()
    const reload = useReload()

    return useCoreMutation<Anime_LocalFile[], AnimeEntryBulkAction_Variables>(ANIME_ENTRIES.AnimeEntryBulkAction, {
        key: [String(id)],
        onSuccess: async () => {
            await reload(ANIME_COLLECTION.GetLibraryCollection)
            await reloadAll(queryClient, [[ANIME_ENTRIES.GetAnimeEntry.key, String(id)], [LIBRARY_EXPLORER.GetLibraryExplorerFileTree.key]])
            onSuccess?.()
        },
    })
}

export function useFetchAnimeEntrySuggestions() {
    return useCoreMutation<AL_BaseAnime[], FetchAnimeEntrySuggestions_Variables>(ANIME_ENTRIES.FetchAnimeEntrySuggestions)
}

export function useAnimeEntryManualMatch() {
    const reload = useReload()

    return useCoreMutation<Anime_LocalFile[], AnimeEntryManualMatch_Variables>(ANIME_ENTRIES.AnimeEntryManualMatch, {
        onSuccess: async () => {
            await reload(ANIME_COLLECTION.GetLibraryCollection)
            await reload(ANIME_ENTRIES.GetAnimeEntry)
            void reload(LIBRARY_EXPLORER.GetLibraryExplorerFileTree)
            toast.success(tr("Files matched", "Dateien zugeordnet"))
        },
    })
}

export function useGetAnimeEntrySilenceStatus(id: Id) {
    const { data, ...query } = useCoreQuery<boolean>(ANIME_ENTRIES.GetAnimeEntrySilenceStatus, { id, enabled: !!id })
    return { ...query, isSilenced: !!data }
}

export function useToggleAnimeEntrySilenceStatus() {
    return useCoreMutation<boolean, ToggleAnimeEntrySilenceStatus_Variables>(ANIME_ENTRIES.ToggleAnimeEntrySilenceStatus, {
        reload: [ANIME_ENTRIES.GetAnimeEntrySilenceStatus, ANIME_ENTRIES.GetMissingEpisodes],
    })
}

export function useUpdateAnimeEntryProgress(id: Id, episodeNumber: number, showToast = true) {
    const queryClient = useQueryClient()

    return useCoreMutation<boolean, UpdateAnimeEntryProgress_Variables>(ANIME_ENTRIES.UpdateAnimeEntryProgress, {
        key: [id, episodeNumber],
        onSuccess: async () => {
            await reloadTitleThenLists(queryClient, id ? [ANIME_ENTRIES.GetAnimeEntry.key, String(id)] : null, ANIME_LIST_KEYS)
            if (showToast) toast.success(tr("Progress updated", "Fortschritt aktualisiert"))
        },
    })
}

export function useUpdateAnimeEntryRepeat(id: Id) {
    return useCoreMutation<boolean, UpdateAnimeEntryRepeat_Variables>(ANIME_ENTRIES.UpdateAnimeEntryRepeat, { key: [id] })
}

export function useGetUpcomingEpisodes() {
    return useCoreQuery<Anime_UpcomingEpisodes>(ANIME_ENTRIES.GetUpcomingEpisodes)
}

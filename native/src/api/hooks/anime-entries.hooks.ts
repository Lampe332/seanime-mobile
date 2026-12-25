import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type {
    AnimeFilesActionInput,
    MatchFilesByHandInput,
    AnimeSuggestionsInput,
    ToggleAnimeSilencedInput,
    UpdateAnimeProgressInput,
    UpdateAnimeRepeatInput,
} from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { AnilistAnime, AnimeEntry, LocalFile, UpcomingEpisodes } from "@/api/types"
import { ANIME_LIST_KEYS, reloadAll, reloadTitleThenLists } from "@/api/hooks/list-reload"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"
import { getEntryPreloadStaleTime } from "@/lib/nav/entry-preloader"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"

const { ANIME_COLLECTION, ANIME_ENTRIES, LIBRARY_EXPLORER } = API_ENDPOINTS

type Id = Nullish<string | number>

export function useAnimeEntryData(id: Id) {
    return useCoreQuery<AnimeEntry>(ANIME_ENTRIES.GetAnimeEntry, { id, enabled: !!id, staleTime: getEntryPreloadStaleTime("anime", id) })
}

export function useAnimeFilesAction(id?: Nullish<number>, onSuccess?: () => void) {
    const queryClient = useQueryClient()
    const reload = useReload()

    return useCoreMutation<LocalFile[], AnimeFilesActionInput>(ANIME_ENTRIES.AnimeEntryBulkAction, {
        key: [String(id)],
        onSuccess: async () => {
            await reload(ANIME_COLLECTION.GetLibraryCollection)
            await reloadAll(queryClient, [[ANIME_ENTRIES.GetAnimeEntry.key, String(id)], [LIBRARY_EXPLORER.GetLibraryExplorerFileTree.key]])
            onSuccess?.()
        },
    })
}

export function useAnimeSuggestions() {
    return useCoreMutation<AnilistAnime[], AnimeSuggestionsInput>(ANIME_ENTRIES.FetchAnimeEntrySuggestions)
}

export function useMatchFilesByHand() {
    const reload = useReload()

    return useCoreMutation<LocalFile[], MatchFilesByHandInput>(ANIME_ENTRIES.AnimeEntryManualMatch, {
        onSuccess: async () => {
            await reload(ANIME_COLLECTION.GetLibraryCollection)
            await reload(ANIME_ENTRIES.GetAnimeEntry)
            void reload(LIBRARY_EXPLORER.GetLibraryExplorerFileTree)
            toast.success(tr("Files matched", "Dateien zugeordnet"))
        },
    })
}

export function useAnimeSilenced(id: Id) {
    const { data, ...query } = useCoreQuery<boolean>(ANIME_ENTRIES.GetAnimeEntrySilenceStatus, { id, enabled: !!id })
    return { ...query, isSilenced: !!data }
}

export function useToggleAnimeSilenced() {
    return useCoreMutation<boolean, ToggleAnimeSilencedInput>(ANIME_ENTRIES.ToggleAnimeEntrySilenceStatus, {
        reload: [ANIME_ENTRIES.GetAnimeEntrySilenceStatus, ANIME_ENTRIES.GetMissingEpisodes],
    })
}

export function useUpdateAnimeProgress(id: Id, episodeNumber: number, showToast = true) {
    const queryClient = useQueryClient()

    return useCoreMutation<boolean, UpdateAnimeProgressInput>(ANIME_ENTRIES.UpdateAnimeEntryProgress, {
        key: [id, episodeNumber],
        onSuccess: async () => {
            await reloadTitleThenLists(queryClient, id ? [ANIME_ENTRIES.GetAnimeEntry.key, String(id)] : null, ANIME_LIST_KEYS)
            if (showToast) toast.success(tr("Progress updated", "Fortschritt aktualisiert"))
        },
    })
}

export function useUpdateAnimeRepeat(id: Id) {
    return useCoreMutation<boolean, UpdateAnimeRepeatInput>(ANIME_ENTRIES.UpdateAnimeEntryRepeat, { key: [id] })
}

export function useUpcomingEpisodes() {
    return useCoreQuery<UpcomingEpisodes>(ANIME_ENTRIES.GetUpcomingEpisodes)
}

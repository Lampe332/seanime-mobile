import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type { AddUnknownMediaInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { AnilistAnimeLists, AnimeLibrary, ScheduleItem } from "@/api/types"
import { useReloadAnilistLists } from "@/api/hooks/anilist.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"

const { ANIME_COLLECTION, LIBRARY_EXPLORER } = API_ENDPOINTS

export function useAnimeLibrary({ enabled }: { enabled?: boolean } = { enabled: true }) {
    return useCoreQuery<AnimeLibrary>(ANIME_COLLECTION.GetLibraryCollection, {
        enabled,
        // the core still looks for torrents of an episode: ask until it knows
        refetchInterval: ({ state }) => {
            const checking = state.data?.stream?.continueWatchingList?.some(episode => episode.torrentAvailability === "checking")
            return checking ? 1000 : false
        },
    })
}

export function useAddUnknownMedia() {
    const reload = useReload()
    const { mutate: refreshCollection } = useReloadAnilistLists()

    return useCoreMutation<AnilistAnimeLists, AddUnknownMediaInput>(ANIME_COLLECTION.AddUnknownMedia, {
        onSuccess: () => {
            toast.success(tr("Title added", "Titel hinzugefügt"))
            refreshCollection(undefined, { onSuccess: () => void reload(LIBRARY_EXPLORER.GetLibraryExplorerFileTree) })
        },
    })
}

export function useAnimeSchedule({ enabled }: { enabled?: boolean } = { enabled: true }) {
    return useCoreQuery<ScheduleItem[]>(ANIME_COLLECTION.GetAnimeCollectionSchedule, { enabled })
}

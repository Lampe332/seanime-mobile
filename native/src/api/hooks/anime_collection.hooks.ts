import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type { AddUnknownMedia_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { AL_AnimeCollection, Anime_LibraryCollection, Anime_ScheduleItem } from "@/api/generated/types"
import { useRefreshAnimeCollection } from "@/api/hooks/anilist.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"

const { ANIME_COLLECTION, LIBRARY_EXPLORER } = API_ENDPOINTS

export function useGetLibraryCollection({ enabled }: { enabled?: boolean } = { enabled: true }) {
    return useCoreQuery<Anime_LibraryCollection>(ANIME_COLLECTION.GetLibraryCollection, {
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
    const { mutate: refreshCollection } = useRefreshAnimeCollection()

    return useCoreMutation<AL_AnimeCollection, AddUnknownMedia_Variables>(ANIME_COLLECTION.AddUnknownMedia, {
        onSuccess: () => {
            toast.success(tr("Title added", "Titel hinzugefügt"))
            refreshCollection(undefined, { onSuccess: () => void reload(LIBRARY_EXPLORER.GetLibraryExplorerFileTree) })
        },
    })
}

export function useGetAnimeCollectionSchedule({ enabled }: { enabled?: boolean } = { enabled: true }) {
    return useCoreQuery<Anime_ScheduleItem[]>(ANIME_COLLECTION.GetAnimeCollectionSchedule, { enabled })
}

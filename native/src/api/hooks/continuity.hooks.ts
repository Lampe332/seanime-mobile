import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { UpdateContinuityWatchHistoryItem_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type {
    Anime_LibraryCollection,
    Continuity_WatchHistory,
    Continuity_WatchHistoryItem,
    Continuity_WatchHistoryItemResponse,
} from "@/api/generated/types"
import { logger } from "@/lib/helpers/debug"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import type { Nullish } from "@/types/common"
import { type QueryClient, useQueryClient } from "@tanstack/react-query"

const { GetContinuityWatchHistory, GetContinuityWatchHistoryItem, UpdateContinuityWatchHistoryItem } = API_ENDPOINTS.CONTINUITY
const LIBRARY_KEY = [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key]

export function useGetContinuityWatchHistory() {
    return useCoreQuery<Continuity_WatchHistory>(GetContinuityWatchHistory)
}

/** The history always; Home's row only for an anime that is not in it yet: one that is keeps its place */
export function refreshWatched(queryClient: QueryClient, mediaId: Nullish<number>): void {
    void queryClient.invalidateQueries({ queryKey: [GetContinuityWatchHistory.key] })
    const library = queryClient.getQueryData<Anime_LibraryCollection>(LIBRARY_KEY)
    if (!mediaId || !library) return
    const row = [...library.continueWatchingList ?? [], ...library.stream?.continueWatchingList ?? []]
    if (!row.some(episode => episode.baseAnime?.id === mediaId)) void queryClient.invalidateQueries({ queryKey: LIBRARY_KEY })
}

export function useUpdateContinuityWatchHistoryItem() {
    const queryClient = useQueryClient()
    return useCoreMutation<boolean, UpdateContinuityWatchHistoryItem_Variables>(UpdateContinuityWatchHistoryItem, {
        // the single item is left alone on purpose: the running player takes its start position from it
        onSuccess: (_data, variables) => refreshWatched(queryClient, variables.options.mediaId),
    })
}

/** The episode's entry when it was really started and is not as good as finished */
function openEpisode(history: Nullish<Continuity_WatchHistory>, mediaId: number, progressNumber: number): Continuity_WatchHistoryItem | undefined {
    const item = history?.[mediaId]
    if (!item?.currentTime || !item.duration || item.episodeNumber !== progressNumber) return undefined
    const share = item.currentTime / item.duration
    return share >= 0.05 && share < 0.9 ? item : undefined
}

export function getEpisodePercentageComplete(history: Nullish<Continuity_WatchHistory>, mediaId: number, progressNumber: number): number {
    const item = openEpisode(history, mediaId, progressNumber)
    return item ? Math.round(item.currentTime / item.duration * 100) : 0
}

export function getEpisodeMinutesRemaining(history: Nullish<Continuity_WatchHistory>, mediaId: number, progressNumber: number): number {
    const item = openEpisode(history, mediaId, progressNumber)
    return item ? Math.round((item.duration - item.currentTime) / 60) : 0
}

/** Where an episode goes on; 0: from the start */
export function resumePosition(item: Nullish<Continuity_WatchHistoryItem>, episodeNumber: Nullish<number>, playerDuration: Nullish<number>): number {
    if (!item?.currentTime || !item.duration || !playerDuration || !episodeNumber || item.episodeNumber !== episodeNumber) return 0
    const { currentTime, duration } = item
    return currentTime > 0 && currentTime < playerDuration && currentTime / duration <= 0.9 ? currentTime : 0
}

/** The native player settles its start position before the file is opened, so it waits for this answer */
export function useHandleCurrentMediaContinuity(mediaId: Nullish<number | string>) {
    const resumes = useServerStatus()?.settings?.library?.enableWatchContinuity
    const { data: watchHistory, isLoading, isFetching } = useCoreQuery<Continuity_WatchHistoryItemResponse>(GetContinuityWatchHistoryItem, {
        id: mediaId,
        enabled: !!resumes && !!mediaId,
    })

    function getEpisodeContinuitySeekTo(episodeNumber: Nullish<number>, _playerCurrentTime: Nullish<number>, playerDuration: Nullish<number>): number {
        const item = resumes && mediaId ? watchHistory?.item : undefined
        const currentTime = resumePosition(item, episodeNumber, playerDuration)
        if (currentTime) logger("CONTINUITY").info("Found last watched time", { currentTime, duration: item?.duration, episodeNumber })
        return currentTime
    }

    return {
        watchHistory,
        waitForWatchHistory: isLoading && !!resumes,
        watchHistoryFetching: isFetching,
        shouldWaitForWatchHistory: resumes,
        getEpisodeContinuitySeekTo,
    }
}

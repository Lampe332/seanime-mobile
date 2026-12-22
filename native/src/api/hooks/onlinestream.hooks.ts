import { buildSeaQuery, useServerMutation, useServerQuery, withTimeLimit } from "@/api/client/requests"
import React from "react"
import {
    GetOnlineStreamEpisodeList_Variables,
    GetOnlineStreamEpisodeSource_Variables,
    GetOnlinestreamMapping_Variables,
    OnlineStreamEmptyCache_Variables,
    OnlinestreamManualMapping_Variables,
    OnlinestreamManualSearch_Variables,
    RemoveOnlinestreamMapping_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import {
    HibikeOnlinestream_SearchResult,
    Nullish,
    Onlinestream_EpisodeListResponse,
    Onlinestream_EpisodeSource,
    Onlinestream_MappingResponse,
} from "@/api/generated/types"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { providerTimeoutMs } from "@/main/onlinestream/_lib/onlinestream-provider-trial"
import { EPISODE_LIST_LIMIT_MS } from "@/main/onlinestream/_lib/onlinestream-episode-wait"

function episodeListRequest(id: Nullish<string | number>, provider: Nullish<string>, dubbed: boolean) {
    return {
        endpoint: API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeList.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeList.methods[0],
        queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeList.key, String(id), provider, dubbed],
        data: {
            mediaId: Number(id),
            provider: provider!,
            dubbed,
        } satisfies GetOnlineStreamEpisodeList_Variables,
        // a hanging source ends in the page's "Provider error" instead of a skeleton for good
        timeLimit: { ms: EPISODE_LIST_LIMIT_MS, message: tr("The source did not answer in time. Try again or pick another source.", "Die Quelle hat nicht rechtzeitig geantwortet. Versuch es noch einmal oder nimm eine andere Quelle.") },
    }
}

export function useGetOnlineStreamEpisodeList(id: Nullish<string | number>, provider: Nullish<string>, dubbed: boolean) {
    return useServerQuery<Onlinestream_EpisodeListResponse, GetOnlineStreamEpisodeList_Variables>({
        ...episodeListRequest(id, provider, dubbed),
        enabled: !!id,
        muteError: true,
        gcTime: 0,
    })
}

/**
 * Fetches the episode list of useGetOnlineStreamEpisodeList (same key, same request, same time limit) without showing it:
 * the Sub/Dub switch checks the other audio's list first. The answer stays in the cache for a moment, so the page's
 * list query takes it over when the switch happens instead of loading it again.
 */
export function useFetchOnlineStreamEpisodeList() {
    const queryClient = useQueryClient()
    return React.useCallback((id: Nullish<string | number>, provider: Nullish<string>, dubbed: boolean) => {
        const { endpoint, method, queryKey, data, timeLimit } = episodeListRequest(id, provider, dubbed)
        return queryClient.fetchQuery<Onlinestream_EpisodeListResponse | undefined>({
            queryKey,
            queryFn: () => withTimeLimit(buildSeaQuery<Onlinestream_EpisodeListResponse, GetOnlineStreamEpisodeList_Variables>({ endpoint, method, data }), timeLimit),
            gcTime: 10_000,
        })
    }, [queryClient])
}

export function useGetOnlineStreamEpisodeSource(id: Nullish<string | number>,
    provider: Nullish<string>,
    episodeNumber: Nullish<number>,
    dubbed: boolean,
    enabled: boolean,
) {
    const queryKey = __getOnlineStreamEpisodeSourceQueryKey(id, provider, episodeNumber, dubbed)
    return useServerQuery<Onlinestream_EpisodeSource, GetOnlineStreamEpisodeSource_Variables>({
        endpoint: API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.methods[0],
        queryKey,
        data: {
            mediaId: Number(id),
            episodeNumber: episodeNumber!,
            dubbed: dubbed,
            provider: provider!,
        },
        enabled: enabled && !!provider,
        muteError: true,
        // CA2: a source that never answers ends in an error with "Retry"; a stream addon gets its longer time
        timeLimit: {
            ms: Math.max(EPISODE_LIST_LIMIT_MS, providerTimeoutMs(provider)),
            message: tr("The source did not answer in time. Try again or pick another source.", "Die Quelle hat nicht rechtzeitig geantwortet. Versuch es noch einmal oder nimm eine andere Quelle."),
        },
        gcTime: 0,
    })
}

function __getOnlineStreamEpisodeSourceQueryKey(id: Nullish<string | number>,
    provider: Nullish<string>,
    episodeNumber: Nullish<number>,
    dubbed: boolean,
) {
    return [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.key, String(id), provider, episodeNumber, dubbed] as const
}

export function useRefreshOnlineStreamEpisodeSource() {
    const qc = useQueryClient()

    return useServerMutation<Onlinestream_EpisodeSource, GetOnlineStreamEpisodeSource_Variables>({
        endpoint: API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.methods[0],
        mutationKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.key, "refresh"],
        onError: () => {},
        onSuccess: (data, variables) => {
            if (!data) return
            qc.setQueryData(
                __getOnlineStreamEpisodeSourceQueryKey(variables.mediaId, variables.provider, variables.episodeNumber, variables.dubbed),
                data,
            )
        },
    })
}

export function useOnlineStreamEmptyCache() {
    const qc = useQueryClient()

    return useServerMutation<boolean, OnlineStreamEmptyCache_Variables>({
        endpoint: API_ENDPOINTS.ONLINESTREAM.OnlineStreamEmptyCache.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.OnlineStreamEmptyCache.methods[0],
        mutationKey: [API_ENDPOINTS.ONLINESTREAM.OnlineStreamEmptyCache.key],
        onSuccess: async () => {
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlinestreamMapping.key] })
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeList.key] })
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.key] })
            toast.info(tr("Saved streams cleared", "Gespeicherte Streams geleert"))
        },
    })
}

//////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////

/** How long a manual match search waits for the source */
export const MANUAL_SEARCH_LIMIT_MS = 20_000

export function useOnlinestreamManualSearch(mId: number, provider: Nullish<string>) {
    return useServerMutation<HibikeOnlinestream_SearchResult[], OnlinestreamManualSearch_Variables>({
        endpoint: API_ENDPOINTS.ONLINESTREAM.OnlinestreamManualSearch.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.OnlinestreamManualSearch.methods[0],
        mutationKey: [API_ENDPOINTS.ONLINESTREAM.OnlinestreamManualSearch.key],
        // a source that cannot be reached ends in an error toast instead of a spinner for good (stress test 4.5.0 B-F5)
        timeLimit: { ms: MANUAL_SEARCH_LIMIT_MS, message: tr("The source did not answer in time. Try again or pick another source.", "Die Quelle hat nicht rechtzeitig geantwortet. Versuch es noch einmal oder nimm eine andere Quelle.") },
    })
}

export function useOnlinestreamManualMapping() {
    const qc = useQueryClient()
    return useServerMutation<boolean, OnlinestreamManualMapping_Variables>({
        endpoint: API_ENDPOINTS.ONLINESTREAM.OnlinestreamManualMapping.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.OnlinestreamManualMapping.methods[0],
        mutationKey: [API_ENDPOINTS.ONLINESTREAM.OnlinestreamManualMapping.key],
        onSuccess: () => {
            // not awaited: the match is saved, its sheet closes while the episodes load again
            toast.success(tr("Match saved", "Zuordnung gespeichert"))
            void qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlinestreamMapping.key] })
            void qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeList.key] })
            void qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.key] })
        },
    })
}

export function useGetOnlinestreamMapping(variables: Partial<GetOnlinestreamMapping_Variables>) {
    return useServerQuery<Onlinestream_MappingResponse, GetOnlinestreamMapping_Variables>({
        endpoint: API_ENDPOINTS.ONLINESTREAM.GetOnlinestreamMapping.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.GetOnlinestreamMapping.methods[0],
        queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlinestreamMapping.key, String(variables.mediaId), variables.provider],
        data: variables as GetOnlinestreamMapping_Variables,
        enabled: !!variables.provider && !!variables.mediaId,
    })
}

export function useRemoveOnlinestreamMapping() {
    const qc = useQueryClient()

    return useServerMutation<boolean, RemoveOnlinestreamMapping_Variables>({
        endpoint: API_ENDPOINTS.ONLINESTREAM.RemoveOnlinestreamMapping.endpoint,
        method: API_ENDPOINTS.ONLINESTREAM.RemoveOnlinestreamMapping.methods[0],
        mutationKey: [API_ENDPOINTS.ONLINESTREAM.RemoveOnlinestreamMapping.key],
        onSuccess: async () => {
            toast.info(tr("Match removed", "Zuordnung entfernt"))
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlinestreamMapping.key] })
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeList.key] })
            await qc.invalidateQueries({ queryKey: [API_ENDPOINTS.ONLINESTREAM.GetOnlineStreamEpisodeSource.key] })
        },
    })
}

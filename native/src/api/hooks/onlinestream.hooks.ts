import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import { type TimeLimit, useSeaQuery, withTimeLimit } from "@/api/client/requests"
import type {
    GetOnlinestreamMapping_Variables,
    GetOnlineStreamEpisodeSource_Variables,
    OnlinestreamManualMapping_Variables,
    OnlinestreamManualSearch_Variables,
    OnlineStreamEmptyCache_Variables,
    RemoveOnlinestreamMapping_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type {
    HibikeOnlinestream_SearchResult,
    Onlinestream_EpisodeListResponse,
    Onlinestream_EpisodeSource,
    Onlinestream_MappingResponse,
} from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { EPISODE_LIST_LIMIT_MS } from "@/main/onlinestream/_lib/onlinestream-episode-wait"
import { providerTimeoutMs } from "@/main/onlinestream/_lib/onlinestream-provider-trial"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"

const { ONLINESTREAM } = API_ENDPOINTS

type Id = Nullish<string | number>

export const MANUAL_SEARCH_LIMIT_MS = 20_000

export function sourceTimeLimit(ms: number): TimeLimit {
    return {
        ms,
        message: tr("The source did not answer in time. Try again or pick another source.", "Die Quelle hat nicht rechtzeitig geantwortet. Versuch es noch einmal oder nimm eine andere Quelle."),
    }
}

/** Key and body of the episode list, the same for the page's query and the look at the other audio track */
function episodeList(id: Id, provider: Nullish<string>, dubbed: boolean) {
    return { key: [String(id), provider, dubbed], data: { mediaId: Number(id), provider, dubbed } }
}

export function useGetOnlineStreamEpisodeList(id: Id, provider: Nullish<string>, dubbed: boolean) {
    return useCoreQuery<Onlinestream_EpisodeListResponse>(ONLINESTREAM.GetOnlineStreamEpisodeList, {
        ...episodeList(id, provider, dubbed),
        enabled: !!id,
        muteError: true,
        gcTime: 0,
        timeLimit: sourceTimeLimit(EPISODE_LIST_LIMIT_MS),
    })
}

/** Switching sub/dub looks at the other track first; the page's query then takes this answer from the cache */
export function useFetchOnlineStreamEpisodeList() {
    const queryClient = useQueryClient()
    const { seaFetch } = useSeaQuery()

    return useCallback((id: Id, provider: Nullish<string>, dubbed: boolean) => {
        const { key: route, endpoint, methods } = ONLINESTREAM.GetOnlineStreamEpisodeList
        const { key, data } = episodeList(id, provider, dubbed)
        return queryClient.fetchQuery<Onlinestream_EpisodeListResponse | undefined>({
            queryKey: [route, ...key],
            queryFn: () => withTimeLimit(seaFetch<Onlinestream_EpisodeListResponse>(endpoint, methods[0], data), sourceTimeLimit(EPISODE_LIST_LIMIT_MS)),
            gcTime: 10_000,
        })
    }, [queryClient, seaFetch])
}

const sourceKey = (id: Id, provider: Nullish<string>, episodeNumber: Nullish<number>, dubbed: boolean) => [String(id), provider, episodeNumber, dubbed]

export function useGetOnlineStreamEpisodeSource(id: Id, provider: Nullish<string>, episodeNumber: Nullish<number>, dubbed: boolean, enabled: boolean) {
    return useCoreQuery<Onlinestream_EpisodeSource>(ONLINESTREAM.GetOnlineStreamEpisodeSource, {
        key: sourceKey(id, provider, episodeNumber, dubbed),
        data: { mediaId: Number(id), episodeNumber, dubbed, provider },
        enabled: enabled && !!provider,
        muteError: true,
        gcTime: 0,
        // stream addons get more time (CA2)
        timeLimit: sourceTimeLimit(Math.max(EPISODE_LIST_LIMIT_MS, providerTimeoutMs(provider))),
    })
}

export function useRefreshOnlineStreamEpisodeSource() {
    const queryClient = useQueryClient()
    const route = ONLINESTREAM.GetOnlineStreamEpisodeSource

    return useCoreMutation<Onlinestream_EpisodeSource, GetOnlineStreamEpisodeSource_Variables>(route, {
        key: ["refresh"],
        onSuccess: (source, { mediaId, provider, episodeNumber, dubbed }) => {
            if (source) queryClient.setQueryData([route.key, ...sourceKey(mediaId, provider, episodeNumber, dubbed)], source)
        },
        onError: () => undefined,
    })
}

const MAPPED = [ONLINESTREAM.GetOnlinestreamMapping, ONLINESTREAM.GetOnlineStreamEpisodeList, ONLINESTREAM.GetOnlineStreamEpisodeSource]

export function useOnlineStreamEmptyCache() {
    const reload = useReload()
    return useCoreMutation<boolean, OnlineStreamEmptyCache_Variables>(ONLINESTREAM.OnlineStreamEmptyCache, {
        onSuccess: async () => {
            await reload(...MAPPED)
            toast.info(tr("Saved streams cleared", "Gespeicherte Streams geleert"))
        },
    })
}

export function useOnlinestreamManualSearch(_mId: number, _provider: Nullish<string>) {
    return useCoreMutation<HibikeOnlinestream_SearchResult[], OnlinestreamManualSearch_Variables>(ONLINESTREAM.OnlinestreamManualSearch, {
        timeLimit: sourceTimeLimit(MANUAL_SEARCH_LIMIT_MS),
    })
}

export function useOnlinestreamManualMapping() {
    const reload = useReload()
    return useCoreMutation<boolean, OnlinestreamManualMapping_Variables>(ONLINESTREAM.OnlinestreamManualMapping, {
        onSuccess: () => {
            toast.success(tr("Match saved", "Zuordnung gespeichert"))
            void reload(...MAPPED)
        },
    })
}

export function useGetOnlinestreamMapping(variables: Partial<GetOnlinestreamMapping_Variables>) {
    const { mediaId, provider } = variables
    return useCoreQuery<Onlinestream_MappingResponse>(ONLINESTREAM.GetOnlinestreamMapping, {
        key: [String(mediaId), provider],
        data: variables,
        enabled: !!mediaId && !!provider,
    })
}

export function useRemoveOnlinestreamMapping() {
    const reload = useReload()
    return useCoreMutation<boolean, RemoveOnlinestreamMapping_Variables>(ONLINESTREAM.RemoveOnlinestreamMapping, {
        onSuccess: async () => {
            toast.info(tr("Match removed", "Zuordnung entfernt"))
            await reload(...MAPPED)
        },
    })
}

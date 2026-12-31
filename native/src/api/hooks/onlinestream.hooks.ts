import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import { type TimeLimit, useSeaQuery, withTimeLimit } from "@/api/client/requests"
import type {
    PreferredStream,
    StreamMatchInput,
    StreamEpisodeSourceInput,
    SaveStreamMatchInput,
    SearchStreamMatchInput,
    ClearStreamCacheInput,
    RemoveStreamMatchInput,
} from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type {
    StreamMatch,
    OnlineEpisodeList,
    OnlineEpisodeSource,
    StreamMatchAnswer,
} from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"
import { createAheadLine } from "@/features/onlinestream/logic/onlinestream-ahead"
import { EPISODE_LIST_LIMIT_MS } from "@/features/onlinestream/logic/onlinestream-episode-wait"
import { completedSource } from "@/features/onlinestream/logic/onlinestream-partial"
import { providerTimeoutMs } from "@/features/onlinestream/logic/onlinestream-provider-trial"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect } from "react"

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

export function useStreamEpisodes(id: Id, provider: Nullish<string>, dubbed: boolean) {
    return useCoreQuery<OnlineEpisodeList>(ONLINESTREAM.GetOnlineStreamEpisodeList, {
        ...episodeList(id, provider, dubbed),
        enabled: !!id,
        muteError: true,
        gcTime: 0,
        timeLimit: sourceTimeLimit(EPISODE_LIST_LIMIT_MS),
    })
}

/** Switching sub/dub looks at the other track first; the page's query then takes this answer from the cache */
export function useFetchStreamEpisodes() {
    const queryClient = useQueryClient()
    const { seaFetch } = useSeaQuery()

    return useCallback((id: Id, provider: Nullish<string>, dubbed: boolean) => {
        const { key: route, endpoint, methods } = ONLINESTREAM.GetOnlineStreamEpisodeList
        const { key, data } = episodeList(id, provider, dubbed)
        return queryClient.fetchQuery<OnlineEpisodeList | undefined>({
            queryKey: [route, ...key],
            queryFn: () => withTimeLimit(seaFetch<OnlineEpisodeList>(endpoint, methods[0], data), sourceTimeLimit(EPISODE_LIST_LIMIT_MS)),
            gcTime: 10_000,
        })
    }, [queryClient, seaFetch])
}

const sourceKey = (id: Id, provider: Nullish<string>, episodeNumber: Nullish<number>, dubbed: boolean) => [String(id), provider, episodeNumber, dubbed]

/** The answer comes as soon as one server has something to play; the others follow into the same query */
export function useStreamEpisodeSource(id: Id, provider: Nullish<string>, episodeNumber: Nullish<number>, dubbed: boolean, enabled: boolean, prefer?: PreferredStream) {
    const query = useCoreQuery<OnlineEpisodeSource>(ONLINESTREAM.GetOnlineStreamEpisodeSource, {
        key: sourceKey(id, provider, episodeNumber, dubbed),
        data: { mediaId: Number(id), episodeNumber, dubbed, provider, acceptsPartial: true, prefer },
        enabled: enabled && !!provider,
        muteError: true,
        gcTime: 0,
        // stream addons get more time (CA2)
        timeLimit: sourceTimeLimit(Math.max(EPISODE_LIST_LIMIT_MS, providerTimeoutMs(provider))),
    })
    const queryClient = useQueryClient()
    const { seaFetch } = useSeaQuery()
    const partial = query.data?.partial ? query.data : null
    useEffect(() => {
        if (!partial) return
        const { key: route, endpoint, methods } = ONLINESTREAM.GetOnlineStreamEpisodeSource
        const queryKey = [route, ...sourceKey(id, provider, episodeNumber, dubbed)]
        const data = { mediaId: Number(id), episodeNumber, dubbed, provider }
        void completedSource(partial, () => seaFetch<OnlineEpisodeSource>(endpoint, methods[0], data)).then(source => {
            // asked anew meanwhile: that answer brings its own rest
            if (queryClient.getQueryData(queryKey) === partial) queryClient.setQueryData(queryKey, source)
        })
    }, [partial, id, provider, episodeNumber, dubbed, queryClient, seaFetch])
    return query
}

const aheadLine = createAheadLine()

/** Has the core look up an episode's source before the user wants it; it keeps the answer. False while another is on its way */
export function useFetchStreamSourceAhead() {
    const { seaFetch } = useSeaQuery()

    return useCallback((id: Id, provider: string, episodeNumber: number, dubbed: boolean) => {
        const { endpoint, methods } = ONLINESTREAM.GetOnlineStreamEpisodeSource
        return aheadLine(() => seaFetch(endpoint, methods[0], { mediaId: Number(id), episodeNumber, dubbed, provider, ahead: true }))
    }, [seaFetch])
}

export function useReloadStreamEpisodeSource() {
    const queryClient = useQueryClient()
    const route = ONLINESTREAM.GetOnlineStreamEpisodeSource

    return useCoreMutation<OnlineEpisodeSource, StreamEpisodeSourceInput>(route, {
        key: ["refresh"],
        onSuccess: (source, { mediaId, provider, episodeNumber, dubbed }) => {
            if (source) queryClient.setQueryData([route.key, ...sourceKey(mediaId, provider, episodeNumber, dubbed)], source)
        },
        onError: () => undefined,
    })
}

const MAPPED = [ONLINESTREAM.GetOnlinestreamMapping, ONLINESTREAM.GetOnlineStreamEpisodeList, ONLINESTREAM.GetOnlineStreamEpisodeSource]

export function useClearStreamCache() {
    const reload = useReload()
    return useCoreMutation<boolean, ClearStreamCacheInput>(ONLINESTREAM.OnlineStreamEmptyCache, {
        onSuccess: async () => {
            await reload(...MAPPED)
            toast.info(tr("Saved streams cleared", "Gespeicherte Streams geleert"))
        },
    })
}

export function useSearchStreamMatch(_mId: number, _provider: Nullish<string>) {
    return useCoreMutation<StreamMatch[], SearchStreamMatchInput>(ONLINESTREAM.OnlinestreamManualSearch, {
        timeLimit: sourceTimeLimit(MANUAL_SEARCH_LIMIT_MS),
    })
}

export function useSaveStreamMatch() {
    const reload = useReload()
    return useCoreMutation<boolean, SaveStreamMatchInput>(ONLINESTREAM.OnlinestreamManualMapping, {
        onSuccess: () => {
            toast.success(tr("Match saved", "Zuordnung gespeichert"))
            void reload(...MAPPED)
        },
    })
}

export function useStreamMatch(variables: Partial<StreamMatchInput>) {
    const { mediaId, provider } = variables
    return useCoreQuery<StreamMatchAnswer>(ONLINESTREAM.GetOnlinestreamMapping, {
        key: [String(mediaId), provider],
        data: variables,
        enabled: !!mediaId && !!provider,
    })
}

export function useRemoveStreamMatch() {
    const reload = useReload()
    return useCoreMutation<boolean, RemoveStreamMatchInput>(ONLINESTREAM.RemoveOnlinestreamMapping, {
        onSuccess: async () => {
            toast.info(tr("Match removed", "Zuordnung entfernt"))
            await reload(...MAPPED)
        },
    })
}

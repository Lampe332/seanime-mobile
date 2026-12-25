import { useServerQuery } from "@/api/client/requests"
import { TorrentSearchInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import { TorrentSearchAnswer } from "@/api/types"

export function useTorrentSearch(variables: TorrentSearchInput, enabled: boolean) {
    return useServerQuery<TorrentSearchAnswer, TorrentSearchInput>({
        endpoint: API_ENDPOINTS.TORRENT_SEARCH.SearchTorrent.endpoint,
        method: API_ENDPOINTS.TORRENT_SEARCH.SearchTorrent.methods[0],
        data: variables,
        queryKey: [API_ENDPOINTS.TORRENT_SEARCH.SearchTorrent.key, JSON.stringify(variables)],
        enabled: enabled,
        gcTime: variables.episodeNumber === 0 ? 0 : undefined,
    })
}

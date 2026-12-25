import { useServerQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/endpoints"
import { AnimeEpisodeList, Nullish } from "@/api/types"

export function useAnimeEpisodes(id: Nullish<number>) {
    return useServerQuery<AnimeEpisodeList>({
        endpoint: API_ENDPOINTS.ANIME.GetAnimeEpisodeCollection.endpoint.replace("{id}", String(id)),
        method: API_ENDPOINTS.ANIME.GetAnimeEpisodeCollection.methods[0],
        queryKey: [API_ENDPOINTS.ANIME.GetAnimeEpisodeCollection.key, String(id)],
        enabled: !!id,
    })
}

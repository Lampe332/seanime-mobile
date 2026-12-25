import { useServerMutation, useServerQuery } from "@/api/client/requests"
import type { AnilistAnime, AnimeSearchPage } from "@/api/types"
import { useQueryClient } from "@tanstack/react-query"
import { API_ENDPOINTS } from "@/api/endpoints"

// geschrieben nach: anilist.hooks.ts (useAnimeSearch) und core/tvmaze/tvmaze.ts (searchOtherSources)

type SearchOtherSourcesInput = { query: string }

/** The request of the search in the other sources (TVmaze): a trimmed query, asked only when there is one. */
export function otherSourcesSearchRequest(query: string, enabled: boolean = true) {
    const asked = query.trim()
    const route = API_ENDPOINTS.OTHER_SOURCES.SearchOtherSources
    return {
        endpoint: route.endpoint,
        method: route.methods[0],
        queryKey: [route.key, asked.toLowerCase()],
        data: { query: asked } satisfies SearchOtherSourcesInput,
        enabled: enabled && asked.length > 0,
        // a failed search only leaves the extra group out, without a toast
        muteError: true,
        staleTime: 10 * 60 * 1000,
    }
}

/** Titles of the other sources (TVmaze) for a search, in the form of AniList's search (negative ids). */
export function useSearchOtherSources(query: string, enabled: boolean = true) {
    return useServerQuery<AnimeSearchPage, SearchOtherSourcesInput>(otherSourcesSearchRequest(query, enabled))
}

type SaveMyShowsInput = { mediaId: number, listed: boolean }

/** "My shows": the titles of the other sources kept on the device (negative ids). */
export function useMyShows() {
    const route = API_ENDPOINTS.OTHER_SOURCES.GetMyShows
    return useServerQuery<AnilistAnime[]>({ endpoint: route.endpoint, method: route.methods[0], queryKey: [route.key], muteError: true })
}

/** Adds a title of the other sources to "My shows" or takes it out. */
export function useSaveMyShows() {
    const queryClient = useQueryClient()
    const route = API_ENDPOINTS.OTHER_SOURCES.UpdateMyShows
    return useServerMutation<boolean, SaveMyShowsInput>({
        endpoint: route.endpoint,
        method: route.methods[0],
        mutationKey: [route.key],
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.OTHER_SOURCES.GetMyShows.key] })
        },
    })
}

import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { QueryClient, QueryKey } from "@tanstack/react-query"

/** What shows the anime lists, besides the page of the changed title */
export const ANIME_LIST_KEYS: QueryKey[] = [
    [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key],
    [API_ENDPOINTS.ANILIST.GetAnimeCollection.key],
    [API_ENDPOINTS.ANILIST.GetRawAnimeCollection.key],
    [API_ENDPOINTS.ANILIST.GetRawAnimeCollectionTags.key],
]

export const MANGA_LIST_KEYS: QueryKey[] = [
    [API_ENDPOINTS.MANGA.GetMangaCollection.key],
    [API_ENDPOINTS.MANGA.GetRawAnilistMangaCollection.key],
    [API_ENDPOINTS.MANGA.GetRawAnilistMangaCollectionTags.key],
]

/** Reads all of them again at the same time */
export async function reloadAll(queryClient: QueryClient, keys: QueryKey[]): Promise<void> {
    await Promise.all(keys.map(queryKey => queryClient.invalidateQueries({ queryKey })))
}

/**
 * After a change of one title: its open page first and waited for, so that the tick of an episode is there at once; then
 * the lists, all together and not waited for (they ask AniList), so that the next tap is not held up by them.
 */
export async function reloadTitleThenLists(queryClient: QueryClient, title: QueryKey | null, lists: QueryKey[]): Promise<void> {
    if (title) await queryClient.invalidateQueries({ queryKey: title })
    void reloadAll(queryClient, lists)
}

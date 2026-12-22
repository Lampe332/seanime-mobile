// geschrieben nach: api/hooks/anilist.hooks.ts (useRefreshAnimeCollection, COLLECTION_STALE_TIME) und main/client-providers.tsx (refetchOnWindowFocus aus)

import type { QueryClient } from "@tanstack/react-query"
import { API_ENDPOINTS } from "@/api/generated/endpoints"

const LIST_KEYS = [
    API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key,
    API_ENDPOINTS.ANILIST.GetAnimeCollection.key,
    API_ENDPOINTS.ANILIST.GetRawAnimeCollection.key,
    API_ENDPOINTS.MANGA.GetRawAnilistMangaCollection.key,
    API_ENDPOINTS.MANGA.GetMangaCollection.key,
]

/** As COLLECTION_STALE_TIME of the list hooks */
const STALE_TIME = 2 * 60_000

/**
 * Reads the lists on screen again when the app comes back to the front, so a change made on the list's website shows.
 * Only those older than their stale time, so going back and forth asks the list service nothing. Judged by the clock:
 * the timers that mark a query stale stand still while the app is in the background.
 */
export async function refreshListsAtFront(client: QueryClient): Promise<void> {
    await Promise.all(LIST_KEYS.map(key => client.refetchQueries({ queryKey: [key], type: "active", predicate: query => query.isStaleByTime(STALE_TIME) })))
}

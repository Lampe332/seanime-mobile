import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { WSEvents } from "@/lib/server/ws-events"
import { useReloadOn } from "@/main/_listeners/use-reload-on"

const { ANILIST, ANIME_COLLECTION, ANIME_ENTRIES, LIBRARY_EXPLORER, MANGA } = API_ENDPOINTS

const SHOWS_ANIME_LISTS = [
    ANIME_COLLECTION.GetLibraryCollection,
    ANILIST.GetAnimeCollection,
    ANILIST.GetRawAnimeCollection,
    ANILIST.GetRawAnimeCollectionTags,
    ANILIST.AnilistListMissedSequels,
    ANIME_ENTRIES.GetAnimeEntry,
    ANIME_ENTRIES.GetMissingEpisodes,
    ANIME_COLLECTION.GetAnimeCollectionSchedule,
    LIBRARY_EXPLORER.GetLibraryExplorerFileTree,
]
const SHOWS_MANGA_LISTS = [
    MANGA.GetRawAnilistMangaCollection,
    MANGA.GetRawAnilistMangaCollectionTags,
    MANGA.GetMangaCollection,
    MANGA.GetMangaEntry,
]

/** Reloads what shows the user's lists once the core has fetched them again */
export function useAnimeCollectionListener() {
    useReloadOn(WSEvents.REFRESHED_ANILIST_ANIME_COLLECTION, SHOWS_ANIME_LISTS)
    useReloadOn(WSEvents.REFRESHED_MISSED_SEQUELS, [ANILIST.AnilistListMissedSequels])
    useReloadOn(WSEvents.REFRESHED_ANILIST_MANGA_COLLECTION, SHOWS_MANGA_LISTS)
}

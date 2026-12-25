import { API_ENDPOINTS } from "@/api/endpoints"
import { useReloadOn } from "@/shell/listeners/use-reload-on"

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
    useReloadOn("refreshed-anilist-anime-collection", SHOWS_ANIME_LISTS)
    useReloadOn("refreshed-missed-sequels", [ANILIST.AnilistListMissedSequels])
    useReloadOn("refreshed-anilist-manga-collection", SHOWS_MANGA_LISTS)
}

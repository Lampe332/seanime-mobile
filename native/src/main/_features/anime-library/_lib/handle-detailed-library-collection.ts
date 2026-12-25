import { useAnimeListTags } from "@/api/hooks/anilist.hooks"
import { useAnimeLibrary } from "@/api/hooks/anime_collection.hooks"
import { useWatchPositions } from "@/api/hooks/continuity.hooks"
import { type CollectionParams, DEFAULT_ANIME_COLLECTION_PARAMS, filterAnimeCollectionEntries } from "@/lib/helpers/filtering"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { arrangeLibraryLists } from "@/main/_features/anime-library/_lib/library-lists"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { useMemo } from "react"

/** The lists of Home's "Anime on this device" */
export function useHandleDetailedLibraryCollection({ enabled = true }: { enabled?: boolean } = {}) {
    const { data } = useAnimeLibrary({ enabled })
    const { data: watchHistory } = useWatchPositions()
    const { data: tags } = useAnimeListTags()
    const showAdult = useServerStatus()?.settings?.anilist?.enableAdultContent
    const sorting = useThemeSettings().animeLibraryCollectionDefaultSorting as CollectionParams<"anime">["sorting"]

    const libraryCollectionList = useMemo(() => {
        const params = { ...DEFAULT_ANIME_COLLECTION_PARAMS, sorting }
        return arrangeLibraryLists(data?.lists, entries =>
            filterAnimeCollectionEntries(entries, params, showAdult, data?.continueWatchingList, watchHistory, tags))
    }, [data, sorting, showAdult, watchHistory, tags])

    return { libraryCollectionList }
}

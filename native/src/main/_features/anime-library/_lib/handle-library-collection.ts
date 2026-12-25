import type { Anime_Episode } from "@/api/generated/types"
import { useGetLibraryCollection } from "@/api/hooks/anime_collection.hooks"
import { useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import {
    type CollectionParams,
    DEFAULT_ANIME_COLLECTION_PARAMS,
    filterAnimeCollectionEntries,
    sortContinueWatchingEntries,
} from "@/lib/helpers/filtering"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { animeLibraryCollectionAtom } from "@/main/_atoms/anime-library-collection.atoms"
import { arrangeLibraryLists, withStreamedAnime } from "@/main/_features/anime-library/_lib/library-lists"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { useAtomValue, useSetAtom } from "jotai"
import { atomWithImmer } from "jotai-immer"
import { useEffect, useMemo } from "react"

type Params = CollectionParams<"anime">

export const __mainLibrary_paramsAtom = atomWithImmer<Params>({
    ...DEFAULT_ANIME_COLLECTION_PARAMS,
    sorting: "TITLE",
    continueWatchingOnly: false,
})

export type HandleLibraryCollectionProps = ReturnType<typeof useHandleLibraryCollection>

/** Everything Home shows of the library, with what is only streamed merged in */
export function useHandleLibraryCollection() {
    const { data: answer, isLoading } = useGetLibraryCollection()
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const anilist = useServerStatus()?.settings?.anilist
    const showAdult = anilist?.enableAdultContent
    const hideAdultEpisodes = !showAdult || !!anilist?.blurAdultContent
    const theme = useThemeSettings()
    const sorting = theme.animeLibraryCollectionDefaultSorting as Params["sorting"]
    const episodeSorting = theme.continueWatchingDefaultSorting as Parameters<typeof sortContinueWatchingEntries>[1]
    const params = useAtomValue(__mainLibrary_paramsAtom)
    const { continueWatchingOnly } = params

    const data = useMemo(() => withStreamedAnime(answer), [answer])
    const episodes = useMemo<Anime_Episode[]>(
        () => [...data?.continueWatchingList ?? [], ...data?.stream?.continueWatchingList ?? []],
        [data],
    )

    const publish = useSetAtom(animeLibraryCollectionAtom)
    useEffect(() => {
        if (data) publish(data)
    }, [data, publish])

    const libraryCollectionList = useMemo(() => arrangeLibraryLists(data?.lists, entries => {
        const pick = (onlyWatching: boolean) => filterAnimeCollectionEntries(
            entries,
            { ...DEFAULT_ANIME_COLLECTION_PARAMS, sorting, continueWatchingOnly: onlyWatching },
            showAdult,
            episodes,
            watchHistory,
        )
        const picked = pick(continueWatchingOnly)
        // the switch must not make a whole list vanish
        return continueWatchingOnly && !picked.length ? pick(false) : picked
    }), [data, episodes, sorting, continueWatchingOnly, showAdult, watchHistory])

    const filteredLibraryCollectionList = useMemo(() => arrangeLibraryLists(data?.lists, entries =>
        filterAnimeCollectionEntries(entries, { ...params, sorting }, showAdult, data?.continueWatchingList, watchHistory),
    ), [data, params, sorting, showAdult, watchHistory])

    const continueWatchingList = useMemo(() => {
        if (!data?.continueWatchingList) return []
        const library = libraryCollectionList.flatMap(list => list.entries ?? [])
        const sorted = sortContinueWatchingEntries(episodes, episodeSorting, library, watchHistory)
        return hideAdultEpisodes ? sorted.filter(episode => episode.baseAnime?.isAdult === false) : sorted
    }, [data, episodes, episodeSorting, libraryCollectionList, watchHistory, hideAdultEpisodes])

    const streamingMediaIds = useMemo(() => data?.stream?.anime?.map(anime => anime.id) ?? [], [data])

    return {
        isLoading,
        libraryCollectionList,
        filteredLibraryCollectionList,
        continueWatchingList,
        unmatchedGroups: data?.unmatchedGroups ?? [],
        unknownGroups: data?.unknownGroups ?? [],
        ignoredLocalFiles: data?.ignoredLocalFiles ?? [],
        streamingMediaIds,
        hasEntries: libraryCollectionList.some(list => !!list.entries?.length),
        isNakamaLibrary: !!data?.lists?.some(list => list.entries?.some(entry => !!entry.nakamaLibraryData)),
    }
}

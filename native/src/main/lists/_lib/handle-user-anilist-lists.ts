import { AL_AnimeCollection_MediaListCollection_Lists, AL_MediaListStatus } from "@/api/generated/types"
import { useGetRawAnimeCollection } from "@/api/hooks/anilist.hooks"
import { useGetRawAnilistMangaCollection } from "@/api/hooks/manga.hooks"
import { DEFAULT_COLLECTION_PARAMS, filterEntriesByTitle, filterListEntries } from "@/lib/helpers/filtering"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { useAtom } from "jotai"
import { atomWithImmer } from "jotai-immer"
import React from "react"

type UserList = AL_AnimeCollection_MediaListCollection_Lists

export const __myLists_selectedTypeAtom = atomWithImmer<"anime" | "manga" | "stats">("anime")

/** The user's AniList lists, best score first, split by status */
export function useHandleUserAnilistLists(debouncedSearchInput: string, type?: "anime" | "manga") {
    const serverStatus = useServerStatus()
    const showAdult = serverStatus?.settings?.anilist?.enableAdultContent
    const mangaEnabled = serverStatus?.settings?.library?.enableManga

    const [selectedType, setSelectedType] = useAtom(__myLists_selectedTypeAtom)
    React.useEffect(() => {
        if (selectedType === "manga" && !mangaEnabled) setSelectedType("anime")
    }, [mangaEnabled])

    const { data: anime } = useGetRawAnimeCollection()
    const { data: manga } = useGetRawAnilistMangaCollection()
    const isManga = (type ?? selectedType) === "manga"
    const lists = (isManga ? manga : anime)?.MediaListCollection?.lists as UserList[] | undefined

    const sorted = React.useMemo(() => lists?.filter(Boolean).map(({ name, isCustomList, status, entries }): UserList => ({
        name, isCustomList, status, entries: filterListEntries("anime", entries, DEFAULT_COLLECTION_PARAMS, showAdult),
    })), [lists, showAdult])

    return React.useMemo(() => {
        const found = sorted?.map(list => ({ ...list, entries: filterEntriesByTitle(list.entries, debouncedSearchInput) }))
        const withStatus = (status: AL_MediaListStatus) => found?.find(list => list.status === status)
        return {
            currentList: withStatus("CURRENT"),
            repeatingList: withStatus("REPEATING"),
            planningList: withStatus("PLANNING"),
            pausedList: withStatus("PAUSED"),
            completedList: withStatus("COMPLETED"),
            droppedList: withStatus("DROPPED"),
            customLists: found?.filter(list => list.isCustomList),
        }
    }, [sorted, debouncedSearchInput])
}

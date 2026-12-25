import type { AL_AnimeCollection, Anime_EntryListData } from "@/api/generated/types"
import { useGetAnimeCollection } from "@/api/hooks/anilist.hooks"
import { __anilist_userAnimeListDataAtom, __anilist_userAnimeMediaAtom } from "@/main/_atoms/anilist.atoms"
import type { Nullish } from "@/types/common"
import { atom, useAtomValue, useSetAtom } from "jotai"
import { selectAtom } from "jotai/utils"
import { useEffect, useMemo } from "react"

type FuzzyDate = { year?: number, month?: number, day?: number }

/** AniList lets the user leave parts of a date out; without a month it says too little */
function isoDate(date: FuzzyDate | undefined): string | undefined {
    return date?.year && date.month ? new Date(date.year, date.month - 1, date.day || 1).toISOString() : undefined
}

export function readAnimeCollection(collection: AL_AnimeCollection) {
    const entries = (collection.MediaListCollection?.lists ?? []).flatMap(list => list?.entries ?? []).filter(entry => !!entry?.media)
    const listData: Record<string, Anime_EntryListData> = {}
    for (const { media, status, progress, score, startedAt, completedAt } of entries) {
        listData[String(media!.id)] = {
            status,
            progress: progress || 0,
            score: score || 0,
            startedAt: isoDate(startedAt),
            completedAt: isoDate(completedAt),
        }
    }
    return { media: entries.map(entry => entry.media!), listData }
}

export function useAnimeCollectionLoader(): null {
    const { data } = useGetAnimeCollection()
    const setMedia = useSetAtom(__anilist_userAnimeMediaAtom)
    const setListData = useSetAtom(__anilist_userAnimeListDataAtom)

    useEffect(() => {
        if (!data) return
        const { media, listData } = readAnimeCollection(data)
        setMedia(media)
        setListData(listData)
    }, [data, setMedia, setListData])

    return null
}

const nothingAtom = atom(undefined)

// every reload builds new objects, so a card compares what is in them
const sameListData = (a: Anime_EntryListData | undefined, b: Anime_EntryListData | undefined) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** The user's list entry of one anime. Not `enabled`: no subscription, so the many cards that need none stay still. */
export function useAnilistUserAnimeListData(mId: Nullish<number | string>, enabled = true): Anime_EntryListData | undefined {
    const entryAtom = useMemo(() => enabled
        ? selectAtom(__anilist_userAnimeListDataAtom, (all): Anime_EntryListData | undefined => all[String(mId)], sameListData)
        : nothingAtom, [mId, enabled])
    return useAtomValue(entryAtom)
}

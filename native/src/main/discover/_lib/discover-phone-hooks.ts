import { type CoreRoute, useCoreQuery } from "@/api/client/core-hooks"
import { API_ENDPOINTS } from "@/api/endpoints"
import { useGetRawAnimeCollection } from "@/api/hooks/anilist.hooks"
import type {
    AL_AnimeDetailsById_Media,
    AL_BaseAnime,
    AL_ListAnime,
    AL_ListManga,
    AL_ListRecentAnime,
    Anime_EntryLibraryData,
    Anime_EntryListData,
    Manga_EntryListData,
} from "@/api/types"
import type { AnilistListAnime_Variables, AnilistListManga_Variables, AnilistListRecentAiringAnime_Variables } from "@/api/types/variables"
import { getEntryPreloadStaleTime } from "@/lib/entry-preloader"
import { getAnimeLibraryEntryAtom } from "@/main/_atoms/anime-library-collection.atoms"
import { getMangaCollectionEntryAtom } from "@/main/_atoms/manga-collection.atoms"
import { useAnilistUserAnimeListData } from "@/main/_hooks/anilist-collection-loader"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { type Atom, useAtomValue } from "jotai"
import { useMemo } from "react"
import { becauseFetchCount, type BecauseRow, becauseRows, type BecauseSource, listedIds, pickSources } from "./because-you-watched"

const { ANILIST, MANGA } = API_ENDPOINTS

/** The core itself keeps these lists for 10 minutes */
const ROW_STALE_MS = 5 * 60_000

/** Same cache as the shared hooks, but silent: the screen shows an error in the row itself */
function useRowQuery<R>(route: CoreRoute, enabled: boolean, data?: object, key: unknown[] = []) {
    return useCoreQuery<R>(route, { key, data, enabled, muteError: true, staleTime: ROW_STALE_MS })
}

export function usePhoneListAnime(variables: AnilistListAnime_Variables, enabled: boolean) {
    return useRowQuery<AL_ListAnime>(ANILIST.AnilistListAnime, enabled, variables, [variables])
}

export function usePhoneListManga(variables: AnilistListManga_Variables, enabled: boolean) {
    return useRowQuery<AL_ListManga>(MANGA.AnilistListManga, enabled, variables, [variables])
}

export function usePhoneRecentAiring(variables: AnilistListRecentAiringAnime_Variables, enabled: boolean) {
    return useRowQuery<AL_ListRecentAnime>(ANILIST.AnilistListRecentAiringAnime, enabled, variables, [JSON.stringify(variables)])
}

export function usePhoneMissedSequels(enabled: boolean) {
    return useRowQuery<AL_BaseAnime[]>(ANILIST.AnilistListMissedSequels, enabled)
}

// --- "Because you watched"

type Recommendations = BecauseSource["recommendations"]

/** undefined while loading or not asked yet, null when there is nothing to come */
function useRecommendations(source: AL_BaseAnime | undefined, allowed: boolean): Recommendations {
    const id = source?.id
    const { data, isError, isFetching, isPaused } = useCoreQuery<AL_AnimeDetailsById_Media>(ANILIST.GetAnilistAnimeDetails, {
        id,
        enabled: !!id && allowed,
        muteError: true,
        staleTime: getEntryPreloadStaleTime("anime", id),
    })
    const failed = !data && ((isError && !isFetching) || isPaused)
    return useMemo(() => {
        if (failed) return null
        return data && (data.recommendations?.edges ?? []).map(edge => edge?.node?.mediaRecommendation)
    }, [data, failed])
}

export function useBecauseYouWatched(): BecauseRow[] {
    const lists = useGetRawAnimeCollection().data?.MediaListCollection?.lists
    const allowAdult = !!useServerStatus()?.settings?.anilist?.enableAdultContent
    const sources = useMemo(() => pickSources(lists, allowAdult), [lists, allowAdult])
    const listed = useMemo(() => listedIds(lists), [lists])

    // one after the other, and only while the earlier ones do not fill the rows
    const needsMore = (...earlier: Recommendations[]) => becauseFetchCount([...earlier, undefined], listed, allowAdult) > earlier.length
    const first = useRecommendations(sources[0], true)
    const second = useRecommendations(sources[1], needsMore(first))
    const third = useRecommendations(sources[2], needsMore(first, second))
    const fourth = useRecommendations(sources[3], needsMore(first, second, third))
    const fifth = useRecommendations(sources[4], needsMore(first, second, third, fourth))
    const sixth = useRecommendations(sources[5], needsMore(first, second, third, fourth, fifth))

    return useMemo(() => {
        const results = [first, second, third, fourth, fifth, sixth].slice(0, sources.length)
        const asked = sources.slice(0, becauseFetchCount(results, listed, allowAdult))
        return becauseRows(asked.map((source, i) => ({ source, recommendations: results[i] })), listed, allowAdult)
    }, [first, second, third, fourth, fifth, sixth, sources, listed, allowAdult])
}

// --- list state of a card

type EntryState = { listData?: Anime_EntryListData | Manga_EntryListData, libraryData?: Anime_EntryLibraryData }

export function useDiscoverEntry(type: "anime" | "manga", mediaId: number): EntryState {
    const isAnime = type === "anime"
    const entryAtom: Atom<EntryState | undefined> = isAnime ? getAnimeLibraryEntryAtom(mediaId) : getMangaCollectionEntryAtom(mediaId)
    const entry = useAtomValue(entryAtom)
    const animeListData = useAnilistUserAnimeListData(mediaId, isAnime)
    return {
        listData: animeListData ?? entry?.listData,
        libraryData: isAnime ? entry?.libraryData : undefined,
    }
}

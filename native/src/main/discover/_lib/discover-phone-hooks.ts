import { useServerQuery } from "@/api/client/requests"
import { AnilistListAnime_Variables, AnilistListManga_Variables, AnilistListRecentAiringAnime_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import {
    AL_AnimeDetailsById_Media,
    AL_BaseAnime,
    AL_ListAnime,
    AL_ListManga,
    AL_ListRecentAnime,
    Anime_EntryLibraryData,
    Anime_EntryListData,
    Manga_EntryListData,
} from "@/api/generated/types"
import { useGetRawAnimeCollection } from "@/api/hooks/anilist.hooks"
import { getEntryPreloadStaleTime } from "@/lib/entry-preloader"
import { getAnimeLibraryEntryAtom } from "@/main/_atoms/anime-library-collection.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { becauseFetchCount, becauseRows, type BecauseRow, type BecauseSource, listedIds, pickSources } from "@/main/discover/_lib/because-you-watched"
import { getMangaCollectionEntryAtom } from "@/main/_atoms/manga-collection.atoms"
import { useAnilistUserAnimeListData } from "@/main/_hooks/anilist-collection-loader"
import { Atom } from "jotai"
import { useAtomValue } from "jotai/react"
import React from "react"

/*
 * The AniList queries of the shared hooks (useAnilistListAnime, useAnilistListManga, useAnilistListRecentAiringAnime,
 * useAnilistListMissedSequels) with the same keys, so Home and Discover share the cache, but without the error toast:
 * the phone screen says what failed in the row itself.
 */

/**
 * A row shown again within this time (tab switches, a genre picked again, back from an entry page) comes from the cache
 * instead of asking again on every mount; the server keeps these AniList answers for 10 minutes anyway.
 */
const ROW_STALE_TIME = 5 * 60_000

export function usePhoneListAnime(variables: AnilistListAnime_Variables, enabled: boolean) {
    return useServerQuery<AL_ListAnime, AnilistListAnime_Variables>({
        endpoint: API_ENDPOINTS.ANILIST.AnilistListAnime.endpoint,
        method: API_ENDPOINTS.ANILIST.AnilistListAnime.methods[0],
        queryKey: [API_ENDPOINTS.ANILIST.AnilistListAnime.key, variables],
        data: variables,
        enabled,
        muteError: true,
        staleTime: ROW_STALE_TIME,
    })
}

export function usePhoneListManga(variables: AnilistListManga_Variables, enabled: boolean) {
    return useServerQuery<AL_ListManga, AnilistListManga_Variables>({
        endpoint: API_ENDPOINTS.MANGA.AnilistListManga.endpoint,
        method: API_ENDPOINTS.MANGA.AnilistListManga.methods[0],
        queryKey: [API_ENDPOINTS.MANGA.AnilistListManga.key, variables],
        data: variables,
        enabled,
        muteError: true,
        staleTime: ROW_STALE_TIME,
    })
}

export function usePhoneRecentAiring(variables: AnilistListRecentAiringAnime_Variables, enabled: boolean) {
    return useServerQuery<AL_ListRecentAnime, AnilistListRecentAiringAnime_Variables>({
        endpoint: API_ENDPOINTS.ANILIST.AnilistListRecentAiringAnime.endpoint,
        method: API_ENDPOINTS.ANILIST.AnilistListRecentAiringAnime.methods[0],
        queryKey: [API_ENDPOINTS.ANILIST.AnilistListRecentAiringAnime.key, JSON.stringify(variables)],
        data: variables,
        enabled,
        muteError: true,
        staleTime: ROW_STALE_TIME,
    })
}

export function usePhoneMissedSequels(enabled: boolean) {
    return useServerQuery<AL_BaseAnime[]>({
        endpoint: API_ENDPOINTS.ANILIST.AnilistListMissedSequels.endpoint,
        method: API_ENDPOINTS.ANILIST.AnilistListMissedSequels.methods[0],
        queryKey: [API_ENDPOINTS.ANILIST.AnilistListMissedSequels.key],
        enabled,
        muteError: true,
        staleTime: ROW_STALE_TIME,
    })
}

/**
 * An anime's details as the entry page asks for them (same endpoint and key, so both share the cache and the core keeps
 * them for offline), without the error toast: a "Because you watched" row that fails just stays away.
 */
function useSourceDetails(id: number | undefined, enabled: boolean) {
    return useServerQuery<AL_AnimeDetailsById_Media>({
        endpoint: API_ENDPOINTS.ANILIST.GetAnilistAnimeDetails.endpoint.replace("{id}", String(id)),
        method: API_ENDPOINTS.ANILIST.GetAnilistAnimeDetails.methods[0],
        queryKey: [API_ENDPOINTS.ANILIST.GetAnilistAnimeDetails.key, String(id)],
        enabled: !!id && enabled,
        muteError: true,
        staleTime: getEntryPreloadStaleTime("anime", id),
    })
}

type DetailsQuery = { data: AL_AnimeDetailsById_Media | null | undefined, isError: boolean, isFetching: boolean, isPaused: boolean }

/** AniList's recommendations of one source: undefined while they load, null when the request failed or waits offline */
function useRecommendations(query: DetailsQuery): BecauseSource["recommendations"] {
    const { data } = query
    const gone = data === undefined && ((query.isError && !query.isFetching) || query.isPaused)
    return React.useMemo(() => {
        if (data === undefined) return gone ? null : undefined
        return (data?.recommendations?.edges ?? []).map(edge => edge?.node?.mediaRecommendation as AL_BaseAnime | undefined)
    }, [data, gone])
}

/** One candidate's recommendations, asked for only when `enabled`; undefined before that, like while loading */
function useCandidate(id: number | undefined, enabled: boolean) {
    return useRecommendations(useSourceDetails(id, enabled))
}

/**
 * The "Because you watched" rows (because-you-watched.ts): up to six anime the user finished lately, from the lists
 * Discover reads anyway, asked for in turn (becauseFetchCount: the next only while the earlier ones give fewer than two
 * rows), one details request a candidate. Six fixed hook calls, each switched on by what the ones before it gave.
 */
export function useBecauseYouWatched(): BecauseRow[] {
    const lists = useGetRawAnimeCollection().data?.MediaListCollection?.lists
    const allowAdult = !!useServerStatus()?.settings?.anilist?.enableAdultContent
    const sources = React.useMemo(() => pickSources(lists, allowAdult), [lists, allowAdult])
    const listed = React.useMemo(() => listedIds(lists), [lists])
    const wants = (before: BecauseSource["recommendations"][]) => becauseFetchCount([...before, undefined], listed, allowAdult) > before.length
    const r0 = useCandidate(sources[0]?.id, true)
    const r1 = useCandidate(sources[1]?.id, wants([r0]))
    const r2 = useCandidate(sources[2]?.id, wants([r0, r1]))
    const r3 = useCandidate(sources[3]?.id, wants([r0, r1, r2]))
    const r4 = useCandidate(sources[4]?.id, wants([r0, r1, r2, r3]))
    const r5 = useCandidate(sources[5]?.id, wants([r0, r1, r2, r3, r4]))
    return React.useMemo(() => {
        const results = [r0, r1, r2, r3, r4, r5].slice(0, sources.length)
        const asked = becauseFetchCount(results, listed, allowAdult)
        return becauseRows(sources.slice(0, asked).map((source, index) => ({ source, recommendations: results[index] })), listed, allowAdult)
    }, [sources, listed, allowAdult, r0, r1, r2, r3, r4, r5])
}

export type DiscoverListData = Anime_EntryListData | Manga_EntryListData

/**
 * The user's entry for a card, read like MediaEntryCard reads it: list data from the AniList collection, else the
 * library collections; the anime library data (files, unwatched episodes).
 */
export function useDiscoverEntry(type: "anime" | "manga", mediaId: number): { listData?: DiscoverListData, libraryData?: Anime_EntryLibraryData } {
    const entryAtom = React.useMemo(() => (type === "anime" ? getAnimeLibraryEntryAtom(mediaId) : getMangaCollectionEntryAtom(mediaId)) as Atom<{
        listData?: DiscoverListData
        libraryData?: Anime_EntryLibraryData
    } | undefined>, [type, mediaId])
    const entry = useAtomValue(entryAtom)
    const fromAnilist = useAnilistUserAnimeListData(mediaId, type === "anime")
    return { listData: (type === "anime" ? fromAnilist : undefined) ?? entry?.listData, libraryData: type === "anime" ? entry?.libraryData : undefined }
}

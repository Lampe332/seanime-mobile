import { addressOf, type CoreRoute, useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import { buildSeaQuery, type SeaError } from "@/api/client/requests"
import type {
    AnilistListAnime_Variables,
    AnilistListRecentAiringAnime_Variables,
    DeleteAnilistListEntry_Variables,
    EditAnilistListEntry_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type {
    AL_AnimeCollection,
    AL_AnimeDetailsById_Media,
    AL_BaseAnime,
    AL_ListAnime,
    AL_ListRecentAnime,
    AL_Stats,
    AL_StudioDetails,
} from "@/api/generated/types"
import { joinDetailPages, nextDetailPage } from "@/api/hooks/detail-pages"
import { ANIME_LIST_KEYS, MANGA_LIST_KEYS, reloadAll, reloadTitleThenLists } from "@/api/hooks/list-reload"
import { useMalStatus } from "@/api/hooks/mal.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { addsToPlanning, type ListAnswer, type PageAnswer } from "@/core/anilist/added-entry"
import { readListsAnew } from "@/core/anilist/anilist"
import { tr } from "@/lib/app-language"
import { getEntryPreloadStaleTime } from "@/lib/entry-preloader"
import { serverAuthTokenAtom, serverStatusAtom } from "@/main/_atoms/server-status.atoms"
import type { Nullish } from "@/types/common"
import { type InfiniteData, type QueryKey, useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { useAtomValue } from "jotai"
import { useMemo } from "react"

const { ANILIST, ANIME_COLLECTION, ANIME_ENTRIES, MANGA } = API_ENDPOINTS

// many screens read the same collection: a new one does not fetch it again for 2 minutes, every change invalidates it anyway
const COLLECTION_STALE_TIME = 120_000

export function useGetAnimeCollection() {
    return useCoreQuery<AL_AnimeCollection>(ANILIST.GetAnimeCollection, { staleTime: COLLECTION_STALE_TIME })
}

export function useGetRawAnimeCollection() {
    return useCoreQuery<AL_AnimeCollection>(ANILIST.GetRawAnimeCollection, { staleTime: COLLECTION_STALE_TIME })
}

export function useGetRawAnimeCollectionTags() {
    return useCoreQuery<Record<number, string[]>>(ANILIST.GetRawAnimeCollectionTags, { staleTime: COLLECTION_STALE_TIME })
}

const REFRESH_COLLECTION: CoreRoute = { ...ANILIST.GetAnimeCollection, methods: [ANILIST.GetAnimeCollection.methods[1]] }

const AFTER_REFRESH: QueryKey[] = [
    ...ANIME_LIST_KEYS,
    [ANILIST.AnilistListMissedSequels.key],
    [ANIME_ENTRIES.GetMissingEpisodes.key],
    ...MANGA_LIST_KEYS,
    [ANIME_ENTRIES.GetAnimeEntry.key],
    [MANGA.GetMangaEntry.key],
    [ANIME_COLLECTION.GetAnimeCollectionSchedule.key],
    [ANIME_ENTRIES.GetUpcomingEpisodes.key],
]

export function useRefreshAnimeCollection() {
    const queryClient = useQueryClient()
    const user = useAtomValue(serverStatusAtom)?.user
    const onMal = useMalStatus().data?.listService === "mal"

    return useCoreMutation<AL_AnimeCollection>(REFRESH_COLLECTION, {
        onMutate: () => readListsAnew(),
        onSuccess: async () => {
            // a guest's lists belong to the phone: no service to name
            if (onMal) toast.success(tr("MyAnimeList is up to date", "MyAnimeList ist aktuell"))
            else if (user && !user.isSimulated) toast.success(tr("AniList is up to date", "AniList ist aktuell"))
            await reloadAll(queryClient, AFTER_REFRESH)
        },
    })
}

type ListKind = "anime" | "manga"

/** Where a title of a kind shows: its page, the lists to read again, and the loaded answers that tell whether it is listed */
const PLACES: Record<ListKind, { page: CoreRoute, lists: QueryKey[], answers: CoreRoute[] }> = {
    anime: {
        page: ANIME_ENTRIES.GetAnimeEntry,
        lists: [...ANIME_LIST_KEYS, [ANILIST.AnilistListMissedSequels.key]],
        answers: [ANILIST.GetRawAnimeCollection, ANILIST.GetAnimeCollection, ANIME_COLLECTION.GetLibraryCollection],
    },
    manga: {
        page: MANGA.GetMangaEntry,
        lists: MANGA_LIST_KEYS,
        answers: [MANGA.GetRawAnilistMangaCollection, MANGA.GetMangaCollection],
    },
}

export function useEditAnilistListEntry(id: Nullish<string | number>, type: ListKind) {
    const queryClient = useQueryClient()
    const { page, lists, answers } = PLACES[type]
    const pageKey = [page.key, String(id)]

    return useCoreMutation<boolean, EditAnilistListEntry_Variables>(ANILIST.EditAnilistListEntry, {
        key: [String(id)],
        // asked before the change: afterwards the title is on the lists either way
        onMutate: ({ status }) => addsToPlanning(
            status,
            Number(id),
            queryClient.getQueryData<PageAnswer>(pageKey),
            answers.map(route => queryClient.getQueryData<ListAnswer>([route.key])),
        ),
        onSuccess: async (_data, _variables, added) => {
            toast.success(added ? tr("Added to Planning", "Zu „Geplant“ hinzugefügt") : tr("Entry updated", "Eintrag aktualisiert"))
            await reloadTitleThenLists(queryClient, pageKey, lists)
        },
    })
}

export function useDeleteAnilistListEntry(id: Nullish<string | number>, type: ListKind, onSuccess: () => void) {
    const queryClient = useQueryClient()
    const { page, lists } = PLACES[type]

    return useCoreMutation<boolean, DeleteAnilistListEntry_Variables>(ANILIST.DeleteAnilistListEntry, {
        onSuccess: async () => {
            toast.success(tr("Entry deleted", "Eintrag gelöscht"))
            await reloadTitleThenLists(queryClient, [page.key, String(id)], lists)
            onSuccess()
        },
    })
}

export function useGetAnilistAnimeDetails(id: Nullish<number | string>) {
    return useCoreQuery<AL_AnimeDetailsById_Media>(ANILIST.GetAnilistAnimeDetails, {
        id,
        enabled: !!id,
        staleTime: getEntryPreloadStaleTime("anime", id),
    })
}

export function useAnilistListAnime(variables: AnilistListAnime_Variables, enabled: boolean) {
    return useCoreQuery<AL_ListAnime>(ANILIST.AnilistListAnime, { key: [variables], data: variables, enabled: enabled ?? true })
}

export function useAnilistListRecentAiringAnime(variables: AnilistListRecentAiringAnime_Variables, enabled = true) {
    return useCoreQuery<AL_ListRecentAnime>(ANILIST.AnilistListRecentAiringAnime, { key: [JSON.stringify(variables)], data: variables, enabled })
}

export function useGetAniListStats(enabled = true) {
    return useCoreQuery<AL_Stats>(ANILIST.GetAniListStats, { enabled })
}

export function useAnilistListMissedSequels(enabled: boolean) {
    return useCoreQuery<AL_BaseAnime[]>(ANILIST.AnilistListMissedSequels, { enabled })
}

/** GET /api/v1/anilist/staff-details/{id}?page=n, not among the generated types */
export type AL_StaffDetails = {
    Staff?: {
        id: number
        name?: { full?: string, native?: string }
        image?: { large?: string }
        primaryOccupations?: string[]
        siteUrl?: string
        staffMedia?: {
            pageInfo?: { hasNextPage?: boolean }
            edges?: ({ staffRole?: string, node?: AL_BaseAnime & { chapters?: number } } | null)[]
        }
    }
}

type DetailPages<T> = InfiniteData<T | undefined, number>

/** A studio's or a person's titles, 25 a page; `data` is one answer with the titles of all pages read so far */
function useDetailPages<T>(route: CoreRoute, id: number, field: string, connection: string, list: string) {
    const queryClient = useQueryClient()
    const password = useAtomValue(serverAuthTokenAtom)
    const queryKey = [route.key, String(id), "pages"]

    const query = useInfiniteQuery<T | undefined, SeaError, DetailPages<T>, QueryKey, number>({
        queryKey,
        queryFn: ({ pageParam }) => buildSeaQuery<T>({ endpoint: `${addressOf(route, id)}?page=${pageParam}`, method: "GET", password }),
        initialPageParam: 1,
        getNextPageParam: (lastPage, _pages, pageParam) => nextDetailPage(lastPage, field, connection, list, pageParam),
        enabled: Number.isFinite(id) && id > 0,
    })

    const pages = query.data?.pages
    const data = useMemo(() => joinDetailPages(pages, field, connection, list), [pages, field, connection, list])

    const loadMore = async () => {
        if (!query.hasNextPage || query.isFetchingNextPage || query.isFetchNextPageError) return
        // a pull to refresh is running: joined, not cut off. Is there no next page after it, fetchNextPage asks nothing
        if (query.isRefetching) await query.refetch({ cancelRefetch: false })
        await query.fetchNextPage({ cancelRefetch: false })
    }

    const refresh = async () => {
        // only the first page is read again, not all that were scrolled through
        queryClient.setQueryData<DetailPages<T>>(queryKey, old => old && { pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) })
        await query.refetch()
    }

    return {
        ...query,
        data,
        loadMore: () => void loadMore(),
        retryMore: () => void query.fetchNextPage(),
        refresh,
        loadingMore: query.isFetchingNextPage,
    }
}

export function useGetAnilistStudioDetails(id: number) {
    return useDetailPages<AL_StudioDetails>(ANILIST.GetAnilistStudioDetails, id, "Studio", "media", "nodes")
}

export function useGetAnilistStaffDetails(id: number) {
    return useDetailPages<AL_StaffDetails>(ANILIST.GetAnilistStaffDetails, id, "Staff", "staffMedia", "edges")
}

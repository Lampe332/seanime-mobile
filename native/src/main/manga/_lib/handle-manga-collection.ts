import { MangaShelf, MangaShelfList, LatestChapterNumber } from "@/api/types"
import { useMangaSources } from "@/api/hooks/extensions.hooks"
import { useMangaLibrary, useLatestChapterNumbers } from "@/api/hooks/manga.hooks"
import { CollectionParams, DEFAULT_COLLECTION_PARAMS, filterMangaCollectionEntries } from "@/lib/helpers/filtering"
import { useRouter } from "@/lib/navigation"
import { atomWithStorage } from "@/lib/storage"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { useAtom, useSetAtom } from "jotai"
import { atomWithImmer } from "jotai-immer"
import React from "react"
import { useStoredMangaFilters, useStoredMangaProviders } from "./handle-manga-selected-provider"
import { withoutAdultManga } from "./manga-library-phone"
import { MangaEntryFilters } from "./manga-preferences"

const { continueWatchingOnly: _animeOnly, ...SHARED_PARAMS } = DEFAULT_COLLECTION_PARAMS
const DEFAULT_PARAMS: CollectionParams<"manga"> = { ...SHARED_PARAMS, sorting: "TITLE", unreadOnly: false }

/** The library's shelves on the home screen, in this order */
const HOME_STATUSES = ["CURRENT", "PAUSED", "PLANNING"] as const

const UNREAD_ONLY_SAVE_DELAY = 500

export const mangaLibraryParamsAtom = atomWithImmer<CollectionParams<"manga">>(DEFAULT_PARAMS)

/** What every card needs to count its unread chapters */
export const mangaLibraryLatestChapterNumbersAtom = atomWithImmer<{
    latestChapterNumbers: Record<number, LatestChapterNumber[]>
    storedProviders: Record<string, string>
    storedFilters: Record<string, MangaEntryFilters>
}>({ latestChapterNumbers: {}, storedProviders: {}, storedFilters: {} })

const unreadOnlyAtom = atomWithStorage<boolean>("sea-manga-library-unread-only", false)

/** The filter params, with "unread only" kept across app starts and the rest reset when the collection changes */
function useLibraryParams(collection: MangaShelf | undefined, keepGenresOnUnreadToggle: boolean) {
    const [params, setParams] = useAtom(mangaLibraryParamsAtom)
    const [savedUnreadOnly, saveUnreadOnly] = useAtom(unreadOnlyAtom)
    const maySave = React.useRef(false)
    const resetFor = React.useRef<MangaShelf | null>(null)

    const applySaved = () => setParams(draft => void (draft.unreadOnly = savedUnreadOnly))

    React.useEffect(() => {
        applySaved()
        // the params still hold their default for a moment: that must not overwrite the saved value
        const timer = setTimeout(() => {
            maySave.current = true
        }, UNREAD_ONLY_SAVE_DELAY)
        return () => clearTimeout(timer)
    }, [])

    React.useEffect(() => {
        if (maySave.current && params.unreadOnly !== savedUnreadOnly) saveUnreadOnly(params.unreadOnly)
    }, [params.unreadOnly])

    React.useEffect(() => {
        if (!collection) return
        // the filter sheet on the phone keeps its genres when only "unread only" changes
        if (keepGenresOnUnreadToggle && resetFor.current === collection) applySaved()
        else setParams({ ...DEFAULT_PARAMS, unreadOnly: savedUnreadOnly })
        resetFor.current = collection
    }, [collection, savedUnreadOnly])

    return params
}

export function useHandleMangaCollection({ redirectOnError = true, keepGenresOnUnreadToggle = false }: {
    redirectOnError?: boolean
    keepGenresOnUnreadToggle?: boolean
} = {}) {
    const router = useRouter()
    const showAdult = !!useServerStatus()?.settings?.anilist?.enableAdultContent
    const { mangaLibraryCollectionDefaultSorting } = useThemeSettings()

    const { data: loaded, isLoading, isError, refetch } = useMangaLibrary()
    const collection = React.useMemo(() => withoutAdultManga(loaded, showAdult), [loaded, showAdult])
    const params = useLibraryParams(collection, keepGenresOnUnreadToggle)

    const { data: latestChapterNumbers } = useLatestChapterNumbers()
    const { data: extensions } = useMangaSources()
    const { activeProviders: storedProviders } = useStoredMangaProviders(extensions)
    const { storedFilters } = useStoredMangaFilters(extensions, storedProviders)

    const shareLatest = useSetAtom(mangaLibraryLatestChapterNumbersAtom)
    React.useEffect(() => {
        if (latestChapterNumbers) shareLatest({ latestChapterNumbers, storedProviders, storedFilters })
    }, [latestChapterNumbers, storedProviders, storedFilters, shareLatest])

    React.useEffect(() => {
        if (isError && redirectOnError) router.push("/")
    }, [isError])

    const mangaCollectionLists = React.useMemo(() => collection?.lists?.map((list): MangaShelfList => {
        const filter = (unreadOnly: boolean) => filterMangaCollectionEntries(
            list.entries,
            { ...params, unreadOnly, sorting: mangaLibraryCollectionDefaultSorting as CollectionParams<"manga">["sorting"] },
            true, // adult titles are already gone above
            storedProviders,
            storedFilters,
            latestChapterNumbers,
        )
        const entries = filter(params.unreadOnly)
        // a list with nothing unread shows everything instead of disappearing
        return { type: list.type, status: list.status, entries: params.unreadOnly && !entries.length ? filter(false) : entries }
    }), [collection, params, mangaLibraryCollectionDefaultSorting, storedProviders, storedFilters, latestChapterNumbers])

    const mangaCollection = React.useMemo((): MangaShelf | undefined => mangaCollectionLists
        ? { lists: HOME_STATUSES.flatMap(status => mangaCollectionLists.find(list => list.type === status) ?? []) }
        : collection, [collection, mangaCollectionLists])

    return {
        mangaCollection,
        mangaCollectionLoading: isLoading,
        mangaCollectionError: isError,
        refetchMangaCollection: refetch,
        mangaCollectionLists,
        rawMangaCollectionLists: collection?.lists,
        latestChapterNumbers,
        storedProviders,
        storedFilters,
    }
}

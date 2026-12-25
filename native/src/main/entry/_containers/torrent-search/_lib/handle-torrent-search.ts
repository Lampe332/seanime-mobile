import type { SearchTorrent_Variables } from "@/api/generated/endpoint.types"
import type { Anime_Entry, Anime_EntryDownloadInfo, HibikeTorrent_AnimeProviderSmartSearchFilter } from "@/api/generated/types"
import { useAnimeListTorrentProviderExtensions } from "@/api/hooks/extensions.hooks"
import { useSearchTorrent } from "@/api/hooks/torrent_search.hooks"
import { useDebounceWithTrigger } from "@/hooks/use-debounce"
import { useLatestFunction } from "@/lib/helpers/debug"
import { atomWithStorage } from "@/lib/storage"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __torrentSearch_selectionEpisodeAtom, type TorrentSelectionType } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { useAtom } from "jotai"
import React from "react"

export const enum Torrent_SearchType {
    SMART = "smart",
    SIMPLE = "simple",
}

const searchAcrossProvidersAtom = atomWithStorage<boolean>("sea-torrent-search-across-providers", false)
const extraProviderIdsAtom = atomWithStorage<string[]>("sea-torrent-search-extra-provider-ids", [])

const TYPING_PAUSE_MS = 500
const NO_PROVIDER = "none"

/** The sources one search asks, as the core expects them: the chosen one first, then the installed extras */
export function searchedProviders({ selected, extras, installed }: { selected: string | undefined, extras: string[], installed: string[] }): string {
    if (!selected) return ""
    return [...new Set([selected, ...extras.filter(id => installed.includes(id))])].join(",")
}

const RETRY_WAITS_MS = [60_000, 120_000, 300_000]

/** How long an empty search waits before it asks again; the last wait repeats */
export function retryWaitMs(tries: number): number {
    return RETRY_WAITS_MS[Math.min(tries, RETRY_WAITS_MS.length - 1)]
}

/**
 * Asks again for a release that is not out yet, with longer and longer waits. `searchKey` names the search: another one
 * starts over with the first wait. Returns the seconds left while a wait runs.
 */
function useSearchRetry({ waiting, searchKey, search }: { waiting: boolean, searchKey: string, search: () => void }): number | undefined {
    const [done, setDone] = React.useState({ searchKey, tries: 0 })
    const [secondsLeft, setSecondsLeft] = React.useState<number>()
    if (done.searchKey !== searchKey) setDone({ searchKey, tries: 0 })
    const tries = done.tries
    const searchAgain = useLatestFunction(search)

    React.useEffect(() => {
        if (!waiting) return
        const wait = retryWaitMs(tries)
        const endsAt = Date.now() + wait
        const count = () => setSecondsLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
        count()
        const clock = setInterval(count, 1000)
        const timer = setTimeout(() => {
            setDone({ searchKey, tries: tries + 1 })
            searchAgain()
        }, wait)
        return () => {
            clearInterval(clock)
            clearTimeout(timer)
            setSecondsLeft(undefined)
        }
    }, [waiting, searchKey, tries, searchAgain])

    return waiting ? secondsLeft : undefined
}

/** The installed torrent sources and the chosen one, which follows the default source whenever that changes */
function useChosenProvider() {
    const { data: providerExtensions } = useAnimeListTorrentProviderExtensions()
    const configured = useServerStatus()?.settings?.library?.torrentProvider
    // older Android versions saved "none" themselves: without a source there is no search, so any installed one is better
    const defaultId = (providerExtensions?.find(ext => ext.id === configured) ?? providerExtensions?.[0])?.id ?? NO_PROVIDER

    const [choice, setChoice] = React.useState({ defaultId, id: defaultId })
    if (choice.defaultId !== defaultId) setChoice({ defaultId, id: defaultId })
    const setId = React.useCallback((id: string) => setChoice(current => ({ ...current, id })), [])

    return { providerExtensions, id: choice.id, setId, extension: providerExtensions?.find(ext => ext.id === choice.id) }
}

/** State and results of the torrent search sheet */
export function useHandleTorrentSearch({ hasEpisodesToDownload, shouldLookForBatches, downloadInfo, entry, isAdult }: {
    hasEpisodesToDownload: boolean
    shouldLookForBatches: boolean
    downloadInfo: Anime_EntryDownloadInfo | undefined
    entry: Anime_Entry | undefined
    isAdult: boolean
    type: TorrentSelectionType
}) {
    const { providerExtensions, id: providerId, setId: setProviderId, extension } = useChosenProvider()
    const [acrossProviders, setSearchAcrossProviders] = useAtom(searchAcrossProvidersAtom)
    const [extraProviderIds, setExtraProviderIds] = useAtom(extraProviderIdsAtom)

    const [searchType, setSearchType] = React.useState<Torrent_SearchType>(isAdult ? Torrent_SearchType.SIMPLE : Torrent_SearchType.SMART)
    const [batch, setBatch] = React.useState(shouldLookForBatches)
    const [resolution, setResolution] = React.useState("")
    const [best, setBest] = React.useState(false)
    const title = useDebounceWithTrigger<string>(hasEpisodesToDownload ? "" : entry?.media?.title?.romaji || "", TYPING_PAUSE_MS)
    const episode = useDebounceWithTrigger<number>(downloadInfo?.episodesToDownload?.[0]?.episode?.episodeNumber ?? 1, TYPING_PAUSE_MS)

    // The episode the sheet was opened for
    const [openedFor, setOpenedFor] = useAtom(__torrentSearch_selectionEpisodeAtom)
    const setEpisode = episode.setValue
    React.useLayoutEffect(() => {
        if (openedFor === undefined) return
        setEpisode(openedFor)
        React.startTransition(() => setOpenedFor(undefined))
    }, [openedFor, setEpisode, setOpenedFor])

    const isSmart = searchType === Torrent_SearchType.SMART
    const canSmart = !!extension?.settings?.canSmartSearch
    const lacks = (filter: HibikeTorrent_AnimeProviderSmartSearchFilter) => !!extension && !extension.settings?.smartSearchFilters?.includes(filter)
    const warnings = {
        noProvider: !extension,
        extensionDoesNotSupportAdult: isAdult && !!extension && !extension.settings?.supportsAdult,
        extensionDoesNotSupportSmartSearch: isSmart && !!extension && !canSmart,
        extensionDoesNotSupportBestRelease: best && lacks("bestReleases"),
        extensionDoesNotSupportBatchSearch: batch && lacks("batch"),
    }

    // Only another source brings the episode search back: a user who switched to titles stays there
    React.useLayoutEffect(() => {
        if (canSmart) setSearchType(Torrent_SearchType.SMART)
    }, [extension?.id, canSmart])

    // What the source cannot do is switched off
    const { extensionDoesNotSupportSmartSearch: noSmart, extensionDoesNotSupportBestRelease: noBest, extensionDoesNotSupportBatchSearch: noBatch } = warnings
    React.useLayoutEffect(() => {
        if (noSmart) setSearchType(Torrent_SearchType.SIMPLE)
        if (noBest) setBest(false)
        if (noBatch) setBatch(false)
    }, [noSmart, noBest, noBatch])

    const variables: SearchTorrent_Variables = {
        query: title.debouncedValue.trim().toLowerCase(),
        episodeNumber: episode.debouncedValue,
        batch,
        media: entry?.media,
        absoluteOffset: downloadInfo?.absoluteOffset || 0,
        resolution,
        type: searchType,
        provider: searchedProviders({
            selected: extension?.id,
            extras: acrossProviders ? extraProviderIds : [],
            installed: providerExtensions?.map(ext => ext.id) ?? [],
        }),
        bestRelease: isSmart && best,
    }
    const enabled = !!extension && !warnings.extensionDoesNotSupportAdult && !noSmart && !noBest && (isSmart || !!title.debouncedValue)
    const { data, isLoading, isFetching, isError, refetch } = useSearchTorrent(variables, enabled)

    const foundNothing = !!data && !(isSmart ? data.previews : data.torrents)?.length
    const autoRetrySeconds = useSearchRetry({
        waiting: enabled && entry?.media?.status === "RELEASING" && foundNothing && !isError && !isFetching,
        searchKey: JSON.stringify(variables),
        search: () => void refetch(),
    })

    // the title was typed but not searched yet: nothing may say "not found" now
    const titlePending = !isSmart && !!extension && !data && !!title.value && !title.debouncedValue

    return {
        warnings,
        providerExtensions,
        selectedProviderExtension: extension,
        selectedProviderExtensionId: providerId,
        setSelectedProviderExtensionId: setProviderId,
        setExtraProviderIds,
        setSearchAcrossProviders,
        globalFilter: title.value,
        setGlobalFilter: title.setValue,
        searchType,
        setSearchType,
        smartSearchBatch: batch,
        setSmartSearchBatch: setBatch,
        smartSearchEpisode: episode.value,
        setSmartSearchEpisode: episode.setValue,
        smartSearchResolution: resolution,
        setSmartSearchResolution: setResolution,
        smartSearchBest: best,
        setSmartSearchBest: setBest,
        data,
        isLoading: isLoading || titlePending,
        isFetching,
        isError,
        autoRetrySeconds,
        refetch,
    }
}

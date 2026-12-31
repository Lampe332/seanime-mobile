import { useStreamEpisodes } from "@/api/hooks/onlinestream.hooks"
import { EPISODE_LIST_SLOW_MS, episodeListWait } from "@/features/onlinestream/logic/onlinestream-episode-wait"
import { episodeWindow } from "@/features/onlinestream/logic/episode-window"
import { lacksWanted } from "@/features/onlinestream/logic/onlinestream-partial"
import { episodeForList, neighbourEpisode } from "@/features/onlinestream/logic/mobile-episode-selection"
import { useKeptEpisodeList } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { isNoEntryFound } from "@/features/onlinestream/logic/onlinestream-source"
import React from "react"

/** The source's episode list of the page: which episode is chosen, its neighbours and the wanted one the source lacks */
export function useOnlineEpisodes({ mediaId, provider, dubbed, progress, urlEpisode, wanted, playing }: {
    mediaId: number
    provider: string | null
    dubbed: boolean
    progress: number
    /** the episode asked for in the page's link */
    urlEpisode: number | undefined
    /** the episode the page is after (wantedEpisode) */
    wanted: number | null
    playing: boolean
}) {
    // The chosen episode belongs to its anime
    const [selection, setSelection] = React.useState<{ mediaId: number, episode: number | null } | null>(null)
    const currentEpisodeNumber = selection?.mediaId === mediaId ? selection.episode : null
    const initializedMedia = selection?.mediaId ?? null
    const setSelectedEpisodeNumber = React.useCallback((episode: number | null) => setSelection({ mediaId, episode }), [mediaId])

    const after = currentEpisodeNumber ?? wanted
    const {
        data: anyEpisodeList,
        isFetching: fetchingEpisodeList,
        isLoading: loadingFirstList,
        isSuccess: anyListFetched,
        isError: episodeListFailed,
        error: episodeListFailure,
        refetch: retryEpisodeList,
    } = useStreamEpisodes(mediaId, provider, dubbed, after)
    // the counts of the page's head share the query and take any list of an earlier visit
    const lacking = lacksWanted(anyEpisodeList, after)
    const fetchedEpisodeList = lacking ? undefined : anyEpisodeList
    const loadingEpisodeList = loadingFirstList || lacking
    const episodeListFetched = anyListFetched && !lacking
    // The list goes with its last reader (gcTime 0) and the hidden Online tab does not read: shown again, the page
    // keeps the list it had for this anime, provider and audio while the list is fetched again, instead of building its
    // skeleton and then all rows anew
    const listKey = `${mediaId}|${provider}|${dubbed}`
    const episodeListResponse = useKeptEpisodeList(fetchedEpisodeList, listKey)
    // no entry at this provider is an empty list, not a provider error
    const episodeListError = episodeListFailed && !isNoEntryFound(episodeListFailure)
    const episodes = episodeListResponse?.episodes
    const sortedEpisodes = React.useMemo(() => [...(episodes ?? [])].filter(Boolean).sort((a, b) => a.number - b.number), [episodes])
    // Ten episodes from the next unwatched one, the rest behind "Show all" in place (per anime)
    const [allShownFor, setAllShownFor] = React.useState<number | null>(null)
    const windowed = React.useMemo(() => episodeWindow(sortedEpisodes, progress), [sortedEpisodes, progress])
    const listed = allShownFor === mediaId ? sortedEpisodes : windowed
    const currentEpisode = episodes?.find(e => e.number === currentEpisodeNumber)
    // the provider's neighbours of the episode: a gap in the numbering is stepped over
    const episodeNumbers = React.useMemo(() => sortedEpisodes.map(e => e.number), [sortedEpisodes])
    const previousNumber = neighbourEpisode(episodeNumbers, currentEpisodeNumber, "previous")
    const nextNumber = neighbourEpisode(episodeNumbers, currentEpisodeNumber, "next")
    // Opening the page (or a list without the chosen episode) picks the episode only: the one in the link, the one chosen
    // this session, the next to watch, the first; a running episode stays, also when the list lacks it (episodeForList)
    const listEpisode = episodes?.length ? episodeForList({ mediaId, numbers: episodeNumbers, progress, urlEpisode,
        current: initializedMedia === mediaId ? currentEpisodeNumber : null, playing }) : null
    if (episodes?.length && (initializedMedia !== mediaId || listEpisode !== currentEpisodeNumber)) setSelection({ mediaId, episode: listEpisode })
    // The wanted episode this source lacks. Nothing starts in its place, the page says so and offers the ways on; a
    // list that has it (another source, a new match) selects it.
    const [missing, setMissing] = React.useState<{ mediaId: number, episode: number } | null>(null)
    if (missing?.mediaId === mediaId && episodeNumbers.includes(missing.episode)) {
        setMissing(null)
        setSelection({ mediaId, episode: missing.episode })
    }

    return {
        episodes, sortedEpisodes, listed, showAll: () => setAllShownFor(mediaId),
        currentEpisodeNumber, currentEpisode, setSelectedEpisodeNumber,
        /** the chosen episode is this anime's, not that of the one before */
        chosen: initializedMedia === mediaId,
        episodeNumbers, previousNumber, nextNumber,
        missing: missing?.mediaId === mediaId ? missing.episode : null, setMissing,
        episodeListResponse, listKey, fetchingEpisodeList, loadingEpisodeList, episodeListFetched, episodeListFailed,
        episodeListError, episodeListFailure, retryEpisodeList,
    }
}

/** Says when a list takes long: a hint after 12 s; the query itself gives up after 30 s (useStreamEpisodes) */
export function useEpisodeListWait(waiting: boolean, listKey: string, retry: () => unknown) {
    const [listAttempt, setListAttempt] = React.useState(0)
    const [listWait, setListWait] = React.useState<ReturnType<typeof episodeListWait>>("loading")
    React.useEffect(() => {
        if (!waiting) return
        const timer = setTimeout(() => setListWait(episodeListWait(EPISODE_LIST_SLOW_MS)), EPISODE_LIST_SLOW_MS)
        return () => {
            clearTimeout(timer)
            setListWait("loading")
        }
    }, [waiting, listKey, listAttempt])
    const retryList = () => {
        setListAttempt(n => n + 1)
        retry()
    }
    return { listWait, retryList }
}

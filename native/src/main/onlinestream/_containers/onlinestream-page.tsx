import { askPlayOnLoad, playEpisodeKey } from "@/main/_features/player/player-chrome"
import type { Anime_Entry, NativePlayer_PlaybackInfo, Onlinestream_Episode } from "@/api/generated/types"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { forEpisodeType, usePluginActions, useRunPluginAction } from "@/main/_features/plugin/plugin-actions"
import {
    useFetchOnlineStreamEpisodeList,
    useGetOnlineStreamEpisodeList,
    useGetOnlineStreamEpisodeSource,
    useOnlineStreamEmptyCache,
    useRefreshOnlineStreamEpisodeSource,
} from "@/api/hooks/onlinestream.hooks"
import { PhoneEmpty } from "@/components/shared/phone-cards"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { TimeLimitError } from "@/api/client/requests"
import { EPISODE_LIST_SLOW_MS, episodeListWait } from "@/main/onlinestream/_lib/onlinestream-episode-wait"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Select } from "@/components/ui/select/select"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { RoundButton } from "@/components/shared/floating-head"
import { usePart } from "@/lib/theme/use-ui-settings"
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal"
import List from "lucide-react-native/icons/list"
import { Muted, Text } from "@/components/ui/text/text"
import { useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { usePlaySavedEpisode } from "@/main/android-downloads/_lib/offline-start"
import { noConnectionText, useIsOnline } from "@/main/_features/player/player-connection"
import { startedPercent } from "@/main/onlinestream/_lib/episode-progress"
import { useTr, type Translate } from "@/lib/app-language"
import { logger, useLatestFunction } from "@/lib/helpers/debug"
import { useRouter } from "@/lib/navigation"
import { SetupSourceButton } from "@/main/_features/tour/mobile-tutorial"
import { getImageUrl } from "@/lib/server/assets"
import { LoadingDisc } from "@/main/_features/player/torrent-stream-overlay"
import { atomWithStorage } from "@/lib/storage"
import { useThemeColors } from "@/lib/theme/appearance"
import { usePlayNext } from "@/main/_atoms/playback.atoms"
import { nativePlayer_initialState, nativePlayer_stateAtom } from "@/main/_features/native-player/native-player.atoms"
import { player_miniAtom, player_offlineItemAtom } from "@/main/_features/player/player.atoms"
import { PlayerBoxSlot } from "@/main/_features/player/player-box"
import { stepPlays } from "@/main/_features/player/player-logic"
import { useServerHMACAuth } from "@/main/_hooks/use-server-status"
import { EpisodeRow, IconAction } from "@/main/entry/_containers/episode-list/episode-section"
import { WindowedRows } from "@/main/entry/_containers/episode-list/windowed-rows"
import { episodeWindow } from "@/main/onlinestream/_lib/episode-window"
import { StreamPageSkeleton } from "@/main/entry/_containers/torrent-stream/_components/stream-page-skeleton"
import { sureQuality } from "@/core/offline/quality"
import { EpisodeDownloadButton } from "@/main/onlinestream/_containers/episode-download-sheet"
import { OnlinestreamManualMappingSheet } from "@/main/onlinestream/_containers/onlinestream-manual-matching"
import { OnlinestreamTorrents } from "@/main/onlinestream/_containers/onlinestream-torrents"
import { isStremioProvider, serverErrorOf, sourceErrorInAppLanguage, type StremioTorrent } from "@/api/hooks/stremio.hooks"
import { useHandleOnlinestreamProviderExtensions } from "@/main/onlinestream/_lib/handle-onlinestream-providers"
import { providerForMedia, withMediaProvider } from "@/main/onlinestream/_lib/onlinestream-provider-choice"
import { marketplaceLoadFailure } from "@/main/extensions/_lib/marketplace-link"
import { episodeForList, episodeInList, missingWantedEpisode, neighbourEpisode, rememberMobileEpisode, wantedEpisode } from "@/main/onlinestream/_lib/mobile-episode-selection"
import { playRequestAtom } from "@/main/entry/_lib/play-request"
import { audioSwitchDecision, audioSwitchMessage, providerSwitchMessage, sourceAudio } from "@/main/onlinestream/_lib/onlinestream-audio-switch"
import { toast } from "@/components/ui/toast/toast-store"
import { detachedOnline, type OnlinePlayerEvents, player_onlineAtom, switchedStreamStart, useKeptEpisodeList } from "@/main/onlinestream/_lib/onlinestream-player.atoms"
import {
    buildOnlineStream,
    episodeServers,
    errorOfSource,
    isNoEntryFound,
    onlineDownloadRequest,
    onlineSourceFailure,
    onlineSourceKey,
    onlineStreamKey,
    type OnlineStream,
    pickedVideoSource,
    carriedStreamPick,
    type StreamPick,
    playableVideoSources,
    streamChoices,
} from "@/main/onlinestream/_lib/onlinestream-source"
import { audioSource, languageNotes, ownAudioLanguagesAtom, ownAudioWishes, qualityNotes, rememberAudioLanguageAtom, sameLanguage, sourceLanguages, type SourceName } from "@/main/onlinestream/_lib/onlinestream-languages"
import { languageList } from "@/main/_features/player/player-logic"
import { player_trackMemoryAtom } from "@/main/_features/player/player.atoms"
import { trackLanguageName } from "@/main/_features/player/track-names"
import { OnlinestreamStreamPicker } from "@/main/onlinestream/_containers/onlinestream-stream-picker"
import {
    __onlinestream_dubbedPreferenceByMediaAtom,
    __onlinestream_qualityAtom,
    __onlinestream_providerByMediaAtom,
    __onlinestream_selectedProviderAtom,
    __onlinestream_selectedServerAtom,
    __onlinestream_subtitlePreferenceByMediaAtom,
} from "@/main/onlinestream/_lib/onlinestream.atoms"
import { providerTimeoutMs, withProviderTimeout } from "@/main/onlinestream/_lib/onlinestream-provider-trial"
import { useOnlinestreamAutoProviderCycler } from "@/main/onlinestream/_lib/use-onlinestream-auto-provider-cycler"
import { usePlaylistManager } from "@/main/_features/playlists/_containers/global-playlist-manager"
import { playlistNavigation } from "@/main/_features/playlists/lib/mobile-playlist-state"
import type { AxiosError } from "axios"
import { Image } from "expo-image"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useIsFocused, useLocalSearchParams } from "expo-router"
import { useSetRouteParams } from "@/lib/route-params"
import { atom, useAtom, useAtomValue, useSetAtom } from "jotai"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Ellipsis from "lucide-react-native/icons/ellipsis"
import Grid3x3 from "lucide-react-native/icons/grid-3x3"
import Play from "lucide-react-native/icons/play"
import Puzzle from "lucide-react-native/icons/puzzle"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Search from "lucide-react-native/icons/search"
import Settings from "lucide-react-native/icons/settings"
import { backdropImageOf } from "@/lib/helpers/media-images"
import React from "react"
import { ActivityIndicator, Pressable, View } from "react-native"
import { Tabs } from "@/components/ui/tabs/tabs"

/*
 * The online streaming source of an anime page (web onlinestream-page.tsx, Android layout of mobile-anime.css): source and
 * server as two captioned fields, Sub/Dub and Download on one line, "Try all providers", Manual match, Cache and the list/grid
 * switch as quiet actions; the current episode with previous/next, then the provider's episodes.
 * The web page had an inline player; here the 16:9 card is the box the app's player (E3, one over every page) plays in
 * (r22, player-box.tsx): a tap on the card, an episode or previous/next plays in the box, its bottom-right button makes
 * it fullscreen and back; "Continue" from Home starts fullscreen (2.0.x too). Opening the page only picks the episode
 * (getMobileInitialEpisode). The auto provider cycler, the 15 s provider and 20 s playback limits and
 * the subtitle preference work as on the web; the player reports load, time and errors back (OnlinePlayerEvents).
 * The plugins' items for online episodes (type "onlinestream") open from a list row's ⋯ (2.17). Not here: the Nakama
 * watch party (2.13).
 */
const onlineEpisodeItems = forEpisodeType("onlinestream")

/** List or grid of episode numbers (web "sea-onlinestream-episode-view-mode") */
const __onlinestream_episodeViewModeAtom = atomWithStorage<"list" | "grid">("sea-onlinestream-episode-view-mode", "list")

/** The language of the running episode and the source that gives it (see `audioPin` in the page) */
type AudioPin = {
    request: string
    language: string | null
    source?: SourceName
    remember?: "anime" | "all"
    switching?: boolean
    back?: { language: string | null, source: SourceName }
}

const EXTENSIONS_MARKETPLACE = "/extensions?tab=marketplace&type=onlinestream-provider"

const onlineEpisodeKey = (episode: Onlinestream_Episode) => `${episode.number}-${episode.title ?? ""}`
/** EpisodeRow with a two-line title: 11 + 56 + 11 dp and the line below (only until the first rows were measured) */
const ONLINE_ROW_ESTIMATE = 80

export function OnlinestreamPage({ entry, bottomSection }: { entry: Anime_Entry, bottomSection?: React.ReactNode }) {
    const colors = useThemeColors()
    const t = useTr()
    const router = useRouter()
    const media = entry.media!
    const mediaId = entry.mediaId
    const progress = entry.listData?.progress ?? 0

    const [viewMode, setViewMode] = useAtom(__onlinestream_episodeViewModeAtom)
    const pluginItems = usePluginActions("episodeGridItems", onlineEpisodeItems)
    const runPlugin = useRunPluginAction()
    const [pluginMenu, setPluginMenu] = React.useState<{ anchor: CardMenuAnchor, episode: Onlinestream_Episode, title: string } | null>(null)
    // The chosen episode belongs to its anime (web __onlinestream_selectedEpisodeNumberAtom + initializedMobileMedia)
    const [selection, setSelection] = React.useState<{ mediaId: number, episode: number | null } | null>(null)
    const currentEpisodeNumber = selection?.mediaId === mediaId ? selection.episode : null
    const initializedMedia = selection?.mediaId ?? null
    const setSelectedEpisodeNumber = React.useCallback((episode: number | null) => setSelection({ mediaId, episode }), [mediaId])
    // A running playlist opens its online episode with ?episode= (global-playlist-manager "play-episode", web urlEpNumber)
    const setRouteParams = useSetRouteParams()
    const { episode: urlEpisodeParam } = useLocalSearchParams<{ episode?: string }>()
    const urlEpisode = urlEpisodeParam ? Number(urlEpisodeParam) : undefined
    const { currentPlaylist, nextPlaylistEpisode, prevPlaylistEpisode, playEpisode: playPlaylistEpisode } = usePlaylistManager()
    const [preferredServer, setPreferredServer] = useAtom(__onlinestream_selectedServerAtom)
    const [server, setServer] = React.useState(preferredServer)
    const [quality, setQuality] = useAtom(__onlinestream_qualityAtom)
    const [dubbedByMedia, setDubbedByMedia] = useAtom(__onlinestream_dubbedPreferenceByMediaAtom)
    const [preferredProvider, setPreferredProvider] = useAtom(__onlinestream_selectedProviderAtom)
    const [providerByMedia, setProviderByMedia] = useAtom(__onlinestream_providerByMediaAtom)
    const { providerExtensions, providerExtensionOptions, ready: extensionsReady } = useHandleOnlinestreamProviderExtensions()
    const installedIds = React.useMemo(() => providerExtensions.map(p => p.id), [providerExtensions])
    // this anime's own provider, else the one picked last (onlinestream-provider-choice.ts)
    const mediaProvider = providerForMedia(providerByMedia, mediaId, preferredProvider, installedIds)
    const [provider, setProvider] = React.useState(mediaProvider)
    const [subtitlePreferences, setSubtitlePreferences] = useAtom(__onlinestream_subtitlePreferenceByMediaAtom)
    // The stream is built only while the player has (or wants) this page's stream
    const [active, setActive] = React.useState(false)
    const dubbed = dubbedByMedia[String(mediaId)] ?? false
    const setDubbed = React.useCallback((next: boolean) => {
        setDubbedByMedia(previous => (previous[String(mediaId)] ?? false) === next && Object.prototype.hasOwnProperty.call(previous, String(mediaId))
            ? previous : { ...previous, [String(mediaId)]: next })
    }, [mediaId, setDubbedByMedia])

    // The stored provider/server follow a change elsewhere; another anime starts from them again
    const [syncedProvider, setSyncedProvider] = React.useState(mediaProvider)
    if (syncedProvider !== mediaProvider) {
        setSyncedProvider(mediaProvider)
        setProvider(mediaProvider)
    }
    const [syncedServer, setSyncedServer] = React.useState(preferredServer)
    if (syncedServer !== preferredServer) {
        setSyncedServer(preferredServer)
        setServer(preferredServer)
    }
    // the source or audio just picked, while its list is fetched
    const [switching, setSwitching] = React.useState<{ provider?: string, dub?: boolean } | null>(null)
    // The language and its source, held for one episode at one provider (`request`): settings changed meanwhile do not switch
    // the running stream. `remember` once it plays; `back` = what played before, should the new source not load
    const [audioPin, setAudioPin] = React.useState<AudioPin | null>(null)
    // Sub/Dub just picked: the provider's first source of that kind plays, not the language kept from the other
    const [freshDub, setFreshDub] = React.useState<string | null>(null)
    const rememberAudio = useSetAtom(rememberAudioLanguageAtom)
    const ownLanguages = useAtomValue(ownAudioLanguagesAtom)
    const animeLanguage = useAtomValue(React.useMemo(() => atom(get => get(player_trackMemoryAtom)[String(mediaId)]?.audio), [mediaId]))
    // Another anime on the same page (relations): its stream is not playing yet; the player keeps the old one (detached below)
    const [syncedMedia, setSyncedMedia] = React.useState(mediaId)
    if (syncedMedia !== mediaId) {
        setSyncedMedia(mediaId)
        setProvider(mediaProvider)
        setServer(preferredServer)
        setActive(false)
        setSwitching(null)
        setAudioPin(null)
    }

    const { mutate: emptyCache, isPending: emptyingCache } = useOnlineStreamEmptyCache()
    const [cacheOpen, setCacheOpen] = React.useState(false)
    const [matchOpen, setMatchOpen] = React.useState(false)

    const extension = providerExtensions.find(p => p.id === provider)
    // a source without dub is asked for sub and says so (sourceAudio)
    const { dubbed: sourceDubbed, canSwitch: canSwitchAudio } = sourceAudio(extension, dubbed)
    // bumped to build the stream URL again from an unchanged source (after a source refresh)
    const [streamReload, setStreamReload] = React.useState(0)
    const [startSeconds, setStartSeconds] = React.useState<number | undefined>(undefined)
    // a stream switched while paused loads paused (switchedStreamStart); pausedRef follows what the player reports
    const [startPaused, setStartPaused] = React.useState(false)
    const [startPlaying, setStartPlaying] = React.useState(false)
    const pausedRef = React.useRef(false)
    const lastTimeRef = React.useRef(0)

    const {
        data: fetchedEpisodeList,
        isFetching: fetchingEpisodeList,
        isLoading: loadingEpisodeList,
        isSuccess: episodeListFetched,
        isError: episodeListFailed,
        error: episodeListFailure,
        refetch: retryEpisodeList,
    } = useGetOnlineStreamEpisodeList(mediaId, provider, sourceDubbed)
    // The list goes with its last reader (gcTime 0) and the hidden Online tab does not read (P5): shown again, the page
    // keeps the list it had for this anime, provider and audio while the list is fetched again, instead of building its
    // skeleton and then all rows anew
    const listKey = `${mediaId}|${provider}|${sourceDubbed}`
    const episodeListResponse = useKeptEpisodeList(fetchedEpisodeList, listKey)
    // no entry at this provider is an empty list, not a provider error
    const episodeListError = episodeListFailed && !isNoEntryFound(episodeListFailure)
    const episodes = episodeListResponse?.episodes
    const sortedEpisodes = React.useMemo(() => [...(episodes ?? [])].filter(Boolean).sort((a, b) => a.number - b.number), [episodes])
    // V1: ten episodes from the next unwatched one, the rest behind "Show all" in place (per anime)
    const [allShownFor, setAllShownFor] = React.useState<number | null>(null)
    const windowed = React.useMemo(() => episodeWindow(sortedEpisodes, progress), [sortedEpisodes, progress])
    const listed = allShownFor === media.id ? sortedEpisodes : windowed
    const ts = useThemeSettings()
    const currentEpisode = episodes?.find(e => e.number === currentEpisodeNumber)
    // the card above the list shows the chosen episode (often the next unwatched one): same spoiler rule as the rows
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: media.id, episodeNumber: currentEpisode?.number, watchedProgress: progress })
    // the provider's neighbours of the episode: a gap in the numbering is stepped over (mobile-episode-selection)
    const episodeNumbers = React.useMemo(() => sortedEpisodes.map(e => e.number), [sortedEpisodes])
    const previousNumber = neighbourEpisode(episodeNumbers, currentEpisodeNumber, "previous")
    const nextNumber = neighbourEpisode(episodeNumbers, currentEpisodeNumber, "next")
    // Opening the page (or a list without the chosen episode) picks the episode only: the one in the link, the one chosen
    // this session, the next to watch, the first; a running episode stays, also when the list lacks it (episodeForList)
    const listEpisode = episodes?.length ? episodeForList({ mediaId, numbers: episodeNumbers, progress, urlEpisode,
        current: initializedMedia === mediaId ? currentEpisodeNumber : null, playing: active }) : null
    if (episodes?.length && (initializedMedia !== mediaId || listEpisode !== currentEpisodeNumber)) setSelection({ mediaId, episode: listEpisode })
    // Q1: the wanted episode this source lacks. Nothing starts in its place, the page says so and offers the ways on; a
    // list that has it (another source, a new match) selects it.
    const [missing, setMissing] = React.useState<{ mediaId: number, episode: number } | null>(null)
    if (missing?.mediaId === mediaId && episodeNumbers.includes(missing.episode)) {
        setMissing(null)
        setSelection({ mediaId, episode: missing.episode })
    }
    const missingText = (episode: number) => t(`Episode ${episode} isn't available from this source.`, `Folge ${episode} gibt es bei dieser Quelle nicht.`)
    // the toast as well: the notice can lie below the head of the page
    const showMissing = (episode: number) => {
        setMissing({ mediaId, episode })
        toast.warning(missingText(episode))
    }

    const {
        data: episodeSource,
        isLoading: loadingEpisodeSource,
        isFetching: fetchingEpisodeSource,
        isError: episodeSourceError,
        error: episodeSourceErrorValue,
        refetch: retryEpisodeSource,
    } = useGetOnlineStreamEpisodeSource(
        mediaId,
        provider,
        currentEpisodeNumber,
        sourceDubbed,
        !!mediaId && currentEpisodeNumber !== null && (episodeListFetched || (!!episodes && !episodeListFailed))
            && initializedMedia === mediaId && !!episodes?.some(e => e.number === currentEpisodeNumber),
    )
    const { mutateAsync: refreshEpisodeSource } = useRefreshOnlineStreamEpisodeSource()

    const episodeListLoading = fetchingEpisodeList || loadingEpisodeList
    // a slow source gets a hint after 12 s; the query itself gives up after 30 s (useGetOnlineStreamEpisodeList)
    const waitingForList = loadingEpisodeList && !episodes
    const [listAttempt, setListAttempt] = React.useState(0)
    const [listWait, setListWait] = React.useState<ReturnType<typeof episodeListWait>>("loading")
    React.useEffect(() => {
        if (!waitingForList) return
        const timer = setTimeout(() => setListWait(episodeListWait(EPISODE_LIST_SLOW_MS)), EPISODE_LIST_SLOW_MS)
        return () => {
            clearTimeout(timer)
            setListWait("loading")
        }
    }, [waitingForList, listKey, listAttempt])
    const retryList = () => {
        setListAttempt(n => n + 1)
        retryEpisodeList()
    }
    const listTimedOut = episodeListFailure instanceof TimeLimitError
    const episodeLoading = loadingEpisodeSource || fetchingEpisodeSource

    const serverStatuses = React.useMemo(() => episodeSource?.servers ?? [], [episodeSource?.servers])
    const selectedServerStatus = serverStatuses.find(status => status.server === server)
    const videoSources = React.useMemo(() => playableVideoSources(episodeSource, server), [episodeSource, server])
    // an addon's answer also carries the torrents it found (core/stremio/provider.ts)
    const torrents = React.useMemo(() => (episodeSource as { torrents?: StremioTorrent[] } | undefined)?.torrents ?? [], [episodeSource])
    const servers = React.useMemo(() => episodeServers(episodeSource), [episodeSource])
    // A stream addon lists its streams (full texts) and plays the one picked, never just the first; the next episode keeps
    // the stream of the same name (carriedStreamPick)
    const stremio = isStremioProvider(provider)
    const pickKey = `${provider}|${sourceDubbed}`
    const [streamPick, setStreamPick] = React.useState<{ key: string } & StreamPick | null>(null)
    const [picker, setPicker] = React.useState<"box" | "full" | null>(null)
    const choices = React.useMemo(() => stremio ? streamChoices(videoSources) : [], [stremio, videoSources])
    const picked = stremio && streamPick?.key === pickKey ? carriedStreamPick(choices, streamPick, currentEpisodeNumber ?? -1) : undefined
    const rememberPick = (value: string) => setStreamPick({ key: pickKey, episode: currentEpisodeNumber ?? -1, quality: value,
        name: choices.find(choice => choice.quality === value)?.name ?? value })
    const sourceRequest = `${mediaId}|${provider}|${sourceDubbed}|${currentEpisodeNumber}`
    // Every language as a stream of its own (audioLanguages): the language decides which source plays
    const languageSources = React.useMemo(() => stremio ? [] : servers
        .filter(name => serverStatuses.find(status => status.server === name)?.status !== "unavailable")
        .flatMap(name => playableVideoSources(episodeSource, name)), [stremio, servers, serverStatuses, episodeSource])
    const languages = React.useMemo(() => sourceLanguages(languageSources), [languageSources])
    const pin = audioPin?.request === sourceRequest ? audioPin : null
    const isFreshDub = freshDub === `${mediaId}|${dubbed}`
    const wishes = React.useMemo(() => pin ? (pin.language ? [pin.language] : [])
        : isFreshDub ? [] : ownAudioWishes(animeLanguage, ownLanguages, !!ownLanguages), [pin, isFreshDub, animeLanguage, ownLanguages])
    const heard = React.useMemo(() => languages.length ? audioSource(videoSources, { server, quality, pinned: pin?.source, wishes }) : null,
        [languages, videoSources, server, quality, pin?.source, wishes])
    const videoSource = React.useMemo(() => heard?.source ?? (episodeSource ? pickedVideoSource(videoSources, server, quality, picked) : undefined),
        [heard, episodeSource, videoSources, server, quality, picked])
    // what the core's download of this episode will take, which need not be what the player plays
    const downloadQuality = React.useMemo(() => sureQuality(episodeSource?.videoSources ?? [], server ?? "", quality || "Auto"), [episodeSource, server, quality])

    // A server the sources do not have gives way to the first one
    if (servers.length && (!server || !servers.includes(server))) setServer(servers[0])

    // The stream for the source (web: the stream URL effect), only while playing. Each playable source has a key; the
    // URL built for an older key is not used, so a new source starts at "Loading stream" like the web's setUrl(null).
    const unavailable = active && selectedServerStatus?.status === "unavailable"
    // "Retry source" holds the stream back until the source has answered again, else the old address starts first
    const [retrying, setRetrying] = React.useState<string | null>(null)
    const streamKey = onlineStreamKey({ wanted: active && !unavailable, held: retrying === sourceRequest, provider, dubbed: sourceDubbed, source: videoSource, attempt: streamReload })
    const [built, setBuilt] = React.useState<{ key: string, stream: OnlineStream } | null>(null)
    const stream = built && built.key === streamKey ? built.stream : null
    const url = stream?.url ?? null
    const subtitleTracks = stream?.subtitles
    const streamHeaders = stream?.headers
    const audioTracks = stream?.audioTracks
    const mpvOptions = stream?.mpvOptions
    // the cycler clears the URL to show "Loading stream" until the next candidate is built
    // eslint-disable-next-line react-hooks/preserve-manual-memoization -- stable setter on purpose (the cycler keeps it); the compiler then leaves this page plain React
    const setUrl = React.useCallback((value: string | null) => {
        if (value === null) setBuilt(null)
    }, [])

    // A playback error belongs to the source it happened with (web: reset with every new source)
    const sourceKey = onlineSourceKey({ provider, server, dubbed: sourceDubbed, episode: currentEpisodeNumber, url: videoSource?.url, attempt: streamReload })
    const sourceKeyRef = React.useRef(sourceKey)
    React.useLayoutEffect(() => {
        sourceKeyRef.current = sourceKey
    })
    const [errorState, setErrorState] = React.useState<{ key: string, message: string } | null>(null)
    // eslint-disable-next-line react-hooks/preserve-manual-memoization -- stable setter on purpose (the player keeps it); the compiler then leaves this page plain React
    const setPlaybackError = React.useCallback((message: string | null) => {
        setErrorState(message ? { key: sourceKeyRef.current, message } : null)
    }, [])
    const playbackError = unavailable
        ? selectedServerStatus?.error || t(`${selectedServerStatus?.server} is listed for this episode, but Seanime cannot play it directly.`,
            `${selectedServerStatus?.server} ist für diese Folge gelistet, lässt sich in Seanime aber nicht direkt abspielen.`)
        : errorOfSource(errorState, sourceKey)

    // Through the server's proxy when the provider needs headers (the token goes into that URL only)
    const { getHMACTokenQueryParam } = useServerHMACAuth()
    const tokenQuery = useLatestFunction(getHMACTokenQueryParam)
    React.useEffect(() => {
        if (!streamKey || !videoSource) return
        let cancelled = false
        const source = videoSource
        void (async () => {
            // the headers go to mpv, the server's proxy is not there (docs/EIGENER-KERN.md §4s)
            // names and counts only, never addresses or values (docs/EIGENER-KERN.md §4m, 3f-2)
            logger("Onlinestream").info(`playing directly, no proxy: ${source.type ?? "-"}, header fields ${Object.keys(source.headers ?? {}).join("/") || "none"}, subtitles ${source.subtitles?.length ?? 0}`)
            if (!cancelled) setBuilt({ key: streamKey, stream: buildOnlineStream(source, "", "", true) })
        })()
        return () => {
            cancelled = true
        }
    }, [streamKey, videoSource, tokenQuery])

    const cycler = useOnlinestreamAutoProviderCycler({
        mediaId,
        provider,
        server,
        url,
        sourceKey,
        providerExtensions,
        dubbed,
        sourceDubbed,
        currentEpisodeNumber,
        episodeListResponse,
        episodeListLoading,
        isEpisodeListFetched: episodeListFetched,
        isEpisodeListError: episodeListFailed,
        episodeSource,
        episodeSourceLoading: episodeLoading,
        isEpisodeSourceError: episodeSourceError,
        episodeSourceErrorText: serverErrorOf(episodeSourceErrorValue),
        playbackError,
        setProvider,
        setServer,
        setSelectedEpisodeNumber,
        setUrl,
        reloadStream: () => setStreamReload(n => n + 1),
        setPlaybackError,
        refreshEpisodeSource,
        // the picked language does not load: what played before goes on at the same place
        onSourceFailed: () => {
            if (!pin?.back) return false
            setErrorState(null)
            setAudioPin({ request: sourceRequest, ...pin.back })
            if (pin.back.source.server !== server) setServer(pin.back.source.server)
            const name = trackLanguageName(pin.language ?? "", t) || pin.language
            toast.warning(t(`${name} could not be loaded. The previous language stays.`, `${name} konnte nicht geladen werden. Die bisherige Sprache bleibt.`))
            return true
        },
    })
    // The episode starts: its language and source are settled once, over all servers. A stream the cycler found stays
    if (active && !pin && languages.length && !cycler.isTrying) {
        const choice = url ? heard : audioSource(languageSources, { server, quality, wishes })
        if (choice) {
            setAudioPin({ request: sourceRequest, language: choice.language, source: { server: choice.source.server, quality: choice.source.quality }, remember: isFreshDub ? "anime" : undefined })
            if (choice.source.server !== server) setServer(choice.source.server)
        }
    }

    const sourceAnswered = useLatestFunction((request: string) => {
        setRetrying(current => current === request ? null : current)
        // another episode or source chosen meanwhile keeps its stream
        if (request === sourceRequest) setStreamReload(n => n + 1)
    })
    // "Retry source": the source is asked for again and its stream starts over, also when the source comes back with the
    // same URL (a new attempt is a new source key: the old error goes, the stream is built and loaded again)
    const retrySource = () => {
        setErrorState(null)
        cycler.clearFailure()
        setUrl(null)
        setRetrying(sourceRequest)
        // a source that is there gave a dead stream: the core would hand out the same kept address again
        const answer: Promise<unknown> = episodeSource && !episodeSourceError && provider && currentEpisodeNumber !== null
            ? withProviderTimeout(refreshEpisodeSource({ mediaId, provider, episodeNumber: currentEpisodeNumber, dubbed: sourceDubbed, refresh: true }),
                providerTimeoutMs(provider))
            : retryEpisodeSource()
        void answer.catch(() => {}).finally(() => sourceAnswered(sourceRequest))
    }

    // ── Starting playback: one player over all pages, so a saved episode or a server stream makes way ──
    const setNativePlayerState = useSetAtom(nativePlayer_stateAtom)
    const setOfflineItem = useSetAtom(player_offlineItemAtom)
    const setSmall = useSetAtom(player_miniAtom)
    // r22: a tap on the page plays in the box (small), "Continue" and a playlist start fullscreen, the player's own
    // previous/next keeps whatever size it has
    const start = useLatestFunction((resumeAt?: number, size: "box" | "full" | "keep" = "box") => {
        setOfflineItem(null)
        setNativePlayerState(nativePlayer_initialState)
        if (size !== "keep") setSmall(size === "box")
        setStartSeconds(resumeAt)
        setStartPaused(false)
        setStartPlaying(false)
        pausedRef.current = false
        setErrorState(null)
        lastTimeRef.current = 0
        // an episode played again starts anew for the cycler too: with the old time it dropped the error of a dead link
        cycler.clearFailure()
        // a tap on the episode whose stream failed: the same address has to be opened again
        if (playbackError) setStreamReload(n => n + 1)
        setActive(true)
    })
    // a stream addon first shows its streams; the pick starts the player (pickStream)
    const play = useLatestFunction((size: "box" | "full" = "box") => {
        if (isStremioProvider(provider)) setPicker(size)
        else start(undefined, size)
    })
    const pickStream = (value: string) => {
        rememberPick(value)
        const size = picker ?? "box"
        setPicker(null)
        start(undefined, size)
    }


    const isOnline = useIsOnline()
    // without a network a saved episode plays from the device, no source could answer
    const playSavedEpisode = usePlaySavedEpisode()
    const playSavedOffline = useLatestFunction((number: number) => playSavedEpisode(mediaId, number, { onlyOffline: true }))

    // Home "Continue" opened this anime: play once the episode is picked
    const { playNext, resetPlayNext } = usePlayNext()
    const playWanted = useLatestFunction(() => {
        resetPlayNext()
        const wanted = wantedEpisode({ mediaId, progress, total: media.episodes, urlEpisode })
        if (wanted !== null && playSavedOffline(wanted)) return
        const lacking = missingWantedEpisode({ mediaId, numbers: episodeNumbers, progress, total: media.episodes, urlEpisode })
        if (lacking === null) play("full")
        // openLinkedEpisode says it for the episode of a link
        else if (urlEpisode === undefined) showMissing(lacking)
    })
    const listReady = initializedMedia === mediaId && !!episodes?.length
    React.useEffect(() => {
        if (mediaId && playNext === mediaId && listReady) playWanted()
    }, [playNext, mediaId, listReady, playWanted])

    // set while a playlist's next episode waits for the player to close (below the player's events)
    const [startWhenClosed, setStartWhenClosed] = React.useState(false)

    const selectEpisode = (number: number) => {
        setMissing(null)
        if (playSavedOffline(number)) return
        if (number === currentEpisodeNumber) {
            play()
            return
        }
        rememberMobileEpisode(mediaId, number)
        setUrl(null)
        setSelectedEpisodeNumber(number)
        // with a stream addon the episode loads behind the picker before start(): not at the place of the one before
        setStartSeconds(undefined)
        setStartPaused(false)
        setStartPlaying(false)
        pausedRef.current = false
        lastTimeRef.current = 0
        play()
    }

    // the play button on the card is no mere opening: it plays, whatever "Play as soon as it opens" says
    const playCurrent = () => {
        if (currentEpisodeNumber === null) return
        askPlayOnLoad(playEpisodeKey(mediaId, currentEpisodeNumber))
        selectEpisode(currentEpisodeNumber)
    }

    // the episode the arrows turned to while nothing played: its card stays a card while the source loads
    const [steppedTo, setSteppedTo] = React.useState<number | null>(null)
    const handlePlayEpisode = useLatestFunction((which: "next" | "previous", fromPage = true) => {
        // a running playlist decides what comes next (web goToNextEpisode/goToPreviousEpisode)
        if (currentPlaylist) {
            playlistNavigation(nextPlaylistEpisode, prevPlaylistEpisode, playPlaylistEpisode).playEpisode(which)
            return
        }
        if (currentEpisodeNumber === null) return
        const target = which === "next" ? nextNumber : previousNumber
        if (target === null) return
        setMissing(null)
        rememberMobileEpisode(mediaId, target)
        setUrl(null)
        setSelectedEpisodeNumber(target)
        // the page's arrows only turn the page until something plays: its card has the play button
        if (!stepPlays(fromPage, active)) return setSteppedTo(target)
        start(undefined, fromPage ? "box" : "keep")
    })

    // A change of provider/server/audio/quality in the player carries on at the same place (web savePreviousStateThen),
    // paused if it was paused (S22: Dub paused at 0:40, Sub then played on from 0:43)
    const startWhereItIs = () => {
        // a stream that never showed a picture has no place of its own: the next one starts where it was to start
        if (active && lastTimeRef.current === 0) {
            setStartPaused(pausedRef.current)
            return
        }
        const next = switchedStreamStart(active, lastTimeRef.current, pausedRef.current)
        setStartSeconds(next.startSeconds)
        setStartPaused(next.startPaused)
        setStartPlaying(next.startPlaying)
    }
    // a source or audio switch waits for the other list; only the last tap counts
    const fetchEpisodeList = useFetchOnlineStreamEpisodeList()
    const switchRef = React.useRef(0)
    const listNumbers = (ofProvider: string, dub: boolean) => fetchEpisodeList(mediaId, ofProvider, dub)
        .then(response => (response?.episodes ?? []).filter(Boolean).map(e => e.number))
        .catch((error: unknown) => isNoEntryFound(error) ? [] : null)
    const applyProvider = (value: string) => {
        startWhereItIs()
        // kept for this anime; the global choice becomes the default for anime without their own
        setProviderByMedia(previous => withMediaProvider(previous, mediaId, value))
        setPreferredProvider(value)
        setProvider(value)
    }
    // CA1: while an episode plays, another source takes over only when its list has that episode
    const finishProviderSwitch = useLatestFunction((request: number, from: string, value: string, numbers: number[] | null) => {
        if (request !== switchRef.current) return
        setSwitching(null)
        if (from !== `${mediaId}|${provider}`) return
        const decision = active ? audioSwitchDecision(currentEpisodeNumber, numbers) : "switch"
        if (decision !== "switch") {
            toast.warning(providerSwitchMessage(decision, currentEpisodeNumber, t))
            return
        }
        applyProvider(value)
    })
    const changeProvider = (value: string) => {
        if (value === "add-provider") {
            router.push(EXTENSIONS_MARKETPLACE)
            return
        }
        const request = ++switchRef.current
        setSwitching(null)
        if (value === provider) return
        if (!active || cycler.isTrying) {
            applyProvider(value)
            return
        }
        const from = `${mediaId}|${provider}`
        setSwitching({ provider: value })
        void listNumbers(value, sourceAudio(providerExtensions.find(p => p.id === value), dubbed).dubbed)
            .then(numbers => finishProviderSwitch(request, from, value, numbers))
    }
    const changeServer = (value: string) => {
        startWhereItIs()
        setPreferredServer(value)
        setServer(value)
        setAudioPin(current => current && { request: current.request, language: current.language })
    }
    // Sub/Dub: the other audio's list is fetched first (onlinestream-audio-switch). Without the episode on screen, or
    // without a list, the audio and the running stream stay as they are and a toast says why; the episode never changes.
    const finishAudioSwitch = useLatestFunction((request: number, from: string, next: boolean, numbers: number[] | null) => {
        // a later tap, another anime or provider meanwhile: this answer is out of date
        if (request !== switchRef.current) return
        setSwitching(null)
        if (from !== `${mediaId}|${provider}` || next === dubbed) return
        const decision = audioSwitchDecision(currentEpisodeNumber, numbers)
        if (decision !== "switch") {
            toast.warning(audioSwitchMessage(decision, currentEpisodeNumber, next, t))
            return
        }
        startWhereItIs()
        setDubbed(next)
        setFreshDub(`${mediaId}|${next}`)
    })
    const changeDubbed = (next: boolean) => {
        const request = ++switchRef.current
        setSwitching(null)
        if (next === dubbed || !provider) return
        const from = `${mediaId}|${provider}`
        setSwitching({ dub: next })
        void listNumbers(provider, next).then(numbers => finishAudioSwitch(request, from, next, numbers))
    }

    // ── What the player reports back ──
    const eventsRef = React.useRef<OnlinePlayerEvents | null>(null)
    React.useLayoutEffect(() => {
        eventsRef.current = {
            loaded: () => {
                if (currentEpisodeNumber !== null) rememberMobileEpisode(mediaId, currentEpisodeNumber)
                setStartWhenClosed(false)
                if (url) {
                    if (pin?.remember && pin.language) rememberAudio({ mediaId, language: pin.language, everywhere: pin.remember === "all" })
                    if (pin?.remember || pin?.back || pin?.switching) setAudioPin({ request: pin.request, language: pin.language, source: pin.source })
                    setFreshDub(null)
                }
                cycler.onLoadedMetadata()
            },
            playing: isPlaying => {
                pausedRef.current = !isPlaying
                if (isPlaying) setStartPaused(false)
            },
            time: seconds => {
                lastTimeRef.current = seconds
                cycler.onTimeUpdate(seconds)
            },
            // a stream that played already shows its error; one that never started goes to the cycler (refresh, next).
            // The cycler knows which: lastTimeRef still holds the place of the stream before a source or server switch
            error: reason => {
                if (cycler.hasPlayed()) setPlaybackError(reason)
                else cycler.onPlaybackError(reason)
            },
            playEpisode: which => handlePlayEpisode(which, false),
            quality: value => {
                startWhereItIs()
                if (stremio) rememberPick(value)
                else setQuality(value)
                if (!heard) return
                const source = { server: heard.source.server, quality: value }
                const next = audioSource(videoSources, { server, quality: value, pinned: source, wishes: heard.language ? [heard.language] : [] })
                setAudioPin({ request: sourceRequest, language: next?.language ?? null, source, remember: next?.language !== heard.language ? "anime" : undefined })
            },
            audio: (language, inStream) => {
                if (!heard) return
                const running = { server: heard.source.server, quality: heard.source.quality }
                if (inStream && !pin?.switching) {
                    setAudioPin({ request: sourceRequest, language, source: running })
                    return
                }
                // still loading, and its source has this language too: the track is chosen when it is there
                if (sourceLanguages([heard.source]).some(code => sameLanguage(code, language))) {
                    setAudioPin({ ...pin, request: sourceRequest, language, source: running, remember: "all" })
                    return
                }
                const target = audioSource(languageSources, { server, quality, wishes: [language] })
                if (!target?.language || !sameLanguage(target.language, language)) return
                // a second tap while the first still loads: the place and the way back stay those of the stream before
                if (!pin?.back) startWhereItIs()
                const back = pin?.back ?? { language: heard.language, source: running }
                const source = { server: target.source.server, quality: target.source.quality }
                const isBack = back.source.server === source.server && back.source.quality === source.quality
                setErrorState(null)
                setAudioPin({ request: sourceRequest, language, source, remember: "all", switching: true, back: isBack ? undefined : back })
                if (source.server !== server) setServer(source.server)
            },
            retry: seconds => {
                if (seconds !== undefined) setStartSeconds(seconds)
                setStartPaused(false)
                retrySource()
            },
            subtitle: choice => setSubtitlePreferences(previous => ({
                ...previous,
                [String(mediaId)]: choice ? { language: choice.language, label: choice.label } : { off: true },
            })),
            closed: () => {
                setActive(false)
                setUrl(null)
                setStartSeconds(undefined)
                setStartPaused(false)
                setAudioPin(null)
                if (cycler.isTrying) cycler.cancel()
            },
        }
    })

    // The playlist's episode from the link (also while this page is already open): pick it, play it while the playlist
    // runs, then drop the parameter so the same episode can be asked for again (web removed it onCanPlay).
    // Before a playlist's online episode the server ends the running player session (playlist/manager.go playEpisode →
    // Terminate) and the player closes asynchronously: an episode of this page that is still in the player starts again
    // once the player has closed, or plays on in the same player if no session was ended (then "loaded" clears the wait).
    const onlineInPlayer = useAtomValue(player_onlineAtom)
    const openLinkedEpisode = useLatestFunction((linked: number) => {
        setRouteParams({ episode: undefined })
        if (!Number.isFinite(linked)) return
        const number = episodeInList(episodeNumbers, linked, media.episodes)
        if (number === null) {
            showMissing(linked)
            return
        }
        setMissing(null)
        rememberMobileEpisode(mediaId, number)
        setSelectedEpisodeNumber(number)
        if (!currentPlaylist) return
        if (active && onlineInPlayer?.events === eventsRef) setStartWhenClosed(true)
        else start(undefined, "full")
    })
    React.useEffect(() => {
        if (urlEpisode !== undefined && episodes?.length) openLinkedEpisode(urlEpisode)
    }, [urlEpisode, episodes, openLinkedEpisode])
    const startAfterClose = useLatestFunction(() => {
        setStartWhenClosed(false)
        start(undefined, "full")
    })
    React.useEffect(() => {
        if (startWhenClosed && !onlineInPlayer) startAfterClose()
    }, [startWhenClosed, onlineInPlayer, startAfterClose])
    // ── The player's view of this stream ──
    // the running episode at a source whose list lacks it (the source was changed elsewhere)
    const missingHere = active && !cycler.isTrying && !episodeListLoading && !!episodes?.length && currentEpisodeNumber !== null && !currentEpisode && !url
    const noPlayableSource = !episodeLoading && !!episodeSource && !videoSource
    const onlyTorrents = torrents.length > 0
    // said in the language asked for: the player keeps it past this page (OnlinePlayback playbackError)
    const failureIn = React.useCallback((t: Translate) => onlineSourceFailure({
        online: isOnline,
        noPlayableSource,
        sourceError: episodeSourceError || missingHere,
        onlyTorrents,
        sourceErrorText: missingHere ? t(`Episode ${currentEpisodeNumber} isn't available here`, `Folge ${currentEpisodeNumber} gibt es hier nicht`)
            : episodeSourceErrorValue instanceof TimeLimitError ? episodeSourceErrorValue.message
            : sourceErrorInAppLanguage((episodeSourceErrorValue as AxiosError<{ error: string }> | null)?.response?.data?.error, t),
        playbackError,
    }, t), [isOnline, noPlayableSource, episodeSourceError, missingHere, onlyTorrents, currentEpisodeNumber, episodeSourceErrorValue, playbackError])
    const sourceFailure = failureIn(t)
    const shownError = cycler.isTrying ? null : sourceFailure
    const info = React.useMemo<NativePlayer_PlaybackInfo>(() => {
        // beyond the generated type: the player reads them itself (player-logic sourceAudioFiles/sourceMpvOptions)
        const extras = { ...(audioTracks ? { audioTracks } : {}), ...(mpvOptions ? { mpvOptions } : {}) }
        return {
            ...extras,
            id: url ? `${url}#${streamReload}` : `online:${mediaId}:${currentEpisodeNumber ?? ""}`,
            // the server files it as "onlinestream" (PlayerScreen online → usePlayerServer origin); "url" is the nearest stream kind
            streamType: "url",
            streamPath: "",
            mimeType: "",
            streamUrl: url ?? "",
            contentLength: 0,
            subtitleTracks: subtitleTracks?.map(sub => ({ index: sub.index, src: sub.src, label: sub.label, language: sub.language, default: sub.default })),
            entryListData: entry.listData,
            episode: currentEpisode?.metadata,
            media,
            isNakamaWatchParty: false,
        }
    }, [url, streamReload, mediaId, currentEpisodeNumber, subtitleTracks, audioTracks, mpvOptions, entry.listData, currentEpisode?.metadata, media])
    const qualities = React.useMemo(() => [...new Set(videoSources.map(source => source.quality))], [videoSources])
    const audio = React.useMemo(() => {
        if (!heard) return undefined
        const stream = sourceLanguages([heard.source])
        return {
            stream,
            others: languages.filter(code => !stream.some(own => sameLanguage(own, code))),
            language: heard.language ?? undefined,
            switching: !!pin?.switching && !shownError,
            notes: languageNotes(languageSources, heard.source, server, quality),
            qualityNotes: qualityNotes(videoSources),
        }
    }, [heard, languages, pin?.switching, shownError, languageSources, videoSources, server, quality])
    // memoised: the player atom below is written whenever one of its values changes
    const download = React.useMemo(() => currentEpisode && videoSource ? onlineDownloadRequest({ media, episode: currentEpisode, source: videoSource, dubbed: sourceDubbed }) : null,
        [currentEpisode, videoSource, media, sourceDubbed])
    const hasPrevious = previousNumber !== null
    const hasNext = nextNumber !== null
    const loadingState = url ? null : cycler.isTrying ? t("Trying sources…", "Quellen werden probiert …") : t("Loading stream", "Stream wird geladen")

    const setOnline = useSetAtom(player_onlineAtom)
    React.useEffect(() => {
        if (!active || currentEpisodeNumber === null) return
        setOnline({
            info,
            params: { mediaId, episodeNumber: currentEpisodeNumber, provider: provider ?? "", server: server ?? "", quality: quality ?? "", dubbed: sourceDubbed },
            reload: streamReload,
            headers: streamHeaders,
            startSeconds,
            startPaused,
            startPlaying,
            loadingState,
            playbackError: shownError ? failureIn : null,
            hasNext,
            hasPrevious,
            qualities,
            quality: videoSource?.quality,
            ...(choices.length ? { qualityTexts: choices } : {}),
            ...(audio ? { audio } : {}),
            subtitlePreference: subtitlePreferences[String(mediaId)],
            download,
            events: eventsRef,
        })
    }, [active, info, mediaId, currentEpisodeNumber, provider, server, quality, sourceDubbed, streamReload, streamHeaders, startSeconds, startPaused, startPlaying, loadingState, shownError, failureIn, hasNext,
        hasPrevious, qualities, videoSource?.quality, choices, audio, subtitlePreferences, download, setOnline])

    // Another anime opened on this page: the stream of the one before keeps playing, without this page's controls
    const attachedMedia = React.useRef(mediaId)
    React.useEffect(() => {
        if (attachedMedia.current === mediaId) return
        attachedMedia.current = mediaId
        setOnline(current => detachedOnline(current, eventsRef))
    }, [mediaId, setOnline])
    // Leaving the anime page or its Online tab: the same, the stream plays on (mini player) without previous/next. The tab
    // stays built while hidden (P5, React's Activity runs this cleanup then too), so the page lets go of the stream as a
    // closed player leaves it: shown again it waits for a tap like a newly built one, with its episode and source kept
    const letGo = useLatestFunction(() => {
        setActive(false)
        setBuilt(null)
        setStartSeconds(undefined)
        setStartWhenClosed(false)
        setErrorState(null)
        setAudioPin(null)
        if (cycler.isTrying) cycler.cancel()
    })
    React.useEffect(() => () => {
        eventsRef.current = null
        setOnline(current => detachedOnline(current, eventsRef))
        letGo()
    }, [setOnline, letGo])

    // Rows draw again only when what they show changes, not with every fetch state of the page (provider switch + scrolling)
    const selectEpisodeStable = useLatestFunction(selectEpisode)
    const openEpisodeMenu = React.useCallback((anchor: CardMenuAnchor, episode: Onlinestream_Episode, title: string) =>
        setPluginMenu({ anchor, episode, title }), [])
    const hasEpisodeMenu = pluginItems.length > 0
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const renderEpisodeRow = React.useCallback((episode: Onlinestream_Episode) => <OnlineEpisodeRow episode={episode} media={media}
        selected={episode.number === currentEpisodeNumber} progress={progress}
        percent={startedPercent(watchHistory, mediaId, episode.number, progress)}
        hasMenu={hasEpisodeMenu} onSelect={selectEpisodeStable} onMenu={openEpisodeMenu} />,
    [media, mediaId, currentEpisodeNumber, progress, watchHistory, hasEpisodeMenu, selectEpisodeStable, openEpisodeMenu])

    // ── Page ──
    const playing =useAtomValue(player_onlineAtom)?.events === eventsRef && active

    // "Continue with episode N" in the head (play-request.ts): as a tap on that episode, once the list is there
    const [playRequest, setPlayRequest] = useAtom(playRequestAtom)
    const requested = playRequest?.view === "onlinestream" && playRequest.mediaId === mediaId ? playRequest.episode : null
    const startRequested = useLatestFunction((number: number) => {
        setPlayRequest(null)
        if (playing && number === currentEpisodeNumber) return
        const listed = episodeInList(episodeNumbers, number, media.episodes)
        if (listed !== null) selectEpisode(listed)
        else showMissing(number)
    })
    // the page's own notice lies below its head, so a tap there gets its answer as a toast too
    const sayNoList = useLatestFunction((episode: number) => {
        if (provider) toast.warning(!isOnline ? noConnectionText(t) : episodeListError ? t("Source error", "Fehler bei der Quelle") : missingText(episode))
    })
    const listGivesNothing = provider ? episodeListFailed || (episodeListFetched && !episodes?.length) : extensionsReady
    React.useEffect(() => {
        if (requested === null) return
        if (listGivesNothing) {
            setPlayRequest(null)
            if (!playSavedOffline(requested)) sayNoList(requested)
        } else if (provider && episodes?.length && initializedMedia === mediaId) startRequested(requested)
    }, [requested, listGivesNothing, provider, episodes, initializedMedia, mediaId, setPlayRequest, startRequested, sayNoList, playSavedOffline])
    // Home "Continue" the same: with an empty list playWanted never runs
    const wantedFromEmpty = mediaId && playNext === mediaId && listGivesNothing ? urlEpisode ?? (progress ?? 0) + 1 : null
    React.useEffect(() => {
        if (wantedFromEmpty === null) return
        resetPlayNext()
        if (!playSavedOffline(wantedFromEmpty)) sayNoList(wantedFromEmpty)
    }, [wantedFromEmpty, resetPlayNext, sayNoList, playSavedOffline])
    // r10a: New's anime page (part "anime-header"): compact glass controls and the next episode as a small card
    const fresh = usePart("anime-header") === "new"
    const [optionsOpen, setOptionsOpen] = React.useState(false)
    // sheets stand over every page: left through a link or for another anime, this page takes its own along
    const sheetsPage = useIsFocused() ? mediaId : null
    const [sheetsFor, setSheetsFor] = React.useState(sheetsPage)
    if (sheetsFor !== sheetsPage) {
        setSheetsFor(sheetsPage)
        if (sheetsFor !== null) {
            setMatchOpen(false)
            setPicker(null)
            setCacheOpen(false)
            setOptionsOpen(false)
            setPluginMenu(null)
        }
    }
    const canMatch = !!provider && !isStremioProvider(provider)
    // the player lies over the box (its stream is there); before, the box shows the episode and what the source does
    const playerOver = playing && !!url

    const serverOptions = servers.map(name => {
        const status = serverStatuses.find(item => item.server === name)
        return { value: name, label: status?.status === "unavailable" ? t(`${name} (not directly playable)`, `${name} (nicht direkt abspielbar)`) : name }
    })
    const missingEpisode = missing?.mediaId === mediaId ? missing.episode : missingHere ? currentEpisodeNumber : null
    const noEpisodes = !!provider && !episodeListLoading && !episodes?.length
    // the trial looks for the wanted episode; without one chosen it would start the first a source has (Q1)
    const tryAllSources = () => {
        const target = missingEpisode ?? currentEpisodeNumber ?? wantedEpisode({ mediaId, progress, total: media.episodes, urlEpisode })
        if (target !== null) {
            rememberMobileEpisode(mediaId, target)
            if (target !== currentEpisodeNumber) setSelectedEpisodeNumber(target)
        }
        cycler.tryAllProviders()
        // the trial needs the player: a provider counts as working once its stream plays
        start()
    }
    // the empty card and the notice of a missing episode have the button themselves
    const tryAllBelow = !cycler.isTrying && (missingEpisode !== null || (noEpisodes && !episodeListError))
    const tryAll = cycler.showButton && !tryAllBelow && <QuietAction icon={RefreshCw} tone="warning" disabled={false}
        label={cycler.isTrying ? t("Cancel", "Abbrechen") : t("Try all available sources", "Alle verfügbaren Quellen probieren")}
        onPress={() => {
            if (cycler.isTrying) {
                cycler.cancel()
                return
            }
            tryAllSources()
        }} />
    const sourceButtons = <>
        {!noEpisodes && <EpisodeDownloadButton compact media={media} episodes={episodes} provider={provider} providerName={extension?.name || provider} server={server} quality={quality} sureQuality={downloadQuality} dubbed={sourceDubbed} progress={progress}
            currentEpisode={currentEpisodeNumber} />}
        <RoundButton size={48} label={t("Source options", "Quellen-Optionen")} onPress={() => setOptionsOpen(true)}>
            <SlidersHorizontal size={19} color={colors.smText} />
        </RoundButton>
        {!noEpisodes && <RoundButton size={48} onPress={() => setViewMode(mode => mode === "list" ? "grid" : "list")}
            label={viewMode === "list" ? t("Switch to grid view", "Zur Rasteransicht wechseln") : t("Switch to list view", "Zur Listenansicht wechseln")}>
            {viewMode === "list" ? <Grid3x3 size={19} color={colors.smText} /> : <List size={19} color={colors.smText} />}
        </RoundButton>}
    </>
    // r10a New: source and server as two compact pills with their caption inside, then Sub/Dub and round glass buttons
    // (Download, the options with Manual match and the cache, list/grid); every action of Classic's rows stays
    const freshOptions = <View accessibilityLabel={t("Sources & playback options", "Quellen & Wiedergabeoptionen")} className="gap-2.5 pb-3 pt-2">
        <View className="flex-row gap-2">
            <Select accessibilityLabel={t("Source", "Quelle")} prefix={t("Source", "Quelle")} value={switching?.provider ?? provider ?? ""} placeholder={t("Select source", "Quelle auswählen")}
                options={[...providerExtensionOptions, { value: "add-provider", label: t("Find more sources", "Weitere Quellen finden") }]}
                onValueChange={changeProvider} className="min-w-0 flex-1" triggerClassName="min-h-12 rounded-full pl-4 pr-3" valueClassName="font-semibold" />
            {!!servers.length && <Select accessibilityLabel={t("Server", "Server")} prefix={t("Server", "Server")} value={server} placeholder={t("Server", "Server")}
                disabled={servers.length <= 1} options={serverOptions} onValueChange={changeServer}
                className="min-w-0 flex-1" triggerClassName="min-h-12 rounded-full pl-4 pr-3" valueClassName="font-semibold" />}
        </View>
        <View className="flex-row items-center gap-2">
            {!stremio && !!provider && (canSwitchAudio || !noEpisodes) && <AudioSwitch dubbed={sourceDubbed} canSwitch={canSwitchAudio} pending={switching?.dub} onChange={changeDubbed} className="w-[148px]" />}
            <View className="flex-1" />
            {sourceButtons}
        </View>
        {!!tryAll && <View className="-mx-2 flex-row">{tryAll}</View>}
    </View>

    // VT6: nothing installed: the empty state with its one button says it all
    const sourceOptions = extensionsReady && !provider ? null : fresh ? freshOptions : <View accessibilityLabel={t("Sources & playback options", "Quellen & Wiedergabeoptionen")} className="gap-2 pb-3 pt-4">
            <View className="flex-row flex-wrap gap-2">
                {/* a small caption over each field, as the manga page's SourceField (`.mobile-source-field`) */}
                <View className="min-w-[136px] flex-1 gap-1">
                    <Text className="px-1 text-xs font-semibold leading-[15.6px] text-sm-text-muted">{t("Source", "Quelle")}</Text>
                    <Select accessibilityLabel={t("Source", "Quelle")} value={switching?.provider ?? provider ?? ""} placeholder={t("Select source", "Quelle auswählen")}
                        options={[...providerExtensionOptions, { value: "add-provider", label: t("Find more sources", "Weitere Quellen finden") }]}
                        onValueChange={changeProvider} triggerClassName="rounded-surface-sm" />
                </View>
                {!!servers.length && <View className="min-w-[136px] flex-1 gap-1">
                    <Text className="px-1 text-xs font-semibold leading-[15.6px] text-sm-text-muted">{t("Server", "Server")}</Text>
                    <Select accessibilityLabel={t("Server", "Server")} value={server} placeholder={t("Server", "Server")} disabled={servers.length <= 1} triggerClassName="rounded-surface-sm"
                        options={servers.map(name => {
                            const status = serverStatuses.find(item => item.server === name)
                            return { value: name, label: status?.status === "unavailable" ? t(`${name} (not directly playable)`, `${name} (nicht direkt abspielbar)`) : name }
                        })}
                        onValueChange={changeServer} />
                </View>}
            </View>
            {/* the one row of New (freshOptions): Sub/Dub, then Download, the options and list/grid as buttons of one size */}
            <View className="flex-row items-center gap-2">
                {/* the app's one switch (Tabs): round gliding bubble; "Sub" and "Dub" in every language (4.5.1, Nick) */}
                {!stremio && !!provider && (canSwitchAudio || !noEpisodes) && <AudioSwitch dubbed={sourceDubbed} canSwitch={canSwitchAudio} pending={switching?.dub} onChange={changeDubbed} className="w-[148px]" />}
                <View className="flex-1" />
                {sourceButtons}
            </View>
            {!!tryAll && <View className="-mx-2 flex-row">{tryAll}</View>}
        </View>

    if (waitingForList) return <View>
        {sourceOptions}
        {listWait !== "loading" && <View className="mb-3">
            <Notice text={t("This source is taking long. You can keep waiting or choose another source above.", "Diese Quelle braucht lange. Du kannst weiter warten oder oben eine andere Quelle wählen.")}>
                <TextAction label={t("Try again", "Erneut versuchen")} onPress={retryList} />
            </Notice>
        </View>}
        <StreamPageSkeleton />
    </View>

    // New: the box is the 16:9 player place once the episode loads or plays; before that a compact card (r10a)
    const boxOpen = playing || (episodeLoading && steppedTo !== currentEpisodeNumber)
    // the player over the box shows the reason with its own "Try again"
    const playerSaysIt = playing && !!shownError
    const slotLoading = episodeLoading || (playing && !url && !shownError)
    const heading = currentEpisodeNumber !== null ? t(`Episode ${currentEpisodeNumber}`, `Folge ${currentEpisodeNumber}`) : t("Episodes", "Folgen")
    const card = (spoiler.isSpoiler && ts.hideAnimeSpoilerThumbnails ? "" : currentEpisode?.image || currentEpisode?.metadata?.episodeMetadata?.image) || backdropImageOf(media, entry.fanartImage)

    return <View className="min-w-0">
        {sourceOptions}

        {!(fresh && !boxOpen) && !(extensionsReady && !provider) && !(episodeListFetched && !episodes?.length) && <View className="mb-2 mt-1 flex-row items-center gap-2">
            <Text numberOfLines={2} className="min-w-0 flex-1 text-[17px] font-bold leading-[23px]">{heading}{currentEpisode?.title && !spoiler.hideFileName ? ` · ${currentEpisode.title.replaceAll("`", "'")}` : ""}</Text>
            <View className="flex-row overflow-hidden rounded-surface-sm" style={{ gap: 2 }}>
                <NavButton label={t("Previous episode", "Vorherige Folge")} disabled={!hasPrevious} onPress={() => handlePlayEpisode("previous")}>
                    <ChevronLeft size={20} color={colors.smText} />
                </NavButton>
                <NavButton label={t("Next episode", "Nächste Folge")} disabled={!hasNext} onPress={() => handlePlayEpisode("next")}>
                    <ChevronRight size={20} color={colors.smText} />
                </NavButton>
            </View>
        </View>}

        {!provider ? <PhoneEmpty title={t("No streaming source", "Keine Streaming-Quelle")}
            text={t("Install a streaming source under Extensions to watch here.", "Installiere unter Erweiterungen eine Streaming-Quelle, um hier zu schauen.")}>
            <SetupSourceButton animeId={mediaId} />
        </PhoneEmpty> : episodeListError ? <View accessibilityRole="alert"><PhoneEmpty title={isOnline ? t("Source error", "Fehler bei der Quelle") : t("No internet connection", "Keine Internetverbindung")}
            text={!isOnline ? noConnectionText(t) : listTimedOut
                ? t("The source did not answer in time. Try again or choose another source above.", "Die Quelle hat nicht rechtzeitig geantwortet. Versuche es erneut oder wähle oben eine andere Quelle.")
                : marketplaceLoadFailure(episodeListFailure) === "unreachable"
                    ? t("The source could not be reached. Try again or choose another source above.", "Die Quelle ist nicht erreichbar. Versuche es erneut oder wähle oben eine andere Quelle.")
                : t("This source could not load the episodes. Try again or choose another source above.", "Diese Quelle konnte die Folgen nicht laden. Versuche es erneut oder wähle oben eine andere Quelle.")}>
            <Button leftIcon={<RefreshCw size={18} color="#fff" />} onPress={retryList}>{t("Try again", "Erneut versuchen")}</Button>
        </PhoneEmpty></View> : !episodeListLoading && !episodes?.length ? <View accessibilityRole="summary"><PhoneEmpty title={t("No episodes from this source", "Keine Folgen bei dieser Quelle")}
            text={isStremioProvider(provider) ? t("Choose another source above.", "Wähle oben eine andere Quelle.")
                : t("The source may know this title under another name. Match it by hand or choose another source above.", "Die Quelle kennt den Titel vielleicht unter einem anderen Namen. Ordne ihn von Hand zu oder wähle oben eine andere Quelle.")}>
            {cycler.showButton && !cycler.isTrying && <Button labelLines={2} wrapperClassName="max-w-full" className="py-1.5" leftIcon={<RefreshCw size={18} color={colors.onBrand} />} onPress={tryAllSources}>
                {t("Try all available sources", "Alle verfügbaren Quellen probieren")}</Button>}
            {!isStremioProvider(provider) && <Button intent="secondary" leftIcon={<Search size={18} color={colors.smText} />} onPress={() => setMatchOpen(true)}>
                {t("Match by hand", "Von Hand zuordnen")}</Button>}
        </PhoneEmpty></View> : <>
            {missingEpisode !== null && !cycler.isTrying && <View className="mb-3">
                <Notice text={missingText(missingEpisode)}>
                    {providerExtensions.length > 1
                        ? <TextAction label={t("Try all available sources", "Alle verfügbaren Quellen probieren")} onPress={tryAllSources} />
                        : <TextAction label={t("Find more sources", "Weitere Quellen finden")} onPress={() => changeProvider("add-provider")} />}
                    {canMatch && <TextAction label={t("Match by hand", "Von Hand zuordnen")} onPress={() => setMatchOpen(true)} />}
                </Notice>
            </View>}
            {/* The web's inline player (r22): the box the player lies over while this page's stream plays; before that the
                episode with a play button and what the source is doing */}
            {/* While the player lies over the box it is black under it: the player is never drawn under the status bar, so a
                box scrolled up under it showed the episode picture over the video there (P15, 4.6.0) */}
            {fresh && !boxOpen ? <PlayerBoxSlot owner="online" active={playing} className="w-full flex-row items-center overflow-hidden rounded-surface bg-sm-surface-raised/90 p-2 pr-1">
                <Pressable accessibilityRole="button" accessibilityLabel={`${t("Play", "Abspielen")}: ${heading}`} disabled={currentEpisodeNumber === null}
                    onPress={playCurrent}
                    className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80">
                    <View className="aspect-video w-[128px] items-center justify-center overflow-hidden rounded-[10px] bg-sm-surface-control">
                        {!!card && <Image source={getImageUrl(card)} contentFit="cover" style={{ position: "absolute", inset: 0 }} accessibilityIgnoresInvertColors />}
                        <View className="h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/45">
                            <Play size={16} color="#fff" fill="#fff" />
                        </View>
                    </View>
                    <View className="min-w-0 flex-1 gap-0.5">
                        <Text numberOfLines={1} className="text-[16px] font-bold leading-[21px] text-sm-text">{heading}</Text>
                        {!!currentEpisode?.title && !spoiler.hideFileName && <Muted numberOfLines={2} className="text-[14px] leading-[19px]">{currentEpisode.title.replaceAll("`", "'")}</Muted>}
                    </View>
                </Pressable>
                <View className="flex-row">
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Previous episode", "Vorherige Folge")} accessibilityState={{ disabled: !hasPrevious }}
                        disabled={!hasPrevious} onPress={() => handlePlayEpisode("previous")}
                        className={cn("h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control", !hasPrevious && "opacity-35")}>
                        <ChevronLeft size={20} color={colors.smText} />
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Next episode", "Nächste Folge")} accessibilityState={{ disabled: !hasNext }}
                        disabled={!hasNext} onPress={() => handlePlayEpisode("next")}
                        className={cn("h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control", !hasNext && "opacity-35")}>
                        <ChevronRight size={20} color={colors.smText} />
                    </Pressable>
                </View>
            </PlayerBoxSlot> : <PlayerBoxSlot owner="online" active={playing} className={`aspect-video w-full overflow-hidden rounded-surface ${playerOver ? "bg-black" : "bg-sm-surface-raised"}`}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${t("Play", "Abspielen")}: ${heading}`} disabled={currentEpisodeNumber === null}
                onPress={playCurrent}
                className="flex-1 active:opacity-90">
                {!!card && !playerOver && <Image source={getImageUrl(card)} contentFit="cover" style={{ position: "absolute", inset: 0 }} accessibilityIgnoresInvertColors />}
                {/* full colour to start from; while it loads as dark as the player's own loading picture, which follows it */}
                <View className={cn("flex-1 items-center justify-center gap-2 px-6", slotLoading && "bg-black/50")}>
                    {slotLoading ? <>
                        <LoadingDisc />
                        <Text className="text-center text-[15px] text-white/80">{cycler.isTrying ? t("Trying sources…", "Quellen werden probiert …") : t("Loading stream", "Stream wird geladen")}</Text>
                    </> : <View className="h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-black/45">
                        <Play size={28} color="#fff" fill="#fff" />
                    </View>}
                </View>
            </Pressable>
            </PlayerBoxSlot>}
            {!!sourceFailure && !playerSaysIt && !cycler.isTrying && missingEpisode === null && <Muted accessibilityLiveRegion="polite" className="mt-3 text-[13px]">{sourceFailure}</Muted>}
            {!playerSaysIt && (episodeSourceError || !!playbackError || noPlayableSource) &&
                <Button intent="secondary" wrapperClassName="mt-3 self-start" loading={episodeLoading} onPress={retrySource}>{t("Try again", "Erneut versuchen")}</Button>}
            {!!mediaId && currentEpisodeNumber != null && <OnlinestreamTorrents torrents={torrents} mediaId={mediaId} episodeNumber={currentEpisodeNumber}
                aniDBEpisode={currentEpisode?.metadata?.aniDBEpisode || String(currentEpisodeNumber)} />}

            <View className="mt-4">
                {viewMode === "list" ? <>
                    {/* r18: only the rows near the screen are drawn (Black Clover 170, long series 1000+) */}
                    <WindowedRows items={listed} keyOf={onlineEpisodeKey} estimate={ONLINE_ROW_ESTIMATE} renderItem={renderEpisodeRow} />
                    {listed.length < sortedEpisodes.length
                        ? <Pressable accessibilityRole="button" onPress={() => setAllShownFor(media.id)}
                            className="mt-2 min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-control px-4 active:bg-sm-surface-raised">
                            <Text className="text-[15px] font-semibold">{t(`Show all ${sortedEpisodes.length} episodes`, `Alle ${sortedEpisodes.length} Folgen anzeigen`)}</Text>
                            <ChevronDown size={18} color={colors.smTextMuted} />
                        </Pressable>
                        : !!episodes?.length && <Muted className="py-2 text-center">{t("End", "Ende")}</Muted>}
                </> : <View className="flex-row flex-wrap gap-2">
                    {sortedEpisodes.map(episode => <OnlineEpisodeTile key={episode.number} episode={episode}
                        selected={episode.number === currentEpisodeNumber} watched={!!progress && episode.number <= progress}
                        onSelect={selectEpisodeStable} />)}
                </View>}
            </View>
        </>}

        {bottomSection}

        {stremio && <OnlinestreamStreamPicker open={picker !== null} onOpenChange={next => !next && setPicker(null)} episodeTitle={heading}
            choices={choices} current={active ? videoSource?.quality : undefined} loading={episodeLoading || (!episodeSource && !episodeSourceError)}
            failure={episodeSourceError ? sourceFailure : null} onRetry={retrySource} onPick={pickStream} />}
        {!!provider && !isStremioProvider(provider) && <OnlinestreamManualMappingSheet entry={entry} provider={provider} providerName={extension?.name || provider}
            noMatch={(episodeListFailed && !episodeListError) || (episodeListFetched && !episodes?.length)} open={matchOpen} onOpenChange={setMatchOpen} />}
        <Sheet compact open={optionsOpen} onOpenChange={setOptionsOpen} title={t("Source options", "Quellen-Optionen")}>
            <View className="gap-1">
                {canMatch && <Pressable accessibilityRole="button" onPress={() => { setOptionsOpen(false); setMatchOpen(true) }}
                    className="min-h-12 flex-row items-center gap-3 rounded-surface-sm px-3 active:bg-sm-surface-control">
                    <Search size={19} color={colors.smTextMuted} />
                    <Text className="flex-1 text-[16px] text-sm-text">{t("Match by hand", "Von Hand zuordnen")}</Text>
                </Pressable>}
                <Pressable accessibilityRole="button" onPress={() => { setOptionsOpen(false); setCacheOpen(true) }}
                    className="min-h-12 flex-row items-center gap-3 rounded-surface-sm px-3 active:bg-sm-surface-control">
                    <Settings size={19} color={colors.smTextMuted} />
                    <Text className="flex-1 text-[16px] text-sm-text">{t("Saved streams", "Gespeicherte Streams")}</Text>
                </Pressable>
            </View>
        </Sheet>
        <Dialog open={cacheOpen} onOpenChange={setCacheOpen} title={t("Saved streams", "Gespeicherte Streams")}
            description={t("Clears the saved streams of this anime. Use it when an episode does not load or stops.",
                "Leert die gespeicherten Streams dieses Anime. Hilft, wenn eine Folge nicht lädt oder hängt.")}>
            <View className="gap-2">
                {/* The request stays pending until the source is fetched again, which can take long; the cache is cleared right
                    away and a toast confirms it, so the dialog closes at once */}
                <Pressable accessibilityRole="button" disabled={emptyingCache || !mediaId} onPress={() => {
                    emptyCache({ mediaId })
                    setCacheOpen(false)
                }} className={cn("min-h-12 items-center justify-center rounded-surface-sm border border-sm-danger bg-sm-surface-raised active:opacity-80", emptyingCache && "opacity-60")}>
                    <Text className="text-[15px] font-semibold text-sm-danger">{emptyingCache ? t("Clearing…", "Wird geleert …") : t("Clear saved streams", "Gespeicherte Streams leeren")}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => setCacheOpen(false)}
                    className="min-h-12 items-center justify-center rounded-surface-sm bg-sm-surface-raised active:bg-sm-surface-control">
                    <Text className="text-[15px] font-semibold">{t("Cancel", "Abbrechen")}</Text>
                </Pressable>
            </View>
        </Dialog>
        <CardMenu anchor={pluginMenu?.anchor ?? null} title={pluginMenu?.title ?? ""} onClose={() => setPluginMenu(null)}
            items={pluginMenu ? pluginItems.map(item => ({ id: `${item.extensionId}:${item.id}`, label: item.label || "???", icon: Puzzle,
                onPress: () => runPlugin(item, { episode: pluginMenu.episode, type: "onlinestream" }) })) : []} />
    </View>
}

type OnlineEpisodeRowProps = {
    episode: Onlinestream_Episode
    media: NonNullable<Anime_Entry["media"]>
    selected: boolean
    progress: number
    /** how far a started episode is, for the bar */
    percent: number | undefined
    hasMenu: boolean
    onSelect: (number: number) => void
    onMenu: (anchor: CardMenuAnchor, episode: Onlinestream_Episode, title: string) => void
}

/** One list row; memo: a fetch state of the page leaves rows with the same props alone */
const OnlineEpisodeRow = React.memo(function OnlineEpisodeRow({ episode, media, selected, progress, percent, hasMenu, onSelect, onMenu }: OnlineEpisodeRowProps) {
    const t = useTr()
    const title = media.format === "MOVIE" ? t("Full movie", "Ganzer Film") : t(`Episode ${episode.number}`, `Folge ${episode.number}`)
    return <EpisodeRow mobileEntry selected={selected} media={media} image={episode.image} title={title} episodeTitle={episode.title}
        isWatched={progress ? episode.number <= progress : undefined} isFiller={episode.isFiller}
        episodeNumber={episode.number} watchedProgress={progress} percentageComplete={percent}
        onPress={() => onSelect(episode.number)}
        action={hasMenu ? <IconAction icon={Ellipsis} label={t("Episode options", "Optionen der Folge")}
            onPress={anchor => onMenu(anchor, episode, title)} /> : undefined} />
})

/** One grid tile; memo like the row */
const OnlineEpisodeTile = React.memo(function OnlineEpisodeTile({ episode, selected, watched, onSelect }: {
    episode: Onlinestream_Episode, selected: boolean, watched: boolean, onSelect: (number: number) => void
}) {
    const t = useTr()
    return <Pressable accessibilityRole="button" accessibilityState={{ selected }}
        accessibilityLabel={`${t(`Episode ${episode.number}`, `Folge ${episode.number}`)}${episode.title ? ` · ${episode.title.replace(/`/g, "'")}` : ""}`}
        onPress={() => onSelect(episode.number)}
        className={cn("h-12 min-w-12 items-center justify-center rounded-surface-sm px-3",
            // a filler: the raised tile with the warning tone's edge
            selected ? "bg-brand-500" : episode.isFiller ? "border border-sm-warning bg-sm-surface-raised active:bg-sm-surface-control" : "bg-sm-surface-raised active:bg-sm-surface-control",
            watched && !selected && "opacity-50")}>
        <Text className={cn("text-[15px] font-semibold", selected ? "text-white" : "text-sm-text")} style={{ fontVariant: ["tabular-nums"] }}>{episode.number}</Text>
    </Pressable>
})

/** `.mobile-source-more` buttons: quiet text with an icon, 48dp tall */
/** Sub/Dub ("Sub" and "Dub" in every language, 4.5.1); the half just picked shows a spinner until its list is there */
function AudioSwitch({ dubbed, canSwitch, pending, onChange, className }: {
    dubbed: boolean
    /** false: the source has no dub at all, so there is nothing to switch */
    canSwitch: boolean
    pending?: boolean
    onChange: (dub: boolean) => void
    className?: string
}) {
    const colors = useThemeColors()
    const t = useTr()
    if (!canSwitch) return <View className="min-h-12 justify-center px-2"><Muted className="text-[13px]">{t("Sub only", "Nur Sub")}</Muted></View>
    return <View accessibilityLabel={t("Audio", "Ton")} accessibilityState={{ busy: pending !== undefined }} className={className}>
        <Tabs value={dubbed ? "dub" : "sub"} onValueChange={value => onChange(value === "dub")}
            items={[{ value: "sub", label: "Sub" }, { value: "dub", label: "Dub" }]} />
        {pending !== undefined && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, right: pending ? 10 : "50%", marginRight: pending ? 0 : 6, justifyContent: "center" }}>
            <ActivityIndicator size={14} color={colors.smAccent} />
        </View>}
    </View>
}

function QuietAction({ icon: Icon, label, tone, disabled, onPress }: {
    icon?: React.ComponentType<{ size?: number, color?: string }>
    label: string
    tone?: "warning"
    disabled?: boolean
    onPress: () => void
}) {
    const colors = useThemeColors()
    const color = tone === "warning" ? colors.smWarning : colors.smTextMuted
    return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
        className={cn("min-h-12 shrink flex-row items-center gap-1.5 rounded-full px-2 active:bg-sm-surface-raised", disabled && "opacity-45")}>
        {!!Icon && <Icon size={18} color={color} />}
        <Text className="shrink text-[13px] font-medium" style={{ color }}>{label}</Text>
    </Pressable>
}

/** `.mobile-episode-navigation`: 48dp square buttons joined in one rounded group */
function NavButton({ label, disabled, onPress, children }: { label: string, disabled: boolean, onPress: () => void, children: React.ReactNode }) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
        className={cn("h-12 w-12 items-center justify-center bg-sm-surface-raised active:bg-sm-surface-control", disabled && "opacity-45")}>
        {children}
    </Pressable>
}

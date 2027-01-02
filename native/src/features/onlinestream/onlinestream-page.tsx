import { askPlayOnLoad, playEpisodeKey } from "@/features/player/logic/player-chrome"
import type { AnimeEntry, OnlineEpisode } from "@/api/types"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { forEpisodeType, usePluginActions, useRunPluginAction } from "@/features/plugin/plugin-actions"
import { useStreamEpisodeSource, useClearStreamCache, useFetchStreamSourceAhead, useReloadStreamEpisodeSource } from "@/api/hooks/onlinestream.hooks"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { TimeLimitError } from "@/api/client/requests"
import { Button } from "@/components/ui/button/button"
import { RoundButton } from "@/components/shared/floating-head"
import { usePart } from "@/lib/theme/use-ui-settings"
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal"
import List from "lucide-react-native/icons/list"
import { Muted } from "@/components/ui/text/text"
import { useWatchPositions } from "@/api/hooks/continuity.hooks"
import { usePlaySavedEpisode } from "@/features/android-downloads/logic/offline-start"
import { noConnectionText, useIsOnline } from "@/features/player/logic/player-connection"
import { useTr, type Translate } from "@/lib/language/app-language"
import { useLatestFunction } from "@/lib/helpers/debug"
import { SetupSourceButton } from "@/features/tour/mobile-tutorial"
import { atomWithStorage } from "@/lib/storage"
import { useThemeColors } from "@/lib/theme/appearance"
import { usePlayNext } from "@/state/playback.atoms"
import { emptyPlayerSession, playerSessionAtom } from "@/features/player/logic/native-player.atoms"
import { playerMiniAtom, playerOfflineItemAtom } from "@/features/player/logic/player.atoms"
import { stepPlays } from "@/features/player/logic/player-logic"
import { StreamPageSkeleton } from "@/features/entry/torrent-stream/stream-page-skeleton"
import { EpisodeDownloadButton } from "@/features/onlinestream/episode-download-sheet"
import { OnlinestreamManualMappingSheet } from "@/features/onlinestream/onlinestream-manual-matching"
import { OnlinestreamTorrents } from "@/features/onlinestream/onlinestream-torrents"
import { isStremioProvider, serverErrorOf, sourceErrorInAppLanguage } from "@/api/hooks/stremio.hooks"
import { askedEpisode, episodeInList, missingWantedEpisode, rememberMobileEpisode, wantedEpisode } from "@/features/onlinestream/logic/mobile-episode-selection"
import { playRequestAtom } from "@/features/entry/logic/play-request"
import { sourceAudio } from "@/features/onlinestream/logic/onlinestream-audio-switch"
import { toast } from "@/components/ui/toast/toast-store"
import { detachedOnline, type OnlinePlayerEvents, playerOnlineAtom } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { onlineSourceFailure } from "@/features/onlinestream/logic/onlinestream-source"
import { audioSource, downloadLanguages, pickedLanguage, pickedQuality, rememberAudioLanguageAtom } from "@/features/onlinestream/logic/onlinestream-languages"
import { trackLanguageName } from "@/features/player/logic/track-names"
import { OnlinestreamStreamPicker } from "@/features/onlinestream/onlinestream-stream-picker"
import { onlinestreamSubtitlePreferenceByMediaAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import { providerTimeoutMs, withProviderTimeout } from "@/features/onlinestream/logic/onlinestream-provider-trial"
import { useOnlinestreamAutoProviderCycler } from "@/features/onlinestream/logic/use-onlinestream-auto-provider-cycler"
import { usePlaylistManager } from "@/features/playlists/global-playlist-manager"
import { playlistNavigation } from "@/features/playlists/logic/mobile-playlist-state"
import type { AxiosError } from "axios"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useIsFocused, useLocalSearchParams } from "expo-router"
import { useSetRouteParams } from "@/lib/nav/route-params"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import Grid3x3 from "lucide-react-native/icons/grid-3x3"
import Puzzle from "lucide-react-native/icons/puzzle"
import { backdropImageOf } from "@/lib/helpers/media-images"
import React from "react"
import { View } from "react-native"
import { useEpisodeListWait, useOnlineEpisodes } from "@/features/onlinestream/logic/use-online-episodes"
import { useOnlinePlayer } from "@/features/onlinestream/logic/use-online-player"
import { useOnlineSourceChoice, useResetFor } from "@/features/onlinestream/logic/use-online-source-choice"
import { ADD_PROVIDER, useOnlineSourceSwitch } from "@/features/onlinestream/logic/use-online-source-switch"
import { useOnlineStream } from "@/features/onlinestream/logic/use-online-stream"
import { useDebounce } from "@/hooks/use-debounce"
import { useShowPlayerBox } from "@/features/onlinestream/logic/use-show-player-box"
import { useOnlineVideoSource, usePreferredStream } from "@/features/onlinestream/logic/use-online-video-source"
import { type AheadWatch, watchAhead } from "@/features/onlinestream/logic/onlinestream-ahead"
import { useStreamPlace } from "@/features/onlinestream/logic/use-stream-place"
import { EpisodeBox, EpisodeHeading } from "@/features/onlinestream/onlinestream-episode-box"
import { OnlinestreamEpisodes } from "@/features/onlinestream/onlinestream-episodes"
import { EpisodeListError, NoEpisodes } from "@/features/onlinestream/onlinestream-list-states"
import { AudioSwitch, SavedStreamsDialog, SourceOptions, SourceOptionsSheet, TryAllAction } from "@/features/onlinestream/onlinestream-source-options"

/*
 * The online streaming source of an anime page: source, server and audio, the chosen episode in the box the app's player
 * plays in (player-box.tsx), and the source's episodes. A tap on the box, an episode or previous/next plays in the box;
 * "Continue" from Home starts fullscreen. Opening the page only picks the episode. The player reports load, time and
 * errors back (OnlinePlayerEvents).
 */
const onlineEpisodeItems = forEpisodeType("onlinestream")

const onlinestreamEpisodeViewModeAtom = atomWithStorage<"list" | "grid">("sea-onlinestream-episode-view-mode", "list")

/** How long a playlist's next episode waits for the player of the last one to close */
const CLOSE_WAIT_MS = 3000
/** How long the chosen episode has to stay the same before its source is asked */
const EPISODE_SETTLE_MS = 400

export function OnlinestreamPage({ entry, bottomSection }: { entry: AnimeEntry, bottomSection?: React.ReactNode }) {
    const colors = useThemeColors()
    const t = useTr()
    const media = entry.media!
    const mediaId = entry.mediaId
    const progress = entry.listData?.progress ?? 0

    const [viewMode, setViewMode] = useAtom(onlinestreamEpisodeViewModeAtom)
    const pluginItems = usePluginActions("episodeGridItems", onlineEpisodeItems)
    const runPlugin = useRunPluginAction()
    const [pluginMenu, setPluginMenu] = React.useState<{ anchor: CardMenuAnchor, episode: OnlineEpisode, title: string } | null>(null)
    // A running playlist opens its online episode with ?episode=
    const setRouteParams = useSetRouteParams()
    const { episode: urlEpisodeParam } = useLocalSearchParams<{ episode?: string }>()
    const urlEpisode = urlEpisodeParam ? Number(urlEpisodeParam) : undefined
    const { currentPlaylist, nextPlaylistEpisode, prevPlaylistEpisode, playEpisode: playPlaylistEpisode } = usePlaylistManager()
    const choice = useOnlineSourceChoice(mediaId)
    const { provider, setProvider, server, setServer, quality, setQuality, dubbed, setDubbed, providerExtensions, providerExtensionOptions, extensionsReady } = choice
    const setSubtitlePreferences = useSetAtom(onlinestreamSubtitlePreferenceByMediaAtom)
    // The stream is built only while the player has (or wants) this page's stream
    const [active, setActive] = React.useState(false)
    // Another anime on the same page: its stream is not playing yet; the player keeps the old one (useOnlinePlayer)
    useResetFor(mediaId, () => setActive(false))
    const rememberAudio = useSetAtom(rememberAudioLanguageAtom)

    const { mutate: emptyCache, isPending: emptyingCache } = useClearStreamCache()
    const [cacheOpen, setCacheOpen] = React.useState(false)
    const [matchOpen, setMatchOpen] = React.useState(false)

    const extension = providerExtensions.find(p => p.id === provider)
    // a source without dub is asked for sub and says so
    const { dubbed: sourceDubbed, canSwitch: canSwitchAudio } = sourceAudio(extension, dubbed)
    const place = useStreamPlace()

    const upcoming = wantedEpisode({ mediaId, progress, total: media.episodes, urlEpisode })
    const episodeList = useOnlineEpisodes({ mediaId, provider, dubbed: sourceDubbed, progress, urlEpisode, wanted: upcoming, playing: active })
    const {
        episodes, currentEpisodeNumber, currentEpisode, setSelectedEpisodeNumber, chosen, episodeNumbers, previousNumber, nextNumber, missing, setMissing,
        loadingEpisodeList, episodeListFetched, episodeListFailed, episodeListError,
    } = episodeList
    const ts = useThemeSettings()
    // the card above the list shows the chosen episode (often the next unwatched one): same spoiler rule as the rows
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: media.id, episodeNumber: currentEpisode?.number, watchedProgress: progress })
    const missingText = (episode: number) => t(`Episode ${episode} isn't available from this source.`, `Folge ${episode} gibt es bei dieser Quelle nicht.`)
    // the toast as well: the notice can lie below the head of the page
    const showMissing = (episode: number) => {
        setMissing({ mediaId, episode })
        toast.warning(missingText(episode))
    }

    // tapped through quickly only the episode stopped at is looked up: four lookups at once took the last one from 5 to 18 s
    const settledEpisode = useDebounce(currentEpisodeNumber, EPISODE_SETTLE_MS)
    // one tap or step away from an episode that had settled is meant as it is
    const [askedAtOnce, setAskedAtOnce] = React.useState<number | null>(null)
    const episodeSettled = settledEpisode === null || settledEpisode === currentEpisodeNumber || askedAtOnce === currentEpisodeNumber
    const askAtOnce = (number: number) => {
        if (settledEpisode === null || settledEpisode === currentEpisodeNumber) setAskedAtOnce(number)
    }
    const prefer = usePreferredStream(mediaId, server, quality)
    const waitingForList = loadingEpisodeList && !episodes
    // the source is asked for as soon as provider and episode are known, not only once the list is on screen
    const askedNumber = askedEpisode({ listPending: waitingForList, listReady: episodeListFetched || (!!episodes && !episodeListFailed),
        providerReady: !!provider && (extensionsReady || !dubbed), chosen, current: currentEpisodeNumber, wanted: upcoming, settled: episodeSettled, numbers: episodeNumbers })
    const sourceQuery = useStreamEpisodeSource(mediaId, provider, askedNumber ?? currentEpisodeNumber, sourceDubbed, !!mediaId && askedNumber !== null, prefer, waitingForList)
    // until the list has the episode, the page says nothing of its source: the list's own failure comes first
    const sourceListed = !!episodes?.some(e => e.number === currentEpisodeNumber)
    const episodeSource = episodes ? sourceQuery.data : undefined
    const loadingEpisodeSource = sourceListed && sourceQuery.isLoading
    const fetchingEpisodeSource = sourceListed && sourceQuery.isFetching
    const episodeSourceError = sourceListed && sourceQuery.isError
    const episodeSourceErrorValue = sourceListed ? sourceQuery.error : null
    const retryEpisodeSource = sourceQuery.refetch
    const { mutateAsync: reloadEpisodeSource } = useReloadStreamEpisodeSource()
    const refreshEpisodeSource = (request: Parameters<typeof reloadEpisodeSource>[0]) => reloadEpisodeSource({ ...request, acceptsPartial: true, prefer })
    const fetchSourceAhead = useFetchStreamSourceAhead()

    const episodeListLoading = episodeList.fetchingEpisodeList || loadingEpisodeList
    const { listWait, retryList } = useEpisodeListWait(waitingForList, episodeList.listKey, episodeList.retryEpisodeList)
    const episodeLoading = loadingEpisodeSource || fetchingEpisodeSource || !episodeSettled

    const source = useOnlineVideoSource({ mediaId, active, episodeNumber: currentEpisodeNumber, episodeSource, provider, server, setServer, quality, dubbed, sourceDubbed })
    const { serverStatuses, videoSources, torrents, servers, stremio, choices, rememberPick, sourceRequest, languageSources, languages, pin, setAudioPin,
        isFreshDub, setFreshDub, heard, videoSource } = source
    const [picker, setPicker] = React.useState<"box" | "full" | null>(null)
    const saveLanguages = React.useMemo(() => downloadLanguages(languageSources), [languageSources])
    const stream = useOnlineStream({ active, provider, server, sourceDubbed, episodeNumber: currentEpisodeNumber, sourceRequest, videoSource, height: source.height,
        serverStatus: source.selectedServerStatus })
    const { url, clearStream, setStreamReload, setRetrying, playbackError, setPlaybackError, clearError } = stream

    const cycler = useOnlinestreamAutoProviderCycler({
        mediaId,
        provider,
        server,
        url,
        sourceKey: stream.sourceKey,
        providerExtensions,
        dubbed,
        sourceDubbed,
        currentEpisodeNumber,
        episodeListResponse: episodeList.episodeListResponse,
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
        setUrl: clearStream,
        reloadStream: () => setStreamReload(n => n + 1),
        setPlaybackError,
        refreshEpisodeSource,
        // the picked language does not load: what played before goes on at the same place
        onSourceFailed: () => {
            if (!pin?.back) return false
            clearError()
            setAudioPin({ request: sourceRequest, ...pin.back })
            if (pin.back.source.server !== server) setServer(pin.back.source.server)
            const name = trackLanguageName(pin.language ?? "", t) || pin.language
            toast.warning(t(`${name} could not be loaded. The previous language stays.`, `${name} konnte nicht geladen werden. Die bisherige Sprache bleibt.`))
            return true
        },
    })
    // The episode starts: its language and source are settled once, over all servers. A stream the cycler found stays
    if (active && !pin && languages.length && !cycler.isTrying) {
        const choice = url || source.playingOn ? heard : audioSource(languageSources, { server, quality, wishes: source.wishes })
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
        clearError()
        cycler.clearFailure()
        clearStream()
        // the first part of the new answer may lack the source held so far: what plays instead stays when that one comes
        setAudioPin(current => current && { ...current, source: undefined })
        setRetrying(sourceRequest)
        // a source that is there gave a dead stream: the core would hand out the same kept address again
        const answer: Promise<unknown> = episodeSource && !episodeSourceError && provider && currentEpisodeNumber !== null
            ? withProviderTimeout(refreshEpisodeSource({ mediaId, provider, episodeNumber: currentEpisodeNumber, dubbed: sourceDubbed, refresh: true }),
                providerTimeoutMs(provider))
            : retryEpisodeSource()
        void answer.catch(() => {}).finally(() => sourceAnswered(sourceRequest))
    }

    // ── Starting playback: one player over all pages, so a saved episode or a server stream makes way ──
    const setNativePlayerState = useSetAtom(playerSessionAtom)
    const setOfflineItem = useSetAtom(playerOfflineItemAtom)
    const setSmall = useSetAtom(playerMiniAtom)
    // A tap on the page plays in the box (small), "Continue" and a playlist start fullscreen, the player's own
    // previous/next keeps whatever size it has
    const start = useLatestFunction((resumeAt?: number, size: "box" | "full" | "keep" = "box") => {
        setOfflineItem(null)
        setNativePlayerState(emptyPlayerSession)
        if (size !== "keep") setSmall(size === "box")
        place.startAt(resumeAt)
        clearError()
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
    const listReady = chosen && !!episodes?.length
    React.useEffect(() => {
        if (mediaId && playNext === mediaId && listReady) playWanted()
    }, [playNext, mediaId, listReady, playWanted])

    // set while a playlist's next episode waits for the player to close (below the player's events)
    const [startWhenClosed, setStartWhenClosed] = React.useState(false)

    // a tap on an episode is no mere opening: it plays, whatever "Play as soon as it opens" says
    const selectEpisode = (number: number) => {
        setMissing(null)
        if (playSavedOffline(number)) return
        askPlayOnLoad(playEpisodeKey(mediaId, number))
        if (number === currentEpisodeNumber) {
            play()
            return
        }
        rememberMobileEpisode(mediaId, number)
        clearStream()
        askAtOnce(number)
        setSelectedEpisodeNumber(number)
        // with a stream addon the episode loads behind the picker before start(): not at the place of the one before
        place.startAt()
        play()
    }

    const playCurrent = () => {
        if (currentEpisodeNumber !== null) selectEpisode(currentEpisodeNumber)
    }

    // the episode the arrows turned to while nothing played: its card stays a card while the source loads
    const [steppedTo, setSteppedTo] = React.useState<number | null>(null)
    const handlePlayEpisode = useLatestFunction((which: "next" | "previous", fromPage = true) => {
        // a running playlist decides what comes next
        if (currentPlaylist) {
            playlistNavigation(nextPlaylistEpisode, prevPlaylistEpisode, playPlaylistEpisode).playEpisode(which)
            return
        }
        if (currentEpisodeNumber === null) return
        const target = which === "next" ? nextNumber : previousNumber
        if (target === null) return
        setMissing(null)
        rememberMobileEpisode(mediaId, target)
        clearStream()
        askAtOnce(target)
        setSelectedEpisodeNumber(target)
        // the page's arrows only turn the page until something plays: its card has the play button
        if (!stepPlays(fromPage, active)) return setSteppedTo(target)
        // the player's own buttons ask for it themselves
        if (fromPage) askPlayOnLoad(playEpisodeKey(mediaId, target))
        start(undefined, fromPage ? "box" : "keep")
    })

    const { switching, changeProvider, changeDubbed } = useOnlineSourceSwitch({
        mediaId, provider, dubbed, active, isTrying: cycler.isTrying, episodeNumber: currentEpisodeNumber, providerExtensions,
        applyProvider: value => {
            place.startWhereItIs(active)
            choice.pickProvider(value)
        },
        applyDubbed: next => {
            place.startWhereItIs(active)
            setDubbed(next)
            // the provider's first source of that kind plays, not the language kept from the other
            setFreshDub(`${mediaId}|${next}`)
        },
    })
    const changeServer = (value: string) => {
        place.startWhereItIs(active)
        choice.pickServer(value)
        setAudioPin(current => current && { request: current.request, language: current.language })
    }

    // ── What the player reports back ──
    const aheadRef = React.useRef<AheadWatch | null>(null)
    const askNextAhead = (seconds: number, controls: boolean) => {
        if (!provider || nextNumber === null || !isOnline || stremio || cycler.isTrying) return
        const key = `${mediaId}/${provider}/${sourceDubbed}/${nextNumber}`
        const { watch, due } = watchAhead(aheadRef.current, { key, seconds, minutes: media.duration, controls, now: Date.now() })
        aheadRef.current = due && fetchSourceAhead(mediaId, provider, nextNumber, sourceDubbed, { ...prefer, server: source.nextServer }, source.readAhead) ? { ...watch, askedAt: Date.now() } : watch
    }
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
            playing: place.onPlaying,
            time: (seconds, controls) => {
                place.onTime(seconds)
                cycler.onTimeUpdate(seconds)
                askNextAhead(seconds, controls)
            },
            // a stream that played already shows its error; one that never started goes to the cycler (refresh, next).
            // The cycler knows which: the kept place is still that of the stream before a source or server switch
            error: reason => {
                if (cycler.hasPlayed()) setPlaybackError(reason)
                else cycler.onPlaybackError(reason)
            },
            playEpisode: which => handlePlayEpisode(which, false),
            quality: value => {
                place.startWhereItIs(active)
                if (stremio) rememberPick(value)
                else setQuality(value)
                // another height of the same address: nothing else tells the player to load it
                if (value !== videoSource?.quality && videoSources.find(other => other.quality === value)?.url === videoSource?.url) setStreamReload(n => n + 1)
                if (heard) setAudioPin({ request: sourceRequest, ...pickedQuality({ ofServer: videoSources, heard, server, quality: value }) })
            },
            audio: (language, inStream) => {
                const next = heard && pickedLanguage({ sources: languageSources, heard, pin, server, quality, language, inStream })
                if (!next) return
                setAudioPin({ ...next.pin, request: sourceRequest })
                if (!next.load) return
                // a second tap while the first still loads: the place stays that of the stream before
                if (!pin?.back) place.startWhereItIs(active)
                clearError()
                if (next.pin.source && next.pin.source.server !== server) setServer(next.pin.source.server)
            },
            retry: seconds => {
                place.startAgain(seconds)
                retrySource()
            },
            subtitle: choice => setSubtitlePreferences(previous => ({
                ...previous,
                [String(mediaId)]: choice ? { language: choice.language, label: choice.label } : { off: true },
            })),
            closed: () => {
                setActive(false)
                clearStream()
                place.closed()
                setAudioPin(null)
                if (cycler.isTrying) cycler.cancel()
            },
        }
    })

    // The playlist's episode from the link (also while this page is already open): pick it, play it while the playlist
    // runs, then drop the parameter so the same episode can be asked for again.
    // Before a playlist's online episode the running player session ends and the player closes asynchronously: an
    // episode of this page that is still in the player starts again once the player has closed, or plays on in the same
    // player if no session was ended (then "loaded" clears the wait).
    const onlineInPlayer = useAtomValue(playerOnlineAtom)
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
        if (active && onlineInPlayer?.events === eventsRef) {
            // loaded into the same player it plays, also with "Auto play" off (it stood paused at 0:00)
            if (number !== currentEpisodeNumber) askPlayOnLoad(playEpisodeKey(mediaId, number))
            setStartWhenClosed(true)
        } else start(undefined, "full")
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
    // the ended session closes the player at once or not at all: a wait left standing (the same episode opened again loads
    // nothing) started the episode anew when the user closed the player later
    React.useEffect(() => {
        if (!startWhenClosed) return
        const timer = setTimeout(() => setStartWhenClosed(false), CLOSE_WAIT_MS)
        return () => clearTimeout(timer)
    }, [startWhenClosed])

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
    const loadingState = url ? null : cycler.isTrying ? t("Trying sources…", "Quellen werden probiert …") : t("Loading stream", "Stream wird geladen")
    useOnlinePlayer({ entry, active, events: eventsRef, episodes: episodeList, choice, source, stream, place, sourceDubbed, loadingState,
        failure: shownError ? failureIn : null })
    // Leaving the anime page or its Online tab: the stream plays on (mini player) without previous/next. The tab stays
    // built while hidden (React's Activity runs this cleanup then too), so the page lets go of the stream as a closed
    // player leaves it: shown again it waits for a tap like a newly built one, with its episode and source kept
    const setOnline = useSetAtom(playerOnlineAtom)
    const letGo = useLatestFunction(() => {
        setActive(false)
        clearStream()
        place.letGo()
        setStartWhenClosed(false)
        clearError()
        setAudioPin(null)
        if (cycler.isTrying) cycler.cancel()
    })
    React.useEffect(() => () => {
        eventsRef.current = null
        setOnline(current => detachedOnline(current, eventsRef))
        letGo()
    }, [setOnline, letGo])

    const showPlayerBox = useShowPlayerBox("online")
    const selectFromList = useLatestFunction((number: number) => {
        selectEpisode(number)
        // a stream addon shows its streams first
        if (!stremio) showPlayerBox()
    })
    const openEpisodeMenu = React.useCallback((anchor: CardMenuAnchor, episode: OnlineEpisode, title: string) =>
        setPluginMenu({ anchor, episode, title }), [])
    const { data: watchHistory } = useWatchPositions()

    // ── Page ──
    const playing = onlineInPlayer?.events === eventsRef && active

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
        } else if (provider && episodes?.length && chosen) startRequested(requested)
    }, [requested, listGivesNothing, provider, episodes, chosen, setPlayRequest, startRequested, sayNoList, playSavedOffline])
    // Home "Continue" the same: with an empty list playWanted never runs
    const wantedFromEmpty = mediaId && playNext === mediaId && listGivesNothing ? urlEpisode ?? progress + 1 : null
    React.useEffect(() => {
        if (wantedFromEmpty === null) return
        resetPlayNext()
        if (!playSavedOffline(wantedFromEmpty)) sayNoList(wantedFromEmpty)
    }, [wantedFromEmpty, resetPlayNext, sayNoList, playSavedOffline])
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
    const missingEpisode = missing ?? (missingHere ? currentEpisodeNumber : null)
    const noEpisodes = !!provider && !episodeListLoading && !episodes?.length
    // the trial looks for the wanted episode; without one chosen it would start the first a source has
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
    // nothing installed: the empty state with its one button says it all
    const sourceOptions = extensionsReady && !provider ? null : <SourceOptions fresh={fresh}
        providers={providerExtensionOptions} provider={switching?.provider ?? provider ?? ""} onProvider={changeProvider}
        servers={serverOptions} server={server} onServer={changeServer}
        audio={!stremio && !!provider && (canSwitchAudio || !noEpisodes)
            && <AudioSwitch dubbed={sourceDubbed} canSwitch={canSwitchAudio} pending={switching?.dub} onChange={changeDubbed} className="w-[148px]" />}
        buttons={<>
            {!noEpisodes && <EpisodeDownloadButton compact media={media} episodes={episodes} provider={provider} providerName={extension?.name || provider} server={server} quality={quality} dubbed={sourceDubbed} progress={progress}
                languages={saveLanguages} heardLanguage={heard?.language} canSwitchAudio={canSwitchAudio}
                currentEpisode={currentEpisodeNumber} />}
            <RoundButton size={48} label={t("Source options", "Quellen-Optionen")} onPress={() => setOptionsOpen(true)}>
                <SlidersHorizontal size={19} color={colors.smText} />
            </RoundButton>
            {!noEpisodes && <RoundButton size={48} onPress={() => setViewMode(mode => mode === "list" ? "grid" : "list")}
                label={viewMode === "list" ? t("Switch to grid view", "Zur Rasteransicht wechseln") : t("Switch to list view", "Zur Listenansicht wechseln")}>
                {viewMode === "list" ? <Grid3x3 size={19} color={colors.smText} /> : <List size={19} color={colors.smText} />}
            </RoundButton>}
        </>}
        tryAll={cycler.showButton && !tryAllBelow && <TryAllAction trying={cycler.isTrying} onPress={cycler.isTrying ? cycler.cancel : tryAllSources} />} />

    if (waitingForList) return <View>
        {sourceOptions}
        {listWait !== "loading" && <View className="mb-3">
            <Notice text={t("This source is taking long. You can keep waiting or choose another source above.", "Diese Quelle braucht lange. Du kannst weiter warten oder oben eine andere Quelle wählen.")}>
                <TextAction label={t("Try again", "Erneut versuchen")} onPress={retryList} />
            </Notice>
        </View>}
        <StreamPageSkeleton />
    </View>

    // The box is the 16:9 player place once the episode loads or plays; before that a compact card
    const boxOpen = playing || (episodeLoading && steppedTo !== currentEpisodeNumber)
    // the player over the box shows the reason with its own "Try again"
    const playerSaysIt = playing && !!shownError
    const slotLoading = episodeLoading || (playing && !url && !shownError)
    const hasPrevious = previousNumber !== null
    const hasNext = nextNumber !== null
    const heading = currentEpisodeNumber !== null ? t(`Episode ${currentEpisodeNumber}`, `Folge ${currentEpisodeNumber}`) : t("Episodes", "Folgen")
    const episodeTitle = spoiler.hideFileName ? undefined : currentEpisode?.title?.replaceAll("`", "'")
    const card = (spoiler.isSpoiler && ts.hideAnimeSpoilerThumbnails ? "" : currentEpisode?.image || currentEpisode?.metadata?.episodeMetadata?.image) || backdropImageOf(media, entry.fanartImage)

    return <View className="min-w-0">
        {sourceOptions}

        {!(fresh && !boxOpen) && !(extensionsReady && !provider) && !(episodeListFetched && !episodes?.length) &&
            <EpisodeHeading heading={heading} title={episodeTitle} hasPrevious={hasPrevious} hasNext={hasNext} onStep={which => handlePlayEpisode(which)} />}

        {!provider ? <PhoneEmpty title={t("No streaming source", "Keine Streaming-Quelle")}
            text={t("Install a streaming source under Extensions to watch here.", "Installiere unter Erweiterungen eine Streaming-Quelle, um hier zu schauen.")}>
            <SetupSourceButton animeId={mediaId} />
        </PhoneEmpty> : episodeListError ? <EpisodeListError failure={episodeList.episodeListFailure} onRetry={retryList} />
            : !episodeListLoading && !episodes?.length ? <NoEpisodes canMatch={canMatch} onMatch={() => setMatchOpen(true)}
                onTryAll={cycler.showButton && !cycler.isTrying ? tryAllSources : undefined} /> : <>
            {missingEpisode !== null && !cycler.isTrying && <View className="mb-3">
                <Notice text={missingText(missingEpisode)}>
                    {providerExtensions.length > 1
                        ? <TextAction label={t("Try all available sources", "Alle verfügbaren Quellen probieren")} onPress={tryAllSources} />
                        : <TextAction label={t("Find more sources", "Weitere Quellen finden")} onPress={() => changeProvider(ADD_PROVIDER)} />}
                    {canMatch && <TextAction label={t("Match by hand", "Von Hand zuordnen")} onPress={() => setMatchOpen(true)} />}
                </Notice>
            </View>}
            <EpisodeBox compact={fresh && !boxOpen} heading={heading} title={episodeTitle} image={card} canPlay={currentEpisodeNumber !== null} onPlay={playCurrent}
                playing={playing} playerOver={playerOver} hasPrevious={hasPrevious} hasNext={hasNext} onStep={which => handlePlayEpisode(which)}
                loadingText={!slotLoading ? null : cycler.isTrying ? t("Trying sources…", "Quellen werden probiert …") : t("Loading stream", "Stream wird geladen")} />
            {!!sourceFailure && !playerSaysIt && !cycler.isTrying && missingEpisode === null && <Muted accessibilityLiveRegion="polite" className="mt-3 text-[13px]">{sourceFailure}</Muted>}
            {!playerSaysIt && (episodeSourceError || !!playbackError || noPlayableSource) &&
                <Button intent="secondary" wrapperClassName="mt-3 self-start" loading={episodeLoading} onPress={retrySource}>{t("Try again", "Erneut versuchen")}</Button>}
            {!!mediaId && currentEpisodeNumber != null && <OnlinestreamTorrents torrents={torrents} mediaId={mediaId} episodeNumber={currentEpisodeNumber}
                aniDBEpisode={currentEpisode?.metadata?.aniDBEpisode || String(currentEpisodeNumber)} />}

            <OnlinestreamEpisodes viewMode={viewMode} episodes={episodeList.sortedEpisodes} listed={episodeList.listed} onShowAll={episodeList.showAll} media={media}
                selected={currentEpisodeNumber} progress={progress} watchHistory={watchHistory} onSelect={selectFromList}
                onMenu={pluginItems.length > 0 ? openEpisodeMenu : undefined} />
        </>}

        {bottomSection}

        {stremio && <OnlinestreamStreamPicker open={picker !== null} onOpenChange={next => !next && setPicker(null)} episodeTitle={heading}
            choices={choices} current={active ? videoSource?.quality : undefined} loading={episodeLoading || (!episodeSource && !episodeSourceError)}
            failure={episodeSourceError ? sourceFailure : null} onRetry={retrySource} onPick={pickStream} />}
        {canMatch && <OnlinestreamManualMappingSheet entry={entry} provider={provider} providerName={extension?.name || provider}
            noMatch={(episodeListFailed && !episodeListError) || (episodeListFetched && !episodes?.length)} open={matchOpen} onOpenChange={setMatchOpen} />}
        <SourceOptionsSheet open={optionsOpen} onOpenChange={setOptionsOpen} onMatch={canMatch ? () => setMatchOpen(true) : undefined} onSavedStreams={() => setCacheOpen(true)} />
        {/* clearing stays pending until the source is fetched again, which can take long: a toast confirms it, the dialog closes at once */}
        <SavedStreamsDialog open={cacheOpen} onOpenChange={setCacheOpen} clearing={emptyingCache} onClear={() => emptyCache({ mediaId })} />
        <CardMenu anchor={pluginMenu?.anchor ?? null} title={pluginMenu?.title ?? ""} onClose={() => setPluginMenu(null)}
            items={pluginMenu ? pluginItems.map(item => ({ id: `${item.extensionId}:${item.id}`, label: item.label || "???", icon: Puzzle,
                onPress: () => runPlugin(item, { episode: pluginMenu.episode, type: "onlinestream" }) })) : []} />
    </View>
}

import { ExtensionRepo_OnlinestreamProviderExtensionItem, Onlinestream_EpisodeListResponse, Onlinestream_EpisodeSource } from "@/api/generated/types"
import { logger, useLatestFunction } from "@/lib/helpers/debug"
import React from "react"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import {
    cyclerFailureText,
    getRefreshKey,
    noProvidersText,
    noWorkingProviderText,
    markSourceRefreshed,
    orderProviders,
    PLAYBACK_TIMEOUT_MS,
    playbackTimedOut,
    providerTimeoutMs,
    shouldRecoverStartup,
    sourceReloadSkipped,
    trialServerStep,
    withProviderTimeout,
} from "./onlinestream-provider-trial"

type TrialState = {
    providers: string[]
    providerIndex: number
    serverIndex: number
}

type RefreshEpisodeSourceVariables = {
    mediaId: number
    provider: string
    episodeNumber: number
    dubbed: boolean
    refresh?: boolean
}

type UseOnlinestreamAutoProviderCyclerProps = {
    mediaId: number
    provider: string | null
    server: string | undefined
    url: string | null
    /** Names the chosen source: provider, server, audio, episode, address (onlineSourceKey) */
    sourceKey: string
    providerExtensions: ExtensionRepo_OnlinestreamProviderExtensionItem[]
    dubbed: boolean
    sourceDubbed: boolean
    currentEpisodeNumber: number | null
    episodeListResponse?: Onlinestream_EpisodeListResponse
    episodeListLoading: boolean
    isEpisodeListFetched: boolean
    isEpisodeListError: boolean
    episodeSource?: Onlinestream_EpisodeSource
    episodeSourceLoading: boolean
    isEpisodeSourceError: boolean
    /** The core's text of the source error (a stream addon's reason), null when there is none */
    episodeSourceErrorText?: string | null
    playbackError: string | null
    setProvider: (provider: string | null) => void
    setServer: (server: string | undefined) => void
    setSelectedEpisodeNumber: (episodeNumber: number) => void
    setUrl: (url: string | null) => void
    /** Builds the stream URL again from the current source, also when a refresh returned the same source. */
    reloadStream: () => void
    setPlaybackError: (error: string | null) => void
    refreshEpisodeSource: (variables: RefreshEpisodeSourceVariables) => Promise<Onlinestream_EpisodeSource | undefined>
    /** a source that did not start; true = the page went back to the one before, nothing to recover */
    onSourceFailed?: () => boolean
}

const log = logger("ONLINESTREAM")

function getServers(episodeSource: Onlinestream_EpisodeSource | undefined) {
    return Array.from(new Set(
        (episodeSource?.videoSources ?? [])
            .map(source => source.server)
            .filter((server): server is string => !!server),
    ))
}

export function useOnlinestreamAutoProviderCycler(props: UseOnlinestreamAutoProviderCyclerProps) {
    const {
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
        isEpisodeListFetched,
        isEpisodeListError,
        episodeSource,
        episodeSourceLoading,
        isEpisodeSourceError,
        episodeSourceErrorText,
        playbackError,
        setProvider,
        setServer,
        setSelectedEpisodeNumber,
        setUrl,
        reloadStream,
        setPlaybackError,
        refreshEpisodeSource,
        onSourceFailed,
    } = props

    const [trial, setTrial] = React.useState<TrialState | null>(null)
    const [detectedFailure, setDetectedFailure] = React.useState<string | null>(null)
    const [refreshing, setRefreshing] = React.useState(false)
    const trialRef = React.useRef<TrialState | null>(null)
    const playbackTimeRef = React.useRef(0)
    /** The current stream answered (metadata/canplay). Reset for every new URL. */
    const streamReadyRef = React.useRef(false)
    const refreshingRef = React.useRef(false)
    const refreshedSourcesRef = React.useRef(new Set<string>())
    const activeCandidateRef = React.useRef("")
    activeCandidateRef.current = getRefreshKey(provider, server, currentEpisodeNumber)

    const availableProviders = React.useMemo(() => {
        return providerExtensions
            .filter(provider => !dubbed || provider.supportsDub)
            .sort((a, b) => a.name.localeCompare(b.name))
    }, [providerExtensions, dubbed])

    const setTrialState = React.useCallback((nextTrial: TrialState | null) => {
        trialRef.current = nextTrial
        setTrial(nextTrial)
    }, [])

    const stopWithFailure = useLatestFunction((reason: string) => {
        log.warning("No working provider found", reason)
        setTrialState(null)
        setUrl(null)
        setPlaybackError(noWorkingProviderText(tr))
        toast.error(noWorkingProviderText(tr))
    })

    const goToNextProvider = useLatestFunction((reason: string) => {
        const currentTrial = trialRef.current
        if (!currentTrial) return

        const nextProviderIndex = currentTrial.providerIndex + 1
        if (nextProviderIndex >= currentTrial.providers.length) {
            stopWithFailure(reason)
            return
        }

        log.warning("Trying next provider", reason)
        setUrl(null)
        setPlaybackError(null)
        setTrialState({
            ...currentTrial,
            providerIndex: nextProviderIndex,
            serverIndex: 0,
        })
    })

    const goToNextCandidate = useLatestFunction((reason: string) => {
        const currentTrial = trialRef.current
        if (!currentTrial) {
            // the reason stays internal (it decides the next try); the page and the player show it in plain words
            setDetectedFailure(reason)
            setPlaybackError(cyclerFailureText(reason, tr))
            return
        }

        const servers = getServers(episodeSource)
        const nextServerIndex = currentTrial.serverIndex + 1
        if (nextServerIndex < servers.length) {
            log.warning("Trying next server", { reason, server: servers[nextServerIndex] })
            setUrl(null)
            setPlaybackError(null)
            setTrialState({ ...currentTrial, serverIndex: nextServerIndex })
            return
        }

        goToNextProvider(reason)
    })

    const tryAllProviders = useLatestFunction(() => {
        if (!mediaId) return
        if (!availableProviders.length) {
            toast.warning(noProvidersText(dubbed, tr))
            return
        }

        const providers = orderProviders(availableProviders, provider)
        const currentServerIndex = getServers(episodeSource).findIndex(candidate => candidate === server)
        let providerIndex = 0
        let serverIndex = currentServerIndex >= 0 ? currentServerIndex : 0
        if (detectedFailure && provider && providers[0] === provider) {
            const servers = getServers(episodeSource)
            if (currentServerIndex >= 0 && currentServerIndex + 1 < servers.length) {
                serverIndex = currentServerIndex + 1
            } else if (providers.length > 1) {
                providerIndex = 1
                serverIndex = 0
            }
        }
        const nextTrial = {
            providers,
            providerIndex,
            serverIndex,
        }

        log.info("Trying providers", { providers, dubbed })
        playbackTimeRef.current = 0
        setDetectedFailure(null)
        setTrialState(nextTrial)
        setUrl(null)
        setPlaybackError(null)
        setProvider(providers[providerIndex])
        // the stream key does not change when the trial starts on the candidate already chosen: build it again
        if (providers[providerIndex] === provider && getServers(episodeSource)[serverIndex] === server) reloadStream()
    })

    const onPlaybackError = useLatestFunction((reason: string) => {
        if (!shouldRecoverStartup(playbackTimeRef.current) || refreshingRef.current) return
        if (!trialRef.current && onSourceFailed?.()) return
        if (!provider || currentEpisodeNumber === null) {
            goToNextCandidate(reason)
            return
        }
        // an addon that timed out, found nothing or does not know the anime says the same again after a reload
        if (sourceReloadSkipped(provider, reason, episodeSourceErrorText)) {
            goToNextCandidate(reason)
            return
        }

        const refreshKey = getRefreshKey(provider, server, currentEpisodeNumber)
        if (!markSourceRefreshed(refreshedSourcesRef.current, refreshKey)) {
            goToNextCandidate(reason)
            return
        }

        log.warning("Refreshing episode source", { reason, provider, server })
        refreshingRef.current = true
        setRefreshing(true)
        setUrl(null)
        setPlaybackError(null)

        // A refresh is a provider request like the others: it gets the provider limit, or a provider that never answers
        // would keep "refreshing" set and every timer below waiting.
        withProviderTimeout(refreshEpisodeSource({
            mediaId,
            provider,
            episodeNumber: currentEpisodeNumber,
            dubbed: sourceDubbed,
            refresh: true,
        }), providerTimeoutMs(provider)).then(source => {
            if (activeCandidateRef.current !== refreshKey) return
            if (!source?.videoSources?.length) {
                goToNextCandidate(reason)
                return
            }
            // The refreshed source is often identical (same object after the cache update), which would not rebuild
            // the URL and left the player on "Loading stream" for good.
            setPlaybackError(null)
            reloadStream()
        }).catch(() => {
            if (activeCandidateRef.current === refreshKey) {
                goToNextCandidate(reason)
            }
        }).finally(() => {
            refreshingRef.current = false
            setRefreshing(false)
        })
    })

    const onPlaybackStalled = useLatestFunction((reason: string) => {
        onPlaybackError(reason)
    })

    const onLoadedMetadata = useLatestFunction(() => {
        streamReadyRef.current = true
        setPlaybackError(null)
    })

    /** currentTime: the player's position in seconds (mpv onProgress; the web read it from the video element) */
    const onTimeUpdate = useLatestFunction((currentTime: number) => {
        playbackTimeRef.current = Math.max(playbackTimeRef.current, currentTime)
        if (shouldRecoverStartup(playbackTimeRef.current)) return

        if (detectedFailure) {
            setDetectedFailure(null)
        }

        if (!trialRef.current) return

        log.success("Found working provider", { provider, server })
        setTrialState(null)
        setPlaybackError(null)
    })

    /** The chosen source (sourceKey) showed a picture already: its errors are no failed start */
    const hasPlayed = useLatestFunction(() => !shouldRecoverStartup(playbackTimeRef.current))

    /** "Retry source": the failure seen is forgotten, so the retried stream gets the watchdog and the source checks again. */
    const clearFailure = useLatestFunction(() => {
        playbackTimeRef.current = 0
        setDetectedFailure(null)
    })

    const cancel = useLatestFunction(() => {
        if (!trialRef.current) return
        setTrialState(null)
        setDetectedFailure(null)
        toast.info(tr("Stopped trying sources", "Suche nach Quellen beendet"))
    })

    // Every new source starts anew, also another audio or quality of the same server: with the time or the failure of the
    // one before, the watchdog did not count and a dead stream stayed on "Loading stream"
    React.useEffect(() => {
        playbackTimeRef.current = 0
        setDetectedFailure(null)
    }, [sourceKey])

    React.useEffect(() => {
        refreshedSourcesRef.current.clear()
    }, [mediaId, dubbed])

    React.useEffect(() => {
        if (!trial) return

        const targetProvider = trial.providers[trial.providerIndex]
        if (!targetProvider) return

        if (provider !== targetProvider) {
            setUrl(null)
            setPlaybackError(null)
            setServer(undefined)
            setProvider(targetProvider)
        }
    }, [trial, provider, setProvider, setServer, setUrl, setPlaybackError])

    React.useEffect(() => {
        if (!trial) return
        if (provider !== trial.providers[trial.providerIndex]) return
        if (episodeListLoading) return

        if (isEpisodeListError) {
            goToNextProvider("episode list error")
            return
        }

        const episodes = episodeListResponse?.episodes ?? []
        if (isEpisodeListFetched && !episodes.length) {
            goToNextProvider("no episodes")
            return
        }

        if (isEpisodeListFetched && episodes.length && currentEpisodeNumber === null) {
            setSelectedEpisodeNumber(episodes[0].number)
            return
        }

        if (isEpisodeListFetched && currentEpisodeNumber !== null && !episodes.some(episode => episode.number === currentEpisodeNumber)) {
            goToNextProvider("episode not found")
        }
    }, [
        trial,
        provider,
        episodeListResponse,
        episodeListLoading,
        isEpisodeListFetched,
        isEpisodeListError,
        currentEpisodeNumber,
        setSelectedEpisodeNumber,
        goToNextProvider,
    ])

    React.useEffect(() => {
        if (trial || detectedFailure || !episodeListLoading) return

        const timeout = setTimeout(() => {
            setDetectedFailure("episode list timeout")
        }, providerTimeoutMs(provider))

        return () => clearTimeout(timeout)
    }, [trial, detectedFailure, provider, dubbed, episodeListLoading])

    React.useEffect(() => {
        if (!trial) return
        if (provider !== trial.providers[trial.providerIndex]) return
        if (!episodeListLoading) return

        const timeout = setTimeout(() => {
            goToNextProvider("episode list timeout")
        }, providerTimeoutMs(provider))

        return () => clearTimeout(timeout)
    }, [trial, provider, episodeListLoading, goToNextProvider])

    React.useEffect(() => {
        if (!trial || refreshing) return
        if (provider !== trial.providers[trial.providerIndex]) return
        if (!isEpisodeListFetched || episodeListLoading || currentEpisodeNumber === null) return
        if (episodeSourceLoading) return

        if (isEpisodeSourceError) {
            onPlaybackError("episode source error")
            return
        }

        if (!episodeSource) return

        const servers = getServers(episodeSource)
        if (!servers.length) {
            onPlaybackError("no video sources")
            return
        }

        const step = trialServerStep(servers, trial.serverIndex, server)
        if (step.kind === "exhausted") {
            goToNextProvider("servers exhausted")
            return
        }
        // the server already chosen keeps its stream: the page builds a URL only when the stream's key changes, so
        // clearing it here (this runs in the same commit as the build) left the trial without a stream until the limit
        if (step.kind === "keep") return

        setUrl(null)
        setPlaybackError(null)
        setServer(step.server)
    }, [
        trial,
        refreshing,
        provider,
        server,
        episodeSource,
        episodeSourceLoading,
        isEpisodeSourceError,
        isEpisodeListFetched,
        episodeListLoading,
        currentEpisodeNumber,
        setServer,
        setUrl,
        setPlaybackError,
        onPlaybackError,
        goToNextProvider,
    ])

    React.useEffect(() => {
        if (trial || detectedFailure || refreshing) return
        if (!isEpisodeListFetched || episodeListLoading || currentEpisodeNumber === null) return
        if (episodeSourceLoading) return

        if (isEpisodeSourceError) {
            onPlaybackError("episode source error")
            return
        }

        if (episodeSource && !(episodeSource.videoSources ?? []).length) {
            onPlaybackError("no video sources")
        }
    }, [
        trial,
        detectedFailure,
        refreshing,
        isEpisodeListFetched,
        episodeListLoading,
        currentEpisodeNumber,
        episodeSource,
        episodeSourceLoading,
        isEpisodeSourceError,
        onPlaybackError,
    ])

    React.useEffect(() => {
        if (refreshing || detectedFailure) return
        if (!isEpisodeListFetched || episodeListLoading || currentEpisodeNumber === null) return
        if (!episodeSourceLoading) return

        const timeout = setTimeout(() => {
            onPlaybackError("episode source timeout")
        }, providerTimeoutMs(provider))

        return () => clearTimeout(timeout)
    }, [
        refreshing,
        detectedFailure,
        provider,
        isEpisodeListFetched,
        episodeListLoading,
        currentEpisodeNumber,
        episodeSourceLoading,
        onPlaybackError,
    ])

    // "Try all providers": a chosen server whose stream URL never reaches the player (listed as not directly playable,
    // the URL could not be built) moves on after the playback limit. Once the URL is there, the watchdog below takes
    // over. Before, this timer ran on until the stream played and ignored whether it had loaded, so a working provider
    // whose stream loaded but had not started 20 s after choosing the server was dropped (Aufgabenliste: "eigenes
    // 20-s-Limit").
    React.useEffect(() => {
        if (!trial || refreshing || url) return
        if (provider !== trial.providers[trial.providerIndex]) return
        if (!episodeSource || episodeSourceLoading || isEpisodeSourceError) return

        const targetServer = getServers(episodeSource)[trial.serverIndex]
        if (!targetServer || server !== targetServer) return

        const timeout = setTimeout(() => {
            onPlaybackError("playback timeout")
        }, PLAYBACK_TIMEOUT_MS)

        return () => clearTimeout(timeout)
    }, [
        trial,
        refreshing,
        url,
        provider,
        server,
        episodeSource,
        episodeSourceLoading,
        isEpisodeSourceError,
        onPlaybackError,
    ])

    React.useEffect(() => {
        streamReadyRef.current = false
    }, [url])

    // One watchdog for every stream the player got, with and without "Try all providers"
    React.useEffect(() => {
        if (detectedFailure || refreshing || !url) return
        if (episodeSourceLoading || isEpisodeSourceError) return

        const startedAt = playbackTimeRef.current
        const timeout = setTimeout(() => {
            // Only a stream that never answered has timed out. One that loaded and waits paused (the page just opened
            // with autoplay held back, or the viewer paused it) is fine: reloading it threw the player back to
            // "Loading stream" 20 s after opening, whatever the viewer was doing (e.g. going fullscreen). Stalls and
            // errors of a loaded stream still reach onPlaybackError through onStalled/onError.
            if (playbackTimedOut({ startedAt, playbackTime: playbackTimeRef.current, streamReady: streamReadyRef.current })) {
                onPlaybackError("playback timeout")
            }
        }, PLAYBACK_TIMEOUT_MS)

        return () => clearTimeout(timeout)
    }, [detectedFailure, refreshing, url, episodeSourceLoading, isEpisodeSourceError, onPlaybackError])

    const hasEpisodeListFailure = isEpisodeListError || (isEpisodeListFetched && !episodeListLoading && !(episodeListResponse?.episodes ?? []).length)
    const hasEpisodeSourceFailure = isEpisodeSourceError || (!!episodeSource && !episodeSourceLoading && !(episodeSource.videoSources ?? []).length)
    const hasFailure = hasEpisodeListFailure || hasEpisodeSourceFailure || !!playbackError || !!detectedFailure
    const canTry = !!mediaId && !!availableProviders.length

    return {
        isTrying: !!trial,
        showButton: canTry && (!!trial || (!refreshing && hasFailure)),
        tryAllProviders,
        cancel,
        clearFailure,
        hasPlayed,
        onPlaybackError,
        onPlaybackStalled,
        onLoadedMetadata,
        onTimeUpdate,
    }
}

import type { StreamSourceInfo, OnlineEpisodeList, OnlineEpisodeSource } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"
import { useLatestFunction } from "@/lib/helpers/debug"
import React from "react"
import {
    cyclerFailureText,
    getRefreshKey,
    markSourceRefreshed,
    noProvidersText,
    noWorkingProviderText,
    orderProviders,
    PLAYBACK_TIMEOUT_MS,
    playbackTimedOut,
    providerTimeoutMs,
    shouldRecoverStartup,
    sourceReloadSkipped,
    trialServerStep,
    withProviderTimeout,
} from "./onlinestream-provider-trial"

type ProviderExtension = StreamSourceInfo

type CyclerProps = {
    mediaId: number
    provider: string | null
    server: string | undefined
    url: string | null
    /** Names the chosen source: provider, server, audio, episode, address, attempt */
    sourceKey: string
    providerExtensions: ProviderExtension[]
    dubbed: boolean
    sourceDubbed: boolean
    currentEpisodeNumber: number | null
    episodeListResponse?: OnlineEpisodeList
    episodeListLoading: boolean
    isEpisodeListFetched: boolean
    isEpisodeListError: boolean
    episodeSource?: OnlineEpisodeSource
    episodeSourceLoading: boolean
    isEpisodeSourceError: boolean
    /** The core's words for the failed source (a stream addon's reason) */
    episodeSourceErrorText?: string | null
    playbackError: string | null
    setProvider: (provider: string | null) => void
    setServer: (server: string | undefined) => void
    setSelectedEpisodeNumber: (episodeNumber: number) => void
    setUrl: (url: string | null) => void
    /** Builds the stream address anew, even when the source is still the same */
    reloadStream: () => void
    setPlaybackError: (error: string | null) => void
    refreshEpisodeSource: (request: {
        mediaId: number
        provider: string
        episodeNumber: number
        dubbed: boolean
        refresh?: boolean
    }) => Promise<OnlineEpisodeSource | undefined>
    /** true: the page went back to the source that played before, nothing is left to rescue */
    onSourceFailed?: () => boolean
}

// ---------------------------------------------------------------------------------------------------------------------
// The course of "Try all available sources", without React
// ---------------------------------------------------------------------------------------------------------------------

/** One run through the sources: which provider of the list is tried, and which of its servers */
type ProviderRun = { providers: string[], provider: number, server: number }

/** The servers a source names, each once, in its order */
export function serversOf(source: OnlineEpisodeSource | undefined): string[] {
    return [...new Set((source?.videoSources ?? []).map(video => video.server).filter(Boolean))]
}

/** What a run may try: every source by name, for the dub only those that have one */
export function providersToTry(extensions: ProviderExtension[], dubbed: boolean): ProviderExtension[] {
    return extensions.filter(extension => !dubbed || extension.supportsDub).sort((a, b) => a.name.localeCompare(b.name))
}

/** A run starts at what is chosen now, or right after it when that has just failed */
export function firstRun({ available, provider, servers, server, failed, more = false }: {
    available: { id: string }[]
    provider: string | null
    servers: string[]
    server: string | undefined
    failed: boolean
    /** other servers of this source are still being asked */
    more?: boolean
}): ProviderRun {
    const providers = orderProviders(available, provider)
    const at = server === undefined ? -1 : servers.indexOf(server)
    const run = { providers, provider: 0, server: Math.max(at, 0) }
    if (!failed || providers[0] !== provider) return run
    if (at >= 0 && (more || at + 1 < servers.length)) return { ...run, server: at + 1 }
    return nextProviderOf(run) ?? run
}

function nextProviderOf(run: ProviderRun): ProviderRun | null {
    return run.provider + 1 < run.providers.length ? { ...run, provider: run.provider + 1, server: 0 } : null
}

/** The next server of this source, else the next source; null when all were tried. With `more` to come it is waited for */
export function nextCandidateOf(run: ProviderRun, servers: string[], more = false): ProviderRun | null {
    return more || run.server + 1 < servers.length ? { ...run, server: run.server + 1 } : nextProviderOf(run)
}

type SourceView = Pick<CyclerProps, "provider" | "server" | "currentEpisodeNumber" | "episodeListResponse" | "episodeListLoading"
    | "isEpisodeListFetched" | "isEpisodeListError" | "episodeSource" | "episodeSourceLoading" | "isEpisodeSourceError">

type Course = {
    run: ProviderRun | null
    /** What went wrong outside of a run */
    fault: string | null
    /** The source is being asked anew: everything else waits for its answer */
    reloading: boolean
}

type CyclerStep =
    | { kind: "wait" }
    | { kind: "provider", value: string }
    | { kind: "nextProvider" }
    | { kind: "episode", value: number }
    | { kind: "server", value: string }
    | { kind: "failed", value: string }

const WAIT: CyclerStep = { kind: "wait" }

const listIsIn = (view: SourceView) => view.isEpisodeListFetched && !view.episodeListLoading

/** What the answers of the source ask for now. Outside of a run only a failed source counts */
export function cyclerStep(view: SourceView, { run, fault, reloading }: Course): CyclerStep {
    const episodeNumber = view.currentEpisodeNumber
    if (run) {
        const target = run.providers[run.provider]
        if (view.provider !== target) return { kind: "provider", value: target }
        if (view.episodeListLoading) return WAIT
        if (view.isEpisodeListError) return { kind: "nextProvider" }
        if (!view.isEpisodeListFetched) return WAIT
        const episodes = view.episodeListResponse?.episodes ?? []
        if (!episodes.length) return { kind: "nextProvider" }
        if (episodeNumber === null) return { kind: "episode", value: episodes[0].number }
        if (!episodes.some(episode => episode.number === episodeNumber)) return { kind: "nextProvider" }
    }
    else if (fault || !listIsIn(view) || episodeNumber === null) return WAIT

    if (view.episodeSourceLoading || reloading) return WAIT
    if (view.isEpisodeSourceError) return { kind: "failed", value: "episode source error" }
    if (!view.episodeSource) return WAIT
    if (!run) return view.episodeSource.videoSources?.length ? WAIT : { kind: "failed", value: "no video sources" }

    const servers = serversOf(view.episodeSource)
    if (!servers.length) return { kind: "failed", value: "no video sources" }
    const step = trialServerStep(servers, run.server, view.server)
    if (step.kind === "exhausted") return view.episodeSource.partial ? WAIT : { kind: "nextProvider" }
    return step.kind === "select" ? { kind: "server", value: step.server } : WAIT
}

/** Whether the page has a failure that trying other sources may solve */
export function hasSourceTrouble(view: SourceView, playbackError: string | null, fault: string | null): boolean {
    return !!playbackError || !!fault || view.isEpisodeListError || view.isEpisodeSourceError
        || (listIsIn(view) && !view.episodeListResponse?.episodes?.length)
        || (!!view.episodeSource && !view.episodeSourceLoading && !view.episodeSource.videoSources?.length)
}

// ---------------------------------------------------------------------------------------------------------------------
// React
// ---------------------------------------------------------------------------------------------------------------------

/** Calls `onEnd` when `key` has stood for `ms`. Another key starts over, null stops the clock */
function useTimeLimit(key: string | null, ms: number, onEnd: () => void) {
    const end = useLatestFunction(onEnd)
    React.useEffect(() => {
        if (key === null) return
        const timer = setTimeout(end, ms)
        return () => clearTimeout(timer)
    }, [key, ms, end])
}

/** The course as state for the page and, for handlers that cannot wait for a render, as it stands this moment */
function useCourse() {
    const [course, setCourse] = React.useState<Course>({ run: null, fault: null, reloading: false })
    const live = React.useRef(course)
    const change = React.useCallback((next: Partial<Course>) => {
        const before = live.current
        const after = { ...before, ...next }
        if (after.run === before.run && after.fault === before.fault && after.reloading === before.reloading) return
        live.current = after
        setCourse(after)
    }, [])
    return { course, live, change }
}

/**
 * Watches over the online stream: a source or a stream that does not answer in time counts as failed, a failed source is
 * asked once more. "Try all available sources" goes on from there, server by server and source by source, until one plays.
 */
export function useOnlinestreamAutoProviderCycler(props: CyclerProps) {
    const {
        mediaId, provider, server, url, sourceKey, providerExtensions, dubbed, sourceDubbed, currentEpisodeNumber, episodeSource,
        playbackError, setProvider, setServer, setUrl, reloadStream, setPlaybackError,
    } = props
    const { course, live, change } = useCourse()
    const { run, fault, reloading } = course

    /** Furthest position seen of this source, in seconds */
    const played = React.useRef(0)
    /** The same when the stream was handed to the player */
    const playedAtStart = React.useRef(0)
    const answered = React.useRef(false)
    const refreshed = React.useRef(new Set<string>())

    // These come before every clock below: a new source starts from zero, else the last one's progress hid a dead stream
    React.useLayoutEffect(() => {
        played.current = 0
        change({ fault: null })
    }, [sourceKey, change])
    React.useLayoutEffect(() => {
        answered.current = false
    }, [url])
    React.useLayoutEffect(() => {
        refreshed.current.clear()
    }, [mediaId, dubbed])

    const available = React.useMemo(() => providersToTry(providerExtensions, dubbed), [providerExtensions, dubbed])

    const clearStream = () => {
        setUrl(null)
        setPlaybackError(null)
    }

    const continueWith = (next: ProviderRun | null) => {
        if (next) {
            clearStream()
            change({ run: next })
            return
        }
        // kept as the fault, so that the last source's own failure does not replace this text
        change({ run: null, fault: "servers exhausted" })
        setUrl(null)
        setPlaybackError(noWorkingProviderText(tr))
        toast.error(noWorkingProviderText(tr))
    }

    const skipProvider = () => {
        if (live.current.run) continueWith(nextProviderOf(live.current.run))
    }

    const giveUpSource = (reason: string) => {
        if (live.current.run) {
            continueWith(nextCandidateOf(live.current.run, serversOf(episodeSource), !!episodeSource?.partial))
            return
        }
        change({ fault: reason })
        setPlaybackError(cyclerFailureText(reason, tr))
    }

    /** `asked` is what the reload was for: once the user has moved on, its answer no longer matters */
    const endReload = useLatestFunction((asked: string, reason: string, source?: OnlineEpisodeSource) => {
        if (asked === getRefreshKey(provider, server, currentEpisodeNumber)) {
            if (source?.videoSources?.length) {
                setPlaybackError(null)
                // the fresh source is often the same one, and the player would wait for a stream nobody builds
                reloadStream()
            }
            else giveUpSource(reason)
        }
        change({ reloading: false })
    })

    const onPlaybackError = useLatestFunction((reason: string) => {
        if (!shouldRecoverStartup(played.current) || live.current.reloading) return
        if (!live.current.run && props.onSourceFailed?.()) return

        const key = getRefreshKey(provider, server, currentEpisodeNumber)
        if (!provider || currentEpisodeNumber === null
            || sourceReloadSkipped(provider, reason, props.episodeSourceErrorText)
            || !markSourceRefreshed(refreshed.current, key)) {
            giveUpSource(reason)
            return
        }

        change({ reloading: true })
        clearStream()
        const request = props.refreshEpisodeSource({ mediaId, provider, episodeNumber: currentEpisodeNumber, dubbed: sourceDubbed, refresh: true })
        withProviderTimeout(request, providerTimeoutMs(provider))
            .then(source => endReload(key, reason, source), () => endReload(key, reason))
    })

    const onLoadedMetadata = useLatestFunction(() => {
        answered.current = true
        setPlaybackError(null)
    })

    const onTimeUpdate = useLatestFunction((currentTime: number) => {
        played.current = Math.max(played.current, currentTime)
        if (shouldRecoverStartup(played.current)) return
        const found = !!live.current.run
        change({ run: null, fault: null })
        if (found) setPlaybackError(null)
    })

    const hasPlayed = useLatestFunction(() => !shouldRecoverStartup(played.current))

    const clearFailure = useLatestFunction(() => {
        played.current = 0
        change({ fault: null })
    })

    const cancel = useLatestFunction(() => {
        if (!live.current.run) return
        change({ run: null, fault: null })
        toast.info(tr("Stopped trying sources", "Suche nach Quellen beendet"))
    })

    const tryAllProviders = useLatestFunction(() => {
        if (!mediaId) return
        if (!available.length) {
            toast.warning(noProvidersText(dubbed, tr))
            return
        }
        const servers = serversOf(episodeSource)
        const start = firstRun({ available, provider, servers, server, failed: !!live.current.fault, more: !!episodeSource?.partial })
        const target = start.providers[start.provider]
        played.current = 0
        change({ run: start, fault: null })
        clearStream()
        setProvider(target)
        // nothing the stream's key is made of changes here, so the page would not build the cleared address again
        if (target === provider && servers[start.server] === server) reloadStream()
    })

    const step = cyclerStep(props, course)
    const stepValue = "value" in step ? step.value : undefined
    const takeStep = useLatestFunction(() => {
        // a handler was faster than this effect: the render it caused brings the step that fits
        if (live.current !== course) return
        switch (step.kind) {
            case "provider":
                clearStream()
                setServer(undefined)
                return setProvider(step.value)
            case "nextProvider":
                return skipProvider()
            case "episode":
                return props.setSelectedEpisodeNumber(step.value)
            case "server":
                clearStream()
                return setServer(step.value)
            case "failed":
                return onPlaybackError(step.value)
        }
    })
    // by value: a render with the same answers must not take the step twice, another source or course may need it again
    React.useEffect(() => {
        takeStep()
    }, [step.kind, stepValue, course, sourceKey, takeStep])

    const providerLimit = providerTimeoutMs(provider)
    const onTurn = !!run && provider === run.providers[run.provider]
    const quiet = !fault && !reloading
    const sourceIsIn = !props.episodeSourceLoading && !props.isEpisodeSourceError

    const listKey = props.episodeListLoading && (run ? onTurn : !fault) ? JSON.stringify([provider, dubbed, run?.provider]) : null
    useTimeLimit(listKey, providerLimit, () => {
        if (live.current.run) skipProvider()
        else change({ fault: "episode list timeout" })
    })

    const sourceKeyLoading = quiet && listIsIn(props) && currentEpisodeNumber !== null && props.episodeSourceLoading
        ? JSON.stringify([provider, currentEpisodeNumber])
        : null
    useTimeLimit(sourceKeyLoading, providerLimit, () => onPlaybackError("episode source timeout"))

    // The run chose a server, but its address never reaches the player. From then on the clock below counts
    const addressKey = run && onTurn && !url && !reloading && !!episodeSource && sourceIsIn && !!server && serversOf(episodeSource)[run.server] === server
        ? JSON.stringify([run.provider, run.server])
        : null
    useTimeLimit(addressKey, PLAYBACK_TIMEOUT_MS, () => onPlaybackError("playback timeout"))

    const streamKey = quiet && sourceIsIn ? url : null
    React.useEffect(() => {
        playedAtStart.current = played.current
    }, [streamKey])
    useTimeLimit(streamKey, PLAYBACK_TIMEOUT_MS, () => {
        if (playbackTimedOut({ startedAt: playedAtStart.current, playbackTime: played.current, streamReady: answered.current })) {
            onPlaybackError("playback timeout")
        }
    })

    return {
        isTrying: !!run,
        showButton: !!mediaId && available.length > 0 && (!!run || (!reloading && hasSourceTrouble(props, playbackError, fault))),
        tryAllProviders,
        cancel,
        clearFailure,
        hasPlayed,
        onPlaybackError,
        onLoadedMetadata,
        onTimeUpdate,
    }
}

import type { OnlineEpisodeSource, StreamVideo } from "@/api/types"
import { useTr } from "@/lib/language/app-language"
import { logger } from "@/lib/helpers/debug"
import { buildOnlineStream, errorOfSource, onlineSourceKey, onlineStreamKey, rebuiltStream, type OnlineStream } from "@/features/onlinestream/logic/onlinestream-source"
import React from "react"

/** The stream built from the chosen source while the page plays, and the playback error of that source */
export function useOnlineStream({ active, provider, server, sourceDubbed, episodeNumber, sourceRequest, videoSource, height, serverStatus }: {
    active: boolean
    provider: string | null
    server: string | undefined
    sourceDubbed: boolean
    episodeNumber: number | null
    sourceRequest: string
    videoSource: StreamVideo | undefined
    /** the one to play of the source's stream */
    height: number
    serverStatus: NonNullable<OnlineEpisodeSource["servers"]>[number] | undefined
}) {
    const t = useTr()
    // bumped to build the stream URL again from an unchanged source (after a source refresh)
    const [streamReload, setStreamReload] = React.useState(0)
    // The stream for the source only while playing. Each playable source has a key; the
    // URL built for an older key is not used, so a new source starts at "Loading stream".
    const unavailable = active && serverStatus?.status === "unavailable"
    // "Retry source" holds the stream back until the source has answered again, else the old address starts first
    const [retrying, setRetrying] = React.useState<string | null>(null)
    const streamKey = onlineStreamKey({ wanted: active && !unavailable, held: retrying === sourceRequest, provider, dubbed: sourceDubbed, source: videoSource, attempt: streamReload })
    const [built, setBuilt] = React.useState<{ key: string, stream: OnlineStream, height: number } | null>(null)
    const stream = built && built.key === streamKey ? built.stream : null
    const url = stream?.url ?? null
    const subtitleTracks = stream?.subtitles
    const streamHeaders = stream?.headers
    const streamHeight = stream ? built?.height : undefined
    const audioTracks = stream?.audioTracks
    const mpvOptions = stream?.mpvOptions
    // the cycler clears the URL to show "Loading stream" until the next candidate is built
    const clearStream = React.useCallback(() => setBuilt(null), [])

    // A playback error belongs to the source it happened with
    const sourceKey = onlineSourceKey({ provider, server, dubbed: sourceDubbed, episode: episodeNumber, url: videoSource?.url, attempt: streamReload })
    const sourceKeyRef = React.useRef(sourceKey)
    React.useLayoutEffect(() => {
        sourceKeyRef.current = sourceKey
    })
    const [errorState, setErrorState] = React.useState<{ key: string, message: string } | null>(null)
    const setPlaybackError = React.useCallback((message: string | null) => {
        setErrorState(message ? { key: sourceKeyRef.current, message } : null)
    }, [])
    const playbackError = unavailable
        ? serverStatus?.error || t(`${serverStatus?.server} is listed for this episode, but Seanime cannot play it directly.`,
            `${serverStatus?.server} ist für diese Folge gelistet, lässt sich in Seanime aber nicht direkt abspielen.`)
        : errorOfSource(errorState, sourceKey)
    const clearError = () => setErrorState(null)

    React.useEffect(() => {
        if (!streamKey || !videoSource) return
        let cancelled = false
        const source = videoSource
        void (async () => {
            // the headers go to mpv itself; names and counts only in the log, never addresses or values
            logger("Onlinestream").info(`playing directly, no proxy: ${source.type ?? "-"}, header fields ${Object.keys(source.headers ?? {}).join("/") || "none"}, subtitles ${source.subtitles?.length ?? 0}`)
            if (!cancelled) {
                const next = buildOnlineStream(source, "", "", true)
                // the running stream keeps its height when the list of its real ones comes later
                setBuilt(last => last?.key === streamKey ? { ...last, stream: rebuiltStream(last.stream, next) } : { key: streamKey, stream: rebuiltStream(null, next), height })
            }
        })()
        return () => {
            cancelled = true
        }
    }, [streamKey, videoSource, height])

    return { url, subtitleTracks, streamHeaders, streamHeight, audioTracks, mpvOptions, clearStream, streamReload, setStreamReload, setRetrying,
        sourceKey, playbackError, setPlaybackError, clearError }
}

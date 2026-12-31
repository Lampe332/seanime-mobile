import type { WatchPosition, SavedMediaItem } from "@/api/types"
import { API_ENDPOINTS } from "@/api/endpoints"
import { useSaveWatchPosition } from "@/api/hooks/continuity.hooks"
import { useOfflineSnapshot, useSaveOfflinePosition } from "@/api/hooks/mobile-offline.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { logger, useLatestFunction } from "@/lib/helpers/debug"
import { playbackInfoSummary, withoutTokens } from "@/lib/helpers/log-safe"
import { emptyPlayerSession, playerSessionAtom } from "@/features/player/logic/native-player.atoms"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { useServerStatus } from "@/state/use-server-status"
import { followingEpisode } from "@/features/android-downloads/logic/offline-library"
import {
    newerStartSeconds,
    offlinePlayback,
    offlinePlaybackInfo,
    offlinePositionToSave,
    watchPositionToSave,
} from "@/features/android-downloads/logic/offline-playback"
import { playerOnlineAtom } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { usePlayedStream } from "@/features/onlinestream/logic/use-pageless-stream"
import { useQueryClient } from "@tanstack/react-query"
import { useAtom, useAtomValue, useSetAtom, useStore } from "jotai"
import React from "react"
import { type CoreStreamEvent, errorReason, startsFresh, stateAfter } from "./logic/native-player-events"
import { dropPlayOnLoad } from "./logic/player-chrome"
import { playerErrorText } from "./logic/player-error"
import { anime4kModeOf } from "./logic/player-anime4k"
import { anime4kOpenOptions } from "./logic/player-anime4k-files"
import { subtitleFontOpenOptions } from "./logic/player-subtitle-font-files"
import { acceptWatch, createPlayerOpenGate, openRequested, playerClosed, requestEnded } from "./logic/player-open-gate"
import { latestStreamStart, type StreamStart } from "./logic/player-restart"
import type { OfflinePosition } from "./logic/player-offline"
import { PlayerScreen } from "./player-screen"
import { playerAnime4kAtom, playerMiniAtom, playerOfflineItemAtom, playerTorrentStateAtom } from "./logic/player.atoms"
import { heardStreamState } from "./logic/torrent-stream-state"

const log = logger("NATIVE PLAYER")

/** Copies the subtitle font and the shaders out of the app while it is idle, so the first episode does not wait for them */
function usePreparedFiles() {
    const anime4k = anime4kModeOf(useAtomValue(playerAnime4kAtom))
    React.useEffect(() => {
        const idle = requestIdleCallback(() => {
            void subtitleFontOpenOptions()
            void anime4kOpenOptions(anime4k)
        }, { timeout: 5000 })
        return () => cancelIdleCallback(idle)
    }, [anime4k])
}

/** Follows the core's streams. The atoms are read at the moment of an event: two can come before the next render. */
function useCoreStream() {
    const t = useTr()
    const store = useStore()
    const queryClient = useQueryClient()
    const [gate] = React.useState(createPlayerOpenGate)
    const [start, setStart] = React.useState<StreamStart | null>(null)
    const retrying = React.useRef(false)

    /** One player: what plays now takes the online stream's place, and its page must not write it back */
    const endOnline = React.useCallback(() => {
        const online = store.get(playerOnlineAtom)
        if (!online) return
        online.events.current?.closed()
        store.set(playerOnlineAtom, null)
    }, [store])

    const reset = () => {
        store.set(playerSessionAtom, () => emptyPlayerSession)
        store.set(playerMiniAtom, false)
        store.set(playerTorrentStateAtom, null)
        dropPlayOnLoad()
    }

    const takeOver = () => {
        store.set(playerOfflineItemAtom, null)
        endOnline()
    }

    const onStreamEvent = useLatestFunction((event: CoreStreamEvent) => {
        const state = store.get(playerSessionAtom)
        switch (event.type) {
            case "open-and-await":
                log.info("Open and await")
                openRequested(gate)
                setStart(latestStreamStart(queryClient.getMutationCache().getAll()))
                if (startsFresh(state)) {
                    // "Try again" goes on in the size the user had
                    if (!retrying.current) store.set(playerMiniAtom, false)
                    store.set(playerTorrentStateAtom, null)
                }
                retrying.current = false
                takeOver()
                break
            case "abort-open":
                log.info("Abort open", withoutTokens(event.payload ?? ""))
                requestEnded(gate)
                break
            case "watch":
                // never the address itself: it carries tokens
                log.info("Watch", playbackInfoSummary(event.payload))
                if (!acceptWatch(gate)) {
                    log.info("Watch dropped: closed while loading")
                    return
                }
                if (event.payload.streamUrl?.startsWith("file://")) log.info("Watch local file", event.payload.streamUrl)
                takeOver()
                if (event.payload.streamType !== "torrent") store.set(playerTorrentStateAtom, null)
                break
            case "error": {
                const reason = errorReason(event.payload)
                log.error("Error", withoutTokens(reason))
                if (!state.active) toast.error(playerErrorText(reason, "stream", t))
                break
            }
            default:
                // mpv reads the subtitles and tracks in the file itself
                return
        }
        const next = stateAfter(state, event)
        if (next) store.set(playerSessionAtom, () => next)
        else reset()
    })
    useWebsocketMessageListener<CoreStreamEvent>({ type: "native-player", onMessage: onStreamEvent })

    const onTorrentState = useLatestFunction((payload: unknown) => {
        const heard = heardStreamState(payload, Date.now())
        if (heard) store.set(playerTorrentStateAtom, heard)
    })
    useWebsocketMessageListener<unknown>({ type: "torrentstream-state", onMessage: onTorrentState })

    return {
        start,
        endOnline,
        close: () => {
            playerClosed(gate)
            reset()
        },
        markRetry: () => {
            retrying.current = true
        },
    }
}

/** The one player over all pages: a saved episode, an online stream or a stream of the core */
export function NativePlayer() {
    const t = useTr()
    const queryClient = useQueryClient()
    const [state, setState] = useAtom(playerSessionAtom)
    const [offlineItem, setOfflineItem] = useAtom(playerOfflineItemAtom)
    const [online, setOnline] = useAtom(playerOnlineAtom)
    const setMini = useSetAtom(playerMiniAtom)
    const playedStream = usePlayedStream(online)
    const { start, endOnline, close, markRetry } = useCoreStream()
    usePreparedFiles()

    React.useEffect(() => {
        void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistoryItem.key] })
    }, [state, queryClient])

    React.useEffect(() => {
        if (offlineItem) endOnline()
    }, [offlineItem, endOnline])

    if (offlineItem) {
        return (
            <SavedEpisodePlayer
                item={offlineItem}
                onClose={() => {
                    setOfflineItem(null)
                    setMini(false)
                }}
            />
        )
    }

    if (playedStream) {
        return (
            <PlayerScreen
                info={playedStream.info}
                loadingState={playedStream.loadingState}
                playbackError={playedStream.playbackError?.(t) ?? null}
                online={playedStream}
                onClose={() => {
                    endOnline()
                    setMini(false)
                }}
                onClearError={() => setOnline(current => current && { ...current, playbackError: null })}
            />
        )
    }

    if (!state.active) return null
    const { playbackInfo, loadingState, playbackError } = state
    return (
        <PlayerScreen
            info={playbackInfo}
            loadingState={loadingState}
            playbackError={playbackError}
            onClose={close}
            startingMediaId={start?.request.mediaId}
            failedStart={playbackError && !playbackInfo ? start : null}
            onRestart={markRetry}
            onClearError={() => setState(draft => {
                draft.playbackError = null
            })}
        />
    )
}

/** An episode saved on the device; its position goes into the download and, when wanted, into the watch history */
function SavedEpisodePlayer({ item, onClose }: { item: SavedMediaItem, onClose: () => void }) {
    const setOfflineItem = useSetAtom(playerOfflineItemAtom)
    const next = followingEpisode(useOfflineSnapshot().data?.items ?? [], item)
    const keepsHistory = !!useServerStatus()?.settings?.library?.enableWatchContinuity
    const { mutate: savePosition } = useSaveOfflinePosition()
    const { mutate: saveHistory } = useSaveWatchPosition()

    const info = React.useMemo(() => offlinePlaybackInfo(item), [item])
    const playback = React.useMemo(() => offlinePlayback(item), [item])
    // bound to the item: the last position of an episode can come in after the next one is set
    const offline = React.useMemo(() => ({
        playback,
        hasNext: !!next,
        playNext: () => {
            if (next) setOfflineItem(next)
        },
        startSeconds: (history: WatchPosition | undefined) => newerStartSeconds(item, history),
        savePosition: ({ seconds, duration, ended, watched, playing }: OfflinePosition) => {
            savePosition({
                id: item.id,
                positionMs: offlinePositionToSave(seconds, ended),
                ...(watched && { watched }),
                ...(playing && { playing }),
            })
            const options = keepsHistory && watchPositionToSave(item, seconds, ended, duration)
            if (options) saveHistory({ options })
        },
    }), [item, playback, next, keepsHistory, setOfflineItem, savePosition, saveHistory])

    return <PlayerScreen info={info} loadingState={null} playbackError={null} onClose={onClose} offline={offline} />
}

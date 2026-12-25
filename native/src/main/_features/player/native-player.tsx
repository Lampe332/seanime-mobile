import type { Continuity_WatchHistoryItem, MobileOffline_Item } from "@/api/types"
import { API_ENDPOINTS } from "@/api/endpoints"
import { useUpdateContinuityWatchHistoryItem } from "@/api/hooks/continuity.hooks"
import { useGetMobileOfflineSnapshot, useMobileOfflinePosition } from "@/api/hooks/mobile_offline.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { logger, useLatestFunction } from "@/lib/helpers/debug"
import { playbackInfoSummary, withoutTokens } from "@/lib/helpers/log-safe"
import { WSEvents } from "@/lib/server/ws-events"
import { nativePlayer_initialState, nativePlayer_stateAtom } from "@/main/_features/native-player/native-player.atoms"
import { useWebsocketMessageListener } from "@/main/_hooks/handle-websockets"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { followingEpisode } from "@/main/android-downloads/_lib/offline-library"
import {
    newerStartSeconds,
    offlinePlayback,
    offlinePlaybackInfo,
    offlinePositionToSave,
    watchPositionToSave,
} from "@/main/android-downloads/_lib/offline-playback"
import { player_onlineAtom } from "@/main/onlinestream/_lib/onlinestream-player.atoms"
import { usePlayedStream } from "@/main/onlinestream/_lib/use-pageless-stream"
import { useQueryClient } from "@tanstack/react-query"
import { useAtom, useSetAtom, useStore } from "jotai"
import React from "react"
import { type CoreStreamEvent, errorReason, startsFresh, stateAfter } from "./native-player-events"
import { dropPlayOnLoad } from "./player-chrome"
import { playerErrorText } from "./player-error"
import { acceptWatch, createPlayerOpenGate, openRequested, playerClosed, requestEnded } from "./player-open-gate"
import { latestStreamStart, type StreamStart } from "./player-restart"
import { type OfflinePosition, PlayerScreen } from "./player-screen"
import { player_miniAtom, player_offlineItemAtom, player_torrentStateAtom } from "./player.atoms"
import { heardStreamState } from "./torrent-stream-state"

const log = logger("NATIVE PLAYER")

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
        const online = store.get(player_onlineAtom)
        if (!online) return
        online.events.current?.closed()
        store.set(player_onlineAtom, null)
    }, [store])

    const reset = () => {
        store.set(nativePlayer_stateAtom, () => nativePlayer_initialState)
        store.set(player_miniAtom, false)
        store.set(player_torrentStateAtom, null)
        dropPlayOnLoad()
    }

    const takeOver = () => {
        store.set(player_offlineItemAtom, null)
        endOnline()
    }

    const onStreamEvent = useLatestFunction((event: CoreStreamEvent) => {
        const state = store.get(nativePlayer_stateAtom)
        switch (event.type) {
            case "open-and-await":
                log.info("Open and await")
                openRequested(gate)
                setStart(latestStreamStart(queryClient.getMutationCache().getAll()))
                if (startsFresh(state)) {
                    // "Try again" goes on in the size the user had
                    if (!retrying.current) store.set(player_miniAtom, false)
                    store.set(player_torrentStateAtom, null)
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
                if (event.payload.streamType !== "torrent") store.set(player_torrentStateAtom, null)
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
        if (next) store.set(nativePlayer_stateAtom, () => next)
        else reset()
    })
    useWebsocketMessageListener<CoreStreamEvent>({ type: WSEvents.NATIVE_PLAYER, onMessage: onStreamEvent })

    const onTorrentState = useLatestFunction((payload: unknown) => {
        const heard = heardStreamState(payload, Date.now())
        if (heard) store.set(player_torrentStateAtom, heard)
    })
    useWebsocketMessageListener<unknown>({ type: WSEvents.TORRENTSTREAM_STATE, onMessage: onTorrentState })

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
    const [state, setState] = useAtom(nativePlayer_stateAtom)
    const [offlineItem, setOfflineItem] = useAtom(player_offlineItemAtom)
    const [online, setOnline] = useAtom(player_onlineAtom)
    const setMini = useSetAtom(player_miniAtom)
    const playedStream = usePlayedStream(online)
    const { start, endOnline, close, markRetry } = useCoreStream()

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
function SavedEpisodePlayer({ item, onClose }: { item: MobileOffline_Item, onClose: () => void }) {
    const setOfflineItem = useSetAtom(player_offlineItemAtom)
    const next = followingEpisode(useGetMobileOfflineSnapshot().data?.items ?? [], item)
    const keepsHistory = !!useServerStatus()?.settings?.library?.enableWatchContinuity
    const { mutate: savePosition } = useMobileOfflinePosition()
    const { mutate: saveHistory } = useUpdateContinuityWatchHistoryItem()

    const info = React.useMemo(() => offlinePlaybackInfo(item), [item])
    const playback = React.useMemo(() => offlinePlayback(item), [item])
    // bound to the item: the last position of an episode can come in after the next one is set
    const offline = React.useMemo(() => ({
        playback,
        hasNext: !!next,
        playNext: () => {
            if (next) setOfflineItem(next)
        },
        startSeconds: (history: Continuity_WatchHistoryItem | undefined) => newerStartSeconds(item, history),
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

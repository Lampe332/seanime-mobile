import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Continuity_WatchHistoryItem, MobileOffline_Item, NativePlayer_PlaybackInfo, NativePlayer_ServerEvent } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { logger } from "@/lib/helpers/debug"
import { playbackInfoSummary, withoutTokens } from "@/lib/helpers/log-safe"
import { WSEvents } from "@/lib/server/ws-events"
import { useWebsocketMessageListener } from "@/main/_hooks/handle-websockets"
import { nativePlayer_initialState, nativePlayer_stateAtom } from "@/main/_features/native-player/native-player.atoms"
import { coreErrorText } from "@/api/client/core-error-text"
import { useQueryClient } from "@tanstack/react-query"
import { useAtom, useSetAtom } from "jotai"
import React from "react"
import { player_miniAtom, player_offlineItemAtom, player_torrentStateAtom } from "./player.atoms"
import { type OfflinePosition, PlayerScreen } from "./player-screen"
import { dropPlayOnLoad } from "./player-chrome"
import { playerErrorText } from "./player-error"
import { latestStreamStart, type StreamStart } from "./player-restart"
import { heardStreamState } from "./torrent-stream-state"
import { acceptWatch, createPlayerOpenGate, openRequested, playerClosed, requestEnded } from "./player-open-gate"
import { useGetMobileOfflineSnapshot, useMobileOfflinePosition } from "@/api/hooks/mobile_offline.hooks"
import { followingEpisode } from "@/main/android-downloads/_lib/offline-library"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { useUpdateContinuityWatchHistoryItem } from "@/api/hooks/continuity.hooks"
import { newerStartSeconds, offlinePlayback, offlinePlaybackInfo, offlinePositionToSave, watchPositionToSave } from "@/main/android-downloads/_lib/offline-playback"
import { player_onlineAtom } from "@/main/onlinestream/_lib/onlinestream-player.atoms"
import { usePlayedStream } from "@/main/onlinestream/_lib/use-pageless-stream"

const log = logger("NATIVE PLAYER")

/*
 * The server's native player channel (web native-player.tsx): "open-and-await" opens the player while the server
 * prepares the stream (library file via directstream, torrent, debrid, Nakama), "watch" brings the stream URL,
 * "abort-open"/"error" end it. mpv reads embedded subtitles itself, so the server's MKV subtitle events
 * ("subtitle-event") and "set-tracks" are not needed (they fed the browser's subtitle renderer).
 */
export function NativePlayer() {
    const t = useTr()
    const qc = useQueryClient()
    const [state, setState] = useAtom(nativePlayer_stateAtom)
    const setMini = useSetAtom(player_miniAtom)
    // r22: a new server stream (library file, torrent, debrid, Nakama) opens fullscreen; the next episode of one that is
    // already playing keeps its size (box, mini or full)
    const activeRef = React.useRef(state.active)
    const failedRef = React.useRef(false)
    React.useLayoutEffect(() => {
        activeRef.current = state.active
        failedRef.current = !!state.playbackError
    })
    const [offlineItem, setOfflineItem] = useAtom(player_offlineItemAtom)
    const [online, setOnline] = useAtom(player_onlineAtom)
    const playedStream = usePlayedStream(online)
    // the request of the torrent or debrid stream that starts, for "Try again"
    const [streamStart, setStreamStart] = React.useState<StreamStart | null>(null)
    const restarting = React.useRef(false)
    // a stream the user closed while it loaded stays closed when the core's "watch" comes in later
    const openGate = React.useRef(createPlayerOpenGate())

    // One player over all pages: a server stream or a saved episode takes the online stream's place; the online
    // stream page hears it (closed) so it does not write its stream back
    const onlineRef = React.useRef(online)
    React.useLayoutEffect(() => {
        onlineRef.current = online
    })
    const endOnline = React.useCallback(() => {
        const current = onlineRef.current
        if (!current) return
        onlineRef.current = null
        current.events.current?.closed()
        setOnline(null)
    }, [setOnline])
    React.useEffect(() => {
        if (offlineItem) endOnline()
    }, [offlineItem, endOnline])

    React.useEffect(() => {
        qc.invalidateQueries({ queryKey: [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistoryItem.key] })
    }, [state, qc])

    const setTorrentState = useSetAtom(player_torrentStateAtom)
    const reset = React.useCallback(() => {
        setState(nativePlayer_initialState)
        setMini(false)
        setTorrentState(null)
        // an aborted start plays nothing later on
        dropPlayOnLoad()
    }, [setState, setMini, setTorrentState])
    const closeByUser = React.useCallback(() => {
        playerClosed(openGate.current)
        reset()
    }, [reset])

    // the core's torrent state, once per second while a torrent stream starts and plays (the loading screen's numbers)
    useWebsocketMessageListener({
        type: WSEvents.TORRENTSTREAM_STATE,
        onMessage: (payload: unknown) => {
            const heard = heardStreamState(payload, Date.now())
            if (heard) setTorrentState(heard)
        },
    })

    useWebsocketMessageListener({
        type: WSEvents.NATIVE_PLAYER,
        onMessage: ({ type, payload }: { type: NativePlayer_ServerEvent, payload: unknown }) => {
            switch (type) {
                case "open-and-await":
                    log.info("Open and await", payload)
                    openRequested(openGate.current)
                    setStreamStart(latestStreamStart(qc.getMutationCache().getAll()))
                    if (!activeRef.current || failedRef.current) {
                        // "Try again" keeps the player's size, a new stream after a failed one opens as any other
                        if (!restarting.current) setMini(false)
                        // a new stream: nothing of an earlier torrent's numbers
                        setTorrentState(null)
                    }
                    restarting.current = false
                    // a server stream replaces an offline episode or an online stream
                    setOfflineItem(null)
                    endOnline()
                    setState(draft => {
                        draft.active = true
                        draft.loadingState = coreErrorText((payload as string | null) ?? "")
                        draft.playbackInfo = null
                        draft.playbackError = null
                    })
                    break
                case "abort-open":
                    log.info("Abort open", withoutTokens(String(payload ?? "")))
                    requestEnded(openGate.current)
                    if (!(payload as string)) {
                        reset()
                        break
                    }
                    // the error stays until the user tries again, picks something else or closes (player-screen.tsx)
                    setState(draft => {
                        // closed while it loaded: nothing to tell
                        if (!draft.active) return
                        draft.loadingState = null
                        draft.playbackError = payload as string
                        draft.playbackInfo = null
                    })
                    break
                case "watch": {
                    // never the stream link: it carries the server's token (library) or a debrid/provider address
                    log.info("Watch", playbackInfoSummary(payload))
                    if (!acceptWatch(openGate.current)) {
                        log.info("Watch dropped: closed while loading")
                        break
                    }
                    setOfflineItem(null)
                    endOnline()
                    const info = payload as NativePlayer_PlaybackInfo
                    // a file of the user's library opened by the core (§4p, 5b-1): the address is the device's own, no token in it
                    if (info.streamUrl?.startsWith("file://")) log.info("Watch local file", info.streamUrl)
                    if (info.streamType !== "torrent") setTorrentState(null)
                    setState(draft => {
                        draft.active = true
                        draft.playbackInfo = info
                        draft.loadingState = null
                        draft.playbackError = null
                    })
                    break
                }
                case "error": {
                    const error = (payload as { error: string }).error
                    log.error("Error", withoutTokens(String(error ?? "")))
                    // an open player shows it over the picture
                    if (!activeRef.current) toast.error(playerErrorText(String(error ?? ""), "stream", t))
                    setState(draft => {
                        draft.playbackError = error
                    })
                    break
                }
            }
        },
    })

    if (offlineItem) return <OfflinePlayer item={offlineItem} onClose={() => { setOfflineItem(null); setMini(false) }} />
    if (playedStream) return (
        <PlayerScreen
            info={playedStream.info}
            loadingState={playedStream.loadingState}
            playbackError={playedStream.playbackError?.(t) ?? null}
            onClose={() => {
                endOnline()
                setMini(false)
            }}
            online={playedStream}
            onClearError={() => setOnline(current => current && { ...current, playbackError: null })}
        />
    )
    if (!state.active) return null
    return (
        <PlayerScreen
            info={state.playbackInfo}
            loadingState={state.loadingState}
            playbackError={state.playbackError}
            onClose={closeByUser}
            startingMediaId={streamStart?.request.mediaId}
            failedStart={state.playbackError && !state.playbackInfo ? streamStart : null}
            onRestart={() => { restarting.current = true }}
            onClearError={() => setState(draft => { draft.playbackError = null })}
        />
    )
}

/**
 * A saved episode (OfflineActivity.kt): the file from the Go server, the stored position, auto next to the next saved
 * episode of the anime. The position goes to POST /mobile-offline/position and to the watch continuity, as a stream's.
 */
function OfflinePlayer({ item, onClose }: { item: MobileOffline_Item, onClose: () => void }) {
    const setOfflineItem = useSetAtom(player_offlineItemAtom)
    const { data: snapshot } = useGetMobileOfflineSnapshot()
    const { mutate: savePosition } = useMobileOfflinePosition()
    const { mutate: saveWatchPosition } = useUpdateContinuityWatchHistoryItem()
    const keepsContinuity = !!useServerStatus()?.settings?.library?.enableWatchContinuity
    const info = React.useMemo(() => offlinePlaybackInfo(item), [item])
    const playback = React.useMemo(() => offlinePlayback(item), [item])
    const next = followingEpisode(snapshot?.items ?? [], item)
    const offline = React.useMemo(() => ({
        playback,
        hasNext: !!next,
        playNext: () => { if (next) setOfflineItem(next) },
        startSeconds: (history: Continuity_WatchHistoryItem | undefined) => newerStartSeconds(item, history),
        savePosition: ({ seconds, duration, ended, watched, playing }: OfflinePosition) => {
            savePosition({ id: item.id, positionMs: offlinePositionToSave(seconds, ended), ...(watched ? { watched } : {}), ...(playing ? { playing } : {}) })
            const options = keepsContinuity ? watchPositionToSave(item, seconds, ended, duration) : null
            if (options) saveWatchPosition({ options })
        },
    }), [playback, next, item, setOfflineItem, savePosition, saveWatchPosition, keepsContinuity])
    return <PlayerScreen info={info} loadingState={null} playbackError={null} onClose={onClose} offline={offline} />
}

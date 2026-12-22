import { failureText } from "@/api/client/core-error-text"
import type { Anime_Episode } from "@/api/generated/types"
import { useDirectstreamPlayLocalFile } from "@/api/hooks/directstream.hooks"
import { useMediaServerPlay } from "@/api/hooks/mediaserver.hooks"
import { useNakamaPlayVideo } from "@/api/hooks/nakama.hooks"
import { usePlaybackPlayVideo } from "@/api/hooks/playback_manager.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { utf8ToBase64 } from "@/lib/helpers/base64"
import { openExternalPlayer } from "@/lib/external-player-link/open-external-player"
import { openWithWatchedAsk } from "@/lib/external-player-link/watched-after-player"
import { logger } from "@/lib/helpers/debug"
import { ExternalPlayerLink } from "@/lib/external-player-link/external-player-link"
import { useRouter } from "@/lib/navigation"
import { PlaybackDownloadedMedia, useCurrentDevicePlaybackSettings, useExternalPlayerLink, usesAndroidBuiltInPlayer } from "@/main/_atoms/playback.atoms"
import { useSetTorrentstreamAutoplayInfo } from "@/main/_features/autoplay/autoplay.atoms"
import { streamStartError } from "@/main/_features/native-player/stream-start-error"
import { __mpt_currentExternalPlayerLinkAtom } from "@/main/_features/progress-tracking/progress-tracking.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { mediaServerPlayError, playRouteOf } from "@/main/entry/_lib/media-server-play"
import { useMediastreamActiveOnDevice, useMediastreamCurrentFile } from "@/main/mediastream/_lib/mediastream.atoms"
import { clientIdAtom } from "@/main/websocket-provider"
import { useAtomValue, useSetAtom } from "jotai"
import React from "react"

/*
 * Starting a library episode (handle-play-media.ts), unchanged up to the player: Android's built-in player gets the file
 * through the server's direct stream (`directstream/play`), the server then tells the client to open its player. That
 * player is E3, so callers only call playMediaFile once IN_APP_PLAYER_READY is true (player-availability.ts).
 * `Buffer` → utf8ToBase64 (Hermes has no Buffer).
 */
export function useHandlePlayMedia() {
    const router = useRouter()
    const serverStatus = useServerStatus()
    const clientId = useAtomValue(clientIdAtom)

    const { activeOnDevice: mediastreamActiveOnDevice } = useMediastreamActiveOnDevice()
    const { setFilePath: setMediastreamFilePath } = useMediastreamCurrentFile()

    const setCurrentExternalPlayerLink = useSetAtom(__mpt_currentExternalPlayerLinkAtom)

    const { downloadedMediaPlayback } = useCurrentDevicePlaybackSettings()
    const { externalPlayerLink } = useExternalPlayerLink()

    // Play using desktop external player
    const { mutate: playVideo } = usePlaybackPlayVideo()
    // Phones say in plain words that the host doesn't answer, not which request to it failed
    const { mutate: playNakamaVideo } = useNakamaPlayVideo(
        error => toast.error(failureText(streamStartError(String(error.response?.data?.error ?? error.message ?? ""), tr))))

    const { mutate: playServerVideo } = useMediaServerPlay(
        error => toast.error(mediaServerPlayError(String(error.response?.data?.error ?? error.message ?? ""), tr)))

    const { mutate: directstreamPlayLocalFile } = useDirectstreamPlayLocalFile()

    const setTorrentstreamAutoplayInfo = useSetTorrentstreamAutoplayInfo()

    const { getForcePlaybackMethod, resetForcePlaybackMethod } = useForcePlaybackMethod()

    function playMediaFile({ path, mediaId, episode }: { path: string, mediaId: number, episode: Anime_Episode }) {
        const anidbEpisode = episode.localFile?.metadata?.aniDBEpisode ?? ""

        const forcePlaybackMethod = getForcePlaybackMethod()
        resetForcePlaybackMethod()

        setTorrentstreamAutoplayInfo(null)

        const route = playRouteOf(episode)
        if (route === "mediaserver") {
            // the core opens the app's player with the server's file; no external player can carry its header
            return playServerVideo({ path, mediaId })
        }

        if (route === "nakama") {
            // If external player link is set, open the media file in the external player
            if ((!forcePlaybackMethod && downloadedMediaPlayback === PlaybackDownloadedMedia.ExternalPlayerLink) ||
                (forcePlaybackMethod && forcePlaybackMethod === "externalPlayerLink")
            ) {
                // like a library file below: without a chosen app there is nothing to open
                if (!externalPlayerLink) {
                    toast.error(tr("No link is set for the external player. Add it in the settings.", "Kein Link für den externen Player festgelegt. Trage ihn in den Einstellungen ein."))
                    return
                }
                const link = new ExternalPlayerLink(externalPlayerLink)
                link.setEpisodeNumber(episode.progressNumber)
                link.setMediaTitle(episode.baseAnime?.title?.userPreferred)
                link.to({ endpoint: "/api/v1/nakama/stream?type=file&path=" + utf8ToBase64(path) })
                // the server's tracking of another player is not in the app (core/removed/removed.ts): back in the app,
                // it asks "Mark episode N as watched?" instead; only main episodes move the progress
                const ask = episode.progressNumber && episode.type === "main" ? { mediaId, episodeNumber: episode.progressNumber } : null
                void openWithWatchedAsk(ask, () => openExternalPlayer(link.getFullUrl()))
                setCurrentExternalPlayerLink(link.getFullUrl())
                return
            }
            return playNakamaVideo({
                path,
                mediaId,
                anidbEpisode,
                clientId: clientId ?? "",
                // Android has no desktop player for the host's stream
                forcePlaybackMethod: forcePlaybackMethod || (usesAndroidBuiltInPlayer(downloadedMediaPlayback) ? "nativeplayer" : undefined),
            })
        }

        logger("PLAY MEDIA").info("Playing media file", path)

        // Android built-in player: every method but the external player link (there is no desktop player to force)
        if (forcePlaybackMethod ? forcePlaybackMethod !== "externalPlayerLink" && usesAndroidBuiltInPlayer(PlaybackDownloadedMedia.Default)
            : usesAndroidBuiltInPlayer(downloadedMediaPlayback)) {
            directstreamPlayLocalFile({ path, clientId: clientId ?? "" })
            return
        }

        // If external player link is set, open the media file in the external player
        if ((!forcePlaybackMethod && downloadedMediaPlayback === PlaybackDownloadedMedia.ExternalPlayerLink) ||
            (forcePlaybackMethod && forcePlaybackMethod === "externalPlayerLink")
        ) {
            if (!externalPlayerLink) {
                toast.error(tr("No link is set for the external player. Add it in the settings.", "Kein Link für den externen Player festgelegt. Trage ihn in den Einstellungen ein."))
                return
            }

            logger("PLAY MEDIA").info("Opening media file in external player", externalPlayerLink, path)

            setMediastreamFilePath(path)
            React.startTransition(() => {
                router.push(`/medialinks?id=${mediaId}`)
            })
            return
        }

        // Handle media streaming
        if (serverStatus?.mediastreamSettings?.transcodeEnabled && mediastreamActiveOnDevice) {
            setMediastreamFilePath(path)
            React.startTransition(() => {
                router.push(`/mediastream?id=${mediaId}`)
            })
            return
        }

        return playVideo({ path })
    }

    return {
        playMediaFile,
    }
}

export type ForcePlaybackMethod = "playbackmanager" | "nativeplayer" | "externalPlayerLink"

// maintain value outside react
const __forcePlaybackMethodStore = (() => {
    let current: ForcePlaybackMethod | undefined = undefined
    const listeners = new Set<() => void>()
    return {
        get: () => current,
        set: (val: ForcePlaybackMethod | undefined) => {
            current = val
            listeners.forEach(l => l())
        },
        subscribe: (l: () => void) => {
            listeners.add(l)
            return () => listeners.delete(l)
        },
    }
})()

// Returns the forced playback method, if any
export function useForcePlaybackMethod() {
    const queueRef = React.useRef<{ method: ForcePlaybackMethod, cb?: () => void }[]>([])
    const processingRef = React.useRef(false)

    const processQueue = React.useCallback(function process() {
        if (processingRef.current) return
        if (queueRef.current.length === 0) return
        processingRef.current = true
        const { method, cb } = queueRef.current[0]
        __forcePlaybackMethodStore.set(method)
        Promise.resolve().then(() => {
            cb?.()
            // devnote: don't, this resets playback method before user selects a torrent
            queueRef.current.shift()
            processingRef.current = false
            process()
        })
    }, [])

    const forcePlaybackMethodFn = React.useCallback((method: ForcePlaybackMethod | undefined, cb?: () => void) => {
        if (!method) {
            cb?.()
            return
        }
        queueRef.current.push({ method, cb })
        processQueue()
    }, [processQueue])

    const getForcePlaybackMethod = React.useCallback(() => __forcePlaybackMethodStore.get(), [])

    const resetForcePlaybackMethod = React.useCallback(() => {
        queueRef.current = []
        processingRef.current = false
        __forcePlaybackMethodStore.set(undefined)
    }, [])

    return { forcePlaybackMethodFn, resetForcePlaybackMethod, getForcePlaybackMethod }
}

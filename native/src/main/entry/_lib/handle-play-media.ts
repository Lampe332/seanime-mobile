import type { SeaError } from "@/api/client/requests"
import type { Anime_Episode } from "@/api/generated/types"
import { useDirectstreamPlayLocalFile } from "@/api/hooks/directstream.hooks"
import { useMediaServerPlay } from "@/api/hooks/mediaserver.hooks"
import { useNakamaPlayVideo } from "@/api/hooks/nakama.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { ExternalPlayerLink } from "@/lib/external-player-link/external-player-link"
import { openExternalPlayer } from "@/lib/external-player-link/open-external-player"
import { openWithWatchedAsk } from "@/lib/external-player-link/watched-after-player"
import { utf8ToBase64 } from "@/lib/helpers/base64"
import { useLatestFunction } from "@/lib/helpers/debug"
import { useRouter } from "@/lib/navigation"
import { useCurrentDevicePlaybackSettings, useExternalPlayerLink, usesAndroidBuiltInPlayer } from "@/main/_atoms/playback.atoms"
import { useSetTorrentstreamAutoplayInfo } from "@/main/_features/autoplay/autoplay.atoms"
import { streamFailureText } from "@/main/_features/native-player/stream-start-error"
import { __mpt_currentExternalPlayerLinkAtom } from "@/main/_features/progress-tracking/progress-tracking.atoms"
import { mediaServerPlayError, playRouteOf } from "@/main/entry/_lib/media-server-play"
import { useMediastreamCurrentFile } from "@/main/mediastream/_lib/mediastream.atoms"
import { clientIdAtom } from "@/main/websocket-provider"
import { useAtomValue, useSetAtom } from "jotai"
import React from "react"

export type ForcePlaybackMethod = "playbackmanager" | "nativeplayer" | "externalPlayerLink"

/** The method the next start has to use, whichever component starts it */
let forcedMethod: ForcePlaybackMethod | undefined

/**
 * One caller's forced starts, one after the other: each sets its method, then runs its callback a microtask later. The
 * method outlives the callback, which often only opens the torrent sheet; the start that follows reads and resets it.
 */
export function createForcedStarts() {
    let queue: { method: ForcePlaybackMethod, run?: () => void }[] = []

    const startFirst = () => {
        const first = queue[0]
        if (!first) return
        forcedMethod = first.method
        queueMicrotask(() => {
            if (queue[0] !== first) return
            try {
                first.run?.()
            }
            finally {
                // a reset inside the callback has emptied the queue, and what came after it is already on its way
                if (queue[0] === first) {
                    queue.shift()
                    startFirst()
                }
            }
        })
    }

    return {
        forcePlaybackMethodFn: (method: ForcePlaybackMethod | undefined, cb?: () => void) => {
            if (!method) {
                cb?.()
                return
            }
            queue.push({ method, run: cb })
            if (queue.length === 1) startFirst()
        },
        resetForcePlaybackMethod: () => {
            queue = []
            forcedMethod = undefined
        },
        getForcePlaybackMethod: () => forcedMethod,
    }
}

export function useForcePlaybackMethod() {
    const [starts] = React.useState(createForcedStarts)
    return starts
}

/** Whether a library file goes to another app: the forced method decides, else the device's setting */
export function opensInOtherApp(forced: ForcePlaybackMethod | undefined, downloadedMediaPlayback: string): boolean {
    return forced ? forced === "externalPlayerLink" : !usesAndroidBuiltInPlayer(downloadedMediaPlayback)
}

const reasonOf = (error: SeaError) => String(error.response?.data?.error ?? error.message ?? "")

type LibraryFile = { path: string, mediaId: number, episode: Anime_Episode }

export function useHandlePlayMedia() {
    const router = useRouter()
    const clientId = useAtomValue(clientIdAtom) ?? ""
    const { downloadedMediaPlayback } = useCurrentDevicePlaybackSettings()
    const { externalPlayerLink } = useExternalPlayerLink()
    const { getForcePlaybackMethod, resetForcePlaybackMethod } = useForcePlaybackMethod()
    const setAutoplayInfo = useSetTorrentstreamAutoplayInfo()
    const setOpenedLink = useSetAtom(__mpt_currentExternalPlayerLinkAtom)
    const { setFilePath } = useMediastreamCurrentFile()

    const { mutate: playFromMediaServer } = useMediaServerPlay(error => {
        toast.error(mediaServerPlayError(reasonOf(error), tr))
    })
    const { mutate: playFromHost } = useNakamaPlayVideo(error => {
        toast.error(streamFailureText(reasonOf(error), tr))
    })
    const { mutate: playFromDevice } = useDirectstreamPlayLocalFile()

    const openHostFileInOtherApp = ({ path, mediaId, episode }: LibraryFile) => {
        const link = new ExternalPlayerLink(externalPlayerLink)
        link.setEpisodeNumber(episode.progressNumber)
        link.setMediaTitle(episode.baseAnime?.title?.userPreferred)
        link.to({ endpoint: `/api/v1/nakama/stream?type=file&path=${utf8ToBase64(path)}` })
        const url = link.getFullUrl()
        setOpenedLink(url)
        // the app cannot follow another player, so it asks on return whether the episode was watched
        const counts = episode.type === "main" && episode.progressNumber > 0
        void openWithWatchedAsk(counts ? { mediaId, episodeNumber: episode.progressNumber } : null, () => openExternalPlayer(url))
    }

    const playMediaFile = useLatestFunction((file: LibraryFile) => {
        const { path, mediaId, episode } = file
        const forced = getForcePlaybackMethod()
        resetForcePlaybackMethod()
        setAutoplayInfo(null)

        const route = playRouteOf(episode)
        // always the app's player: no other app can send the header the file needs
        if (route === "mediaserver") return playFromMediaServer({ path, mediaId })

        if (!opensInOtherApp(forced, downloadedMediaPlayback)) {
            if (route === "local") return playFromDevice({ path, clientId })
            return playFromHost({
                path,
                mediaId,
                clientId,
                anidbEpisode: episode.localFile?.metadata?.aniDBEpisode ?? "",
                forcePlaybackMethod: forced ?? "nativeplayer",
            })
        }

        if (!externalPlayerLink) {
            toast.error(tr("No link is set for the external player. Add it in the settings.",
                "Kein Link für den externen Player festgelegt. Trage ihn in den Einstellungen ein."))
            return
        }
        if (route === "nakama") return openHostFileInOtherApp(file)
        setFilePath(path)
        React.startTransition(() => router.push(`/medialinks?id=${mediaId}`))
    })

    return { playMediaFile }
}

import type { SeaError } from "@/api/client/requests"
import type { TorrentstreamStartStream_Variables } from "@/api/generated/endpoint.types"
import type { HibikeTorrent_AnimeTorrent, HibikeTorrent_BatchEpisodeFiles } from "@/api/generated/types"
import { useTorrentstreamStartStream } from "@/api/hooks/torrentstream.hooks"
import { useTr } from "@/lib/app-language"
import { useLatestFunction } from "@/lib/helpers/debug"
import { useExternalPlayerLink } from "@/main/_atoms/playback.atoms"
import { reportFailedStreamStart } from "@/main/entry/_containers/torrent-stream/_lib/failed-stream-start"
import {
    __torrentstream__isLoadedAtom,
    __torrentstream__loadingStateAtom,
    __torrentStream_currentSessionAutoSelectAtom,
} from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { type ForcePlaybackMethod, useForcePlaybackMethod } from "@/main/entry/_lib/handle-play-media"
import { clientIdAtom } from "@/main/websocket-provider"
import { useAtomValue, useSetAtom, useStore } from "jotai"
import React from "react"

/** Where a stream plays. Without a forced method that is the app's own player: the phone has no desktop player */
export function streamPlaybackType(forced: ForcePlaybackMethod | undefined, externalPlayerLink: string) {
    if (!forced || forced === "nativeplayer") return "nativeplayer"
    return forced === "externalPlayerLink" && externalPlayerLink ? "externalPlayerLink" : "default"
}

/** What a torrent and a debrid stream need alike to start */
export function useStreamStart() {
    const t = useTr()
    const store = useStore()
    const clientId = useAtomValue(clientIdAtom) || ""
    const { externalPlayerLink } = useExternalPlayerLink()
    const { getForcePlaybackMethod, resetForcePlaybackMethod } = useForcePlaybackMethod()

    return {
        store,
        reportFailure: (error: SeaError) => reportFailedStreamStart(error, t, store),
        /** Uses up the forced method, so it counts for this one start only */
        playTarget: () => {
            const forced = getForcePlaybackMethod()
            resetForcePlaybackMethod()
            return { clientId, playbackType: streamPlaybackType(forced, externalPlayerLink) } as const
        },
    }
}

type StreamEpisode = { mediaId: number, episodeNumber: number, aniDBEpisode: string, preload?: boolean }

type StreamSelection = StreamEpisode & {
    torrent: HibikeTorrent_AnimeTorrent
    chosenFileIndex: number | undefined | null
    batchEpisodeFiles: HibikeTorrent_BatchEpisodeFiles | undefined
}

export function useHandleStartTorrentStream() {
    const { reportFailure, playTarget } = useStreamStart()
    const { mutate, isPending } = useTorrentstreamStartStream(reportFailure)
    const setLoadingState = useSetAtom(__torrentstream__loadingStateAtom)
    const setIsLoaded = useSetAtom(__torrentstream__isLoadedAtom)
    const setAutoSelect = useSetAtom(__torrentStream_currentSessionAutoSelectAtom)

    const start = (stream: Omit<TorrentstreamStartStream_Variables, "playbackType" | "clientId">) => {
        mutate({ ...stream, ...playTarget() }, {
            onError: () => {
                setLoadingState(null)
                setIsLoaded(false)
                // nothing was found on its own: the next tap lets the user choose
                if (stream.autoSelect) React.startTransition(() => setAutoSelect(false))
            },
        })
    }

    const handleStreamSelection = useLatestFunction(({ chosenFileIndex, ...stream }: StreamSelection) => {
        start({ ...stream, fileIndex: chosenFileIndex ?? undefined, autoSelect: false })
    })
    const handleAutoSelectStream = useLatestFunction(({ mediaId, episodeNumber, aniDBEpisode, preload }: StreamEpisode) => {
        start({ mediaId, episodeNumber, aniDBEpisode, preload, torrent: undefined, autoSelect: true })
    })

    return { handleStreamSelection, handleAutoSelectStream, isPending }
}

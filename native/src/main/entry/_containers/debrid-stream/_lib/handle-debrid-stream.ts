import { buildSeaQuery } from "@/api/client/requests"
import type { StartDebridStreamInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { TorrentResult, BatchEpisodeFiles, BatchHistory } from "@/api/types"
import { useStartDebridStream } from "@/api/hooks/debrid.hooks"
import { logger, useLatestFunction } from "@/lib/helpers/debug"
import { getBatchSelectionParams } from "@/main/_features/autoplay/batches"
import { cancelWhenClosed, wasCancelled } from "@/main/entry/_containers/debrid-stream/_lib/cancel-when-closed"
import { useStreamStart } from "@/main/entry/_containers/torrent-stream/_lib/handle-torrent-stream"
import { debridStreamStateAtom, debridStreamCurrentSessionAutoSelectAtom } from "@/main/entry/_containers/torrent-stream/torrent-stream.atoms"
import { useSetAtom } from "jotai"
import React from "react"

const log = logger("DEBRID STREAM")

type StreamEpisode = { mediaId: number, episodeNumber: number, aniDBEpisode: string }

type StreamSelection = StreamEpisode & {
    torrent: TorrentResult
    chosenFileId: string
    batchEpisodeFiles: BatchEpisodeFiles | undefined
}

/**
 * The stream an episode gets from the remembered batch, or null when the user has to choose. The file is found by its
 * episode number; TorBox names files in a way of its own, so there only the core can pick it.
 */
export function batchStreamOf({ batch, episodeNumber, aniDBEpisode, autoSelectFile, isTorBox }: {
    batch: BatchHistory | undefined
    episodeNumber: number
    aniDBEpisode: string
    autoSelectFile: boolean
    isTorBox: boolean
}): Pick<StreamSelection, "torrent" | "chosenFileId" | "batchEpisodeFiles"> | null {
    if (!batch?.torrent) return null
    if (autoSelectFile) return { torrent: batch.torrent, chosenFileId: "", batchEpisodeFiles: undefined }
    if (isTorBox || !batch.batchEpisodeFiles) return null
    const { fileIndex, batchEpisodeFiles } = getBatchSelectionParams(batch.batchEpisodeFiles, episodeNumber, aniDBEpisode)
    return fileIndex === undefined ? null : { torrent: batch.torrent, chosenFileId: String(fileIndex), batchEpisodeFiles }
}

/** The torrent stays with the debrid service: only the waiting ends */
function cancelStream() {
    const { endpoint, methods } = API_ENDPOINTS.DEBRID.DebridCancelStream
    buildSeaQuery({ endpoint, method: methods[0], data: { options: { removeTorrent: false } } })
        .catch(error => log.error("Could not cancel the stream", error))
}

export function useHandleStartDebridStream() {
    const { store, reportFailure, playTarget } = useStreamStart()
    const { mutateAsync, isPending } = useStartDebridStream(error => {
        if (!wasCancelled(error)) reportFailure(error)
    })
    const setStreamState = useSetAtom(debridStreamStateAtom)
    const setAutoSelect = useSetAtom(debridStreamCurrentSessionAutoSelectAtom)

    const start = (stream: Omit<StartDebridStreamInput, "playbackType" | "clientId">) => {
        const target = playTarget()
        const started = mutateAsync({ ...stream, ...target })
        // the core waits up to two hours for the service, long after the user may have closed the player
        if (target.playbackType === "nativeplayer") cancelWhenClosed(store, started, cancelStream)
        started.catch(error => {
            setStreamState(null)
            if (stream.autoSelect && !wasCancelled(error)) React.startTransition(() => setAutoSelect(false))
        })
    }

    const handleStreamSelection = useLatestFunction(({ chosenFileId, ...stream }: StreamSelection) => {
        start({ ...stream, fileId: chosenFileId, autoSelect: false })
    })
    const handleAutoSelectStream = useLatestFunction(({ mediaId, episodeNumber, aniDBEpisode }: StreamEpisode) => {
        start({ mediaId, episodeNumber, aniDBEpisode, torrent: undefined, fileId: "", autoSelect: true })
    })

    return { handleStreamSelection, handleAutoSelectStream, isPending }
}

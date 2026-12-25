import type { Anime_Entry, Anime_Episode, Torrentstream_BatchHistoryResponse } from "@/api/types"
import { getBatchSelectionParams } from "@/main/_features/autoplay/batches"

export type StreamPageType = "torrentstream" | "debridstream"

/** What plays after `episode`: null when nothing can follow, undefined when the page does not know enough to say */
export function nextStreamEpisode({ episode, allEpisodes, entry, type }: {
    episode: Anime_Episode
    allEpisodes: Anime_Episode[] | undefined
    entry: Anime_Entry
    type: StreamPageType
}) {
    if (!episode.aniDBEpisode || !allEpisodes) return undefined
    const next = allEpisodes.find(e => e.episodeNumber === episode.episodeNumber + 1)
    if (!next?.aniDBEpisode) return null
    return { allEpisodes, entry, episodeNumber: next.episodeNumber, aniDBEpisode: next.aniDBEpisode, type }
}

/** How an episode starts from the remembered batch; null when the user has to pick the file */
export function torrentBatchStreamOf({ batch, episodeNumber, aniDBEpisode, autoSelectFile }: {
    batch: Torrentstream_BatchHistoryResponse | undefined
    episodeNumber: number
    aniDBEpisode: string
    autoSelectFile: boolean
}) {
    if (!batch?.torrent) return null
    // the core looks the file up itself
    if (autoSelectFile) return { torrent: batch.torrent, chosenFileIndex: undefined, batchEpisodeFiles: undefined }
    const { fileIndex, batchEpisodeFiles } = getBatchSelectionParams(batch.batchEpisodeFiles, episodeNumber, aniDBEpisode)
    return fileIndex === undefined ? null : { torrent: batch.torrent, chosenFileIndex: fileIndex, batchEpisodeFiles }
}

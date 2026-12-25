import type { HibikeTorrent_BatchEpisodeFiles } from "@/api/generated/types"

/** The file of a batch that holds `ep`, seen from the one played last; `fileIndex` is undefined when the batch lacks it. */
export function getBatchSelectionParams(batchEpFiles: HibikeTorrent_BatchEpisodeFiles | undefined, ep: number, aniDBEpisode: string): {
    fileIndex: number | undefined
    batchEpisodeFiles: HibikeTorrent_BatchEpisodeFiles | undefined
} {
    const file = batchEpFiles && fileForEpisode(batchEpFiles, ep, aniDBEpisode)
    if (!file) return { fileIndex: undefined, batchEpisodeFiles: batchEpFiles }
    return {
        fileIndex: file.index,
        batchEpisodeFiles: { ...batchEpFiles, current: file.index, currentEpisodeNumber: ep, currentAniDBEpisode: aniDBEpisode },
    }
}

function fileForEpisode({ files = [], current, currentEpisodeNumber, currentAniDBEpisode }: HibikeTorrent_BatchEpisodeFiles, ep: number, aniDBEpisode: string) {
    const playing = files.find(file => file.index === current)
    if (aniDBEpisode === currentAniDBEpisode) return playing
    if (!playing?.episodeNumber || playing.episodeNumber < 0) return undefined
    // by number, never by place: samples and extras may lie between the episodes. The offset covers batches that count on from an earlier season.
    const wanted = playing.episodeNumber + ep - currentEpisodeNumber
    return files.find(file => file.episodeNumber === wanted)
}

import type { AnimeEntry, AnimeEpisode, TorrentResult, BatchEpisodeFiles } from "@/api/types"
import { atomWithStorage } from "@/lib/storage"
import { useAtom, useSetAtom } from "jotai"

type StreamAutoplay = {
    allEpisodes: AnimeEpisode[]
    entry: AnimeEntry
    episodeNumber: number
    aniDBEpisode: string
    type: "torrentstream" | "debridstream"
}

type PickedTorrent = {
    entry: AnimeEntry
    torrent: TorrentResult
    /** set when the user picked a file out of a batch */
    batchFiles?: BatchEpisodeFiles
}

const streamAutoplayAtom = atomWithStorage<StreamAutoplay | null>("sea-autoplay-info", null)
const pickedTorrentAtom = atomWithStorage<PickedTorrent | null>("sea-autoplay-selected-torrent", null)

/** For debrid streams too; null once a local file plays */
export function useSetTorrentstreamAutoplayInfo() {
    return useSetAtom(streamAutoplayAtom)
}

export function useAutoPlaySelectedTorrent() {
    const [autoPlayTorrent, store] = useAtom(pickedTorrentAtom)
    return {
        autoPlayTorrent,
        setAutoPlayTorrent: (torrent: TorrentResult, entry: AnimeEntry, batchFiles?: BatchEpisodeFiles) =>
            store({ entry, torrent, batchFiles }),
    }
}

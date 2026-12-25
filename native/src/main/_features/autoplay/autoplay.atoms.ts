import type { Anime_Entry, Anime_Episode, HibikeTorrent_AnimeTorrent, HibikeTorrent_BatchEpisodeFiles } from "@/api/generated/types"
import { atomWithStorage } from "@/lib/storage"
import { useAtom, useSetAtom } from "jotai"

type StreamAutoplay = {
    allEpisodes: Anime_Episode[]
    entry: Anime_Entry
    episodeNumber: number
    aniDBEpisode: string
    type: "torrentstream" | "debridstream"
}

type PickedTorrent = {
    entry: Anime_Entry
    torrent: HibikeTorrent_AnimeTorrent
    /** set when the user picked a file out of a batch */
    batchFiles?: HibikeTorrent_BatchEpisodeFiles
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
        setAutoPlayTorrent: (torrent: HibikeTorrent_AnimeTorrent, entry: Anime_Entry, batchFiles?: HibikeTorrent_BatchEpisodeFiles) =>
            store({ entry, torrent, batchFiles }),
    }
}

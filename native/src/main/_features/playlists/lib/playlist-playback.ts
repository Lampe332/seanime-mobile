import type { Anime_Entry, Anime_Episode, Anime_Playlist, Anime_PlaylistEpisode, HibikeTorrent_AnimeTorrent, HibikeTorrent_BatchEpisodeFiles } from "@/api/types"
import type { Translate } from "@/lib/app-language"
import { getBatchSelectionParams } from "@/main/_features/autoplay/batches"
import { samePlaylistEpisode } from "@/main/_features/playlists/lib/mobile-playlist-state"

export type PlaylistDirection = "next" | "previous"

/** Before and after the running episode; one that is not in the list is followed by the first */
export function playlistNeighbours(playlist: Anime_Playlist | null, current: Anime_PlaylistEpisode | null) {
    const episodes = playlist?.episodes ?? []
    const at = episodes.findIndex(ep => samePlaylistEpisode(ep, current))
    return { next: episodes.at(at + 1), previous: at > 0 ? episodes[at - 1] : undefined }
}

/** How the core shall hand over files of a playlist started here */
export function playlistFileMethod<T extends string>(files: T, { builtIn, mediastream }: { builtIn: boolean, mediastream: boolean }) {
    if (builtIn) return "nativePlayer"
    return mediastream ? "transcode" : files
}

type StreamChoice = { autoSelect: boolean, autoSelectFile: boolean }
type PickedTorrent = { entry: Anime_Entry, torrent: HibikeTorrent_AnimeTorrent, batchFiles?: HibikeTorrent_BatchEpisodeFiles }
type StreamEpisode = { mediaId: number, episodeNumber: number, aniDBEpisode: string }

export type PlaylistStart =
    | { how: "none" }
    | { how: "file", file: { path: string, mediaId: number, episode: Anime_Episode } }
    | { how: "auto", source: "torrent" | "debrid", episode: StreamEpisode }
    | {
        how: "batch", source: "torrent" | "debrid", episode: StreamEpisode, picked: PickedTorrent
        fileIndex?: number, batchEpisodeFiles?: HibikeTorrent_BatchEpisodeFiles
    }
    | {
        how: "sheet", episodeNumber: number, episode: Anime_Episode
        selection: "torrentstream-select" | "torrentstream-select-file" | "debridstream-select" | "debridstream-select-file"
    }
    | { how: "online", href: string }

/** How an episode starts, given the way it is watched and what is set for streams */
export function playlistStart({ episode, watchType }: Anime_PlaylistEpisode, { torrent, debrid, picked }: {
    torrent: StreamChoice
    debrid: StreamChoice
    picked: PickedTorrent | null
}): PlaylistStart {
    const mediaId = episode?.baseAnime?.id
    if (!episode || !mediaId) return { how: "none" }
    const { episodeNumber, aniDBEpisode = "" } = episode
    const params = { mediaId, episodeNumber, aniDBEpisode }

    switch (watchType) {
        case "nakama":
        case "localfile": {
            const path = episode.localFile?.path
            return path ? { how: "file", file: { path, mediaId, episode } } : { how: "none" }
        }
        case "torrent":
        case "debrid": {
            const { autoSelect, autoSelectFile } = watchType === "torrent" ? torrent : debrid
            if (autoSelect) return { how: "auto", source: watchType, episode: params }
            if (autoSelectFile && picked?.torrent.isBatch && picked.entry.mediaId === mediaId) {
                const file = watchType === "torrent" ? getBatchSelectionParams(picked.batchFiles, episodeNumber, aniDBEpisode) : {}
                return { how: "batch", source: watchType, episode: params, picked, ...file }
            }
            return {
                how: "sheet",
                episodeNumber,
                episode,
                selection: autoSelectFile ? `${watchType}stream-select` : `${watchType}stream-select-file`,
            }
        }
        case "online":
            return { how: "online", href: `/entry?id=${mediaId}&tab=onlinestream&episode=${episodeNumber}` }
        default:
            return { how: "none" }
    }
}

/** Where an episode comes from, under its title; empty when nothing is known */
export function playlistSourceText({ episode, watchType }: Anime_PlaylistEpisode, t: Translate) {
    switch (watchType) {
        case "torrent": return t("Torrent streaming", "Torrent-Streaming")
        case "debrid": return t("Debrid streaming", "Debrid-Streaming")
        case "online": return t("Online streaming", "Online-Streaming")
        default: return episode?.localFile?.name ?? ""
    }
}

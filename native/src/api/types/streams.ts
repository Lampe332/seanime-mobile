import type { AL_BaseAnime } from "./anilist"
import type { Numbers, Texts } from "./base"
import type { Anime_Episode } from "./library"
import type { Habari_Metadata, HibikeTorrent_AnimeTorrent, HibikeTorrent_BatchEpisodeFiles } from "./torrents"

// Online

export type HibikeOnlinestream_SearchResult = Texts<"id" | "title" | "url"> & { subOrDub: "sub" | "dub" | "both" }
export type Onlinestream_MappingResponse = { animeId?: string }

export type Onlinestream_Episode = Partial<Texts<"title" | "image" | "description">> & {
    number: number
    isFiller?: boolean
    metadata?: Anime_Episode
}
export type Onlinestream_EpisodeListResponse = { episodes?: Onlinestream_Episode[]; media?: AL_BaseAnime }

export type Onlinestream_VideoSource = Texts<"server" | "url" | "quality"> & {
    label?: string
    type?: "mp4" | "m3u8" | "unknown"
    headers?: Record<string, string>
    subtitles?: (Texts<"url" | "language"> & { isDefault: boolean })[]
}
export type Onlinestream_EpisodeSource = {
    number: number
    videoSources?: Onlinestream_VideoSource[]
    servers?: (Texts<"server" | "status"> & { error?: string })[]
}

// Torrent and debrid

export type Torrentstream_FilePreview = Texts<"path" | "displayPath" | "displayTitle">
    & Numbers<"index" | "episodeNumber" | "relativeEpisodeNumber">
    & { isLikely: boolean; size?: number }

export type Torrentstream_TorrentStatus = Texts<"downloadSpeed" | "uploadSpeed" | "size">
    & Numbers<"uploadProgress" | "downloadProgress" | "progressPercentage" | "seeders">

export type Torrentstream_BatchHistoryResponse = {
    torrent?: HibikeTorrent_AnimeTorrent
    metadata?: Habari_Metadata
    batchEpisodeFiles?: HibikeTorrent_BatchEpisodeFiles
}

export type DebridClient_StreamState = Texts<"torrentName" | "message"> & {
    status: "downloading" | "ready" | "failed" | "started"
}

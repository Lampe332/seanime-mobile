import type { AnilistAnime } from "./anilist"
import type { Numbers, Texts } from "./base"
import type { AnimeEpisode } from "./library"
import type { ReleaseNameParts, TorrentResult, BatchEpisodeFiles } from "./torrents"

// Online

export type StreamMatch = Texts<"id" | "title" | "url"> & { subOrDub: "sub" | "dub" | "both" }
export type StreamMatchAnswer = { animeId?: string }

export type OnlineEpisode = Partial<Texts<"title" | "image" | "description">> & {
    number: number
    isFiller?: boolean
    metadata?: AnimeEpisode
}
export type OnlineEpisodeList = {
    episodes?: OnlineEpisode[]
    media?: AnilistAnime
    /** the list of an earlier visit; the source's list of now follows */
    stale?: boolean
}

export type StreamVideo = Texts<"server" | "url" | "quality"> & {
    label?: string
    type?: "mp4" | "m3u8" | "unknown"
    headers?: Record<string, string>
    subtitles?: (Texts<"url" | "language"> & { isDefault: boolean })[]
}
export type OnlineEpisodeSource = {
    number: number
    /** other servers are still being asked */
    partial?: boolean
    videoSources?: StreamVideo[]
    servers?: (Texts<"server" | "status"> & { error?: string })[]
}

// Torrent and debrid

export type TorrentFilePreview = Texts<"path" | "displayPath" | "displayTitle">
    & Numbers<"index" | "episodeNumber" | "relativeEpisodeNumber">
    & { isLikely: boolean; size?: number }

export type TorrentStreamStatus = Texts<"downloadSpeed" | "uploadSpeed" | "size">
    & Numbers<"uploadProgress" | "downloadProgress" | "progressPercentage" | "seeders">

export type BatchHistory = {
    torrent?: TorrentResult
    metadata?: ReleaseNameParts
    batchEpisodeFiles?: BatchEpisodeFiles
}

export type DebridStreamState = Texts<"torrentName" | "message"> & {
    status: "downloading" | "ready" | "failed" | "started"
}

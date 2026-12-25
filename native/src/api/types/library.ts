import type { AnilistAnimeListEntry, AnilistAnime, ListStatus } from "./anilist"
import type { Flags, Numbers, Texts } from "./base"

// Files on disk

export type LocalFileKind = "main" | "special" | "nc"
export type LocalFileRole = { episode: number; aniDBEpisode: string; type: LocalFileKind }

export type LocalFileNameParts = { original: string }
    & Partial<Texts<"title" | "releaseGroup" | "season" | "part" | "episode" | "episodeTitle" | "year">>
    & Partial<Record<"seasonRange" | "partRange" | "episodeRange", string[]>>

export type LocalFile = Texts<"path" | "name"> & Flags<"locked" | "ignored"> & {
    mediaId: number
    parsedInfo?: LocalFileNameParts
    parsedFolderInfo?: LocalFileNameParts[]
    metadata?: LocalFileRole
}

export type UnknownFilesGroup = { mediaId: number; localFiles?: LocalFile[] }
export type UnmatchedFilesGroup = { dir: string; localFiles?: LocalFile[]; suggestions?: AnilistAnime[] }

export type LibraryFileTreeNode = Texts<"name" | "path" | "normalizedPath"> & {
    kind: "directory" | "file"
    children?: LibraryFileTreeNode[]
    localFile?: LocalFile
    mediaIds?: number[]
} & Partial<Numbers<"size" | "localFileCount" | "matchedLocalFileCount">>

export type LibraryFileTree = {
    root?: LibraryFileTreeNode
    localFiles?: Record<string, LocalFile>
}

export type StorageAccess = { path: string } & Flags<"exists" | "readable" | "allFilesAccess">

export type ScanSummaryFile = {
    id: string
    localFile?: LocalFile
    logs?: Texts<"id" | "filePath" | "level" | "message">[]
}
export type ScanSummaryGroup = Texts<"id" | "mediaTitle" | "mediaImage"> & {
    mediaId: number
    mediaIsInCollection: boolean
    files?: ScanSummaryFile[]
}
export type ScanSummary = {
    id: string
    groups?: ScanSummaryGroup[]
    unmatchedFiles?: ScanSummaryFile[]
}
export type ScanSummaryItem = { createdAt?: string; scanSummary?: ScanSummary }

// Episodes

export type EpisodeExtraInfo =
    & Texts<"title" | "image" | "airDate" | "summary" | "overview" | "episode">
    & Numbers<"anidbId" | "tvdbId" | "anidbEid" | "length" | "episodeNumber" | "seasonNumber" | "absoluteEpisodeNumber">
    & Flags<"hasImage">

export type AnimeExtraInfo = Numbers<"episodeCount" | "specialCount"> & {
    titles?: Record<string, string>
    episodes?: Record<string, EpisodeExtraInfo>
    fanart?: string
    mappings?: Partial<
        & Texts<"type" | "imdbId" | "themoviedbId">
        & Numbers<"anilistId" | "malId" | "kitsuId" | "anisearchId" | "anidbId" | "livechartId" | "thetvdbId">
    >
}

type EpisodeInfo = { isFiller?: boolean } & Partial<
    Pick<EpisodeExtraInfo, "anidbId" | "title" | "image" | "hasImage" | "airDate" | "length" | "summary" | "overview">
>

export type AnimeEpisode = Texts<"displayTitle" | "episodeTitle">
    & Numbers<"episodeNumber" | "absoluteEpisodeNumber" | "progressNumber">
    & Flags<"isDownloaded" | "isInvalid" | "_isNakamaEpisode">
    & {
        type: LocalFileKind
        aniDBEpisode?: string
        localFile?: LocalFile
        fileMetadata?: LocalFileRole
        episodeMetadata?: EpisodeInfo
        baseAnime?: AnilistAnime
        torrentAvailability?: "available" | "checking" | "waiting" | "unknown"
        fanartImage?: string
    }

export type AnimeEpisodeList = {
    hasMappingError: boolean
    episodes?: AnimeEpisode[]
    metadata?: AnimeExtraInfo
}

export type UpcomingEpisode = Numbers<"mediaId" | "episodeNumber" | "airingAt" | "timeUntilAiring"> & {
    baseAnime?: AnilistAnime
    episodeMetadata?: EpisodeInfo
    fanartImage?: string
}
export type UpcomingEpisodes = { episodes?: UpcomingEpisode[] }

export type ScheduleItem = Texts<"title" | "time" | "image">
    & Numbers<"mediaId" | "episodeNumber">
    & Flags<"isMovie" | "isSeasonFinale">
    & { dateTime?: string }

// Entries and collections

export type AnimeListState =
    & Pick<AnilistAnimeListEntry, "status" | "progress" | "score" | "repeat" | "createdAt" | "updatedAt">
    & Partial<Texts<"startedAt" | "completedAt">>

export type SharedFilesSummary = Numbers<"unwatchedCount" | "mainFileCount">
export type AnimeFilesSummary = SharedFilesSummary & { allFilesLocked: boolean; sharedPath: string }

export type MissingEpisodesInfo = Flags<"canBatch" | "batchAll" | "hasInaccurateSchedule" | "rewatch"> & {
    absoluteOffset: number
    episodesToDownload?: { episodeNumber: number; aniDBEpisode: string; episode?: AnimeEpisode }[]
}

export type AnimeLibraryEntry = {
    mediaId: number
    media?: AnilistAnime
    listData?: AnimeListState
    libraryData?: AnimeFilesSummary
    nakamaLibraryData?: SharedFilesSummary
}

export type AnimeEntry = AnimeLibraryEntry & Numbers<"anidbId" | "currentEpisodeCount"> & {
    downloadInfo?: MissingEpisodesInfo
    episodes?: AnimeEpisode[]
    nextEpisode?: AnimeEpisode
    localFiles?: LocalFile[]
    fanartImage?: string
    _isNakamaEntry: boolean
}

export type AnimeLibraryList = {
    type?: ListStatus
    status?: ListStatus
    entries?: AnimeLibraryEntry[]
}

export type StreamableEpisodes = {
    continueWatchingList?: AnimeEpisode[]
    anime?: AnilistAnime[]
    listData?: Record<number, AnimeListState>
}

export type AnimeLibrary = {
    continueWatchingList?: AnimeEpisode[]
    lists?: AnimeLibraryList[]
    unmatchedLocalFiles?: LocalFile[]
    ignoredLocalFiles?: LocalFile[]
    unmatchedGroups?: UnmatchedFilesGroup[]
    unknownGroups?: UnknownFilesGroup[]
    stats?: Numbers<"totalEntries" | "totalFiles" | "totalShows" | "totalMovies" | "totalSpecials"> & { totalSize: string }
    stream?: StreamableEpisodes
}

// Playlists

export type WatchKind = "localfile" | "debrid" | "torrent" | "nakama" | "online"
export type PlaylistEpisode = Flags<"isCompleted" | "isNakama"> & { episode?: AnimeEpisode; watchType: WatchKind }
export type AnimePlaylist = { dbId: number; name: string; episodes?: PlaylistEpisode[] }

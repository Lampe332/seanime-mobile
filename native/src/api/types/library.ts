import type { AL_AnimeCollection_MediaListCollection_Lists_Entries, AL_BaseAnime, AL_MediaListStatus } from "./anilist"
import type { Flags, Numbers, Texts } from "./base"

// Files on disk

export type Anime_LocalFileType = "main" | "special" | "nc"
export type Anime_LocalFileMetadata = { episode: number; aniDBEpisode: string; type: Anime_LocalFileType }

export type Anime_LocalFileParsedData = { original: string }
    & Partial<Texts<"title" | "releaseGroup" | "season" | "part" | "episode" | "episodeTitle" | "year">>
    & Partial<Record<"seasonRange" | "partRange" | "episodeRange", string[]>>

export type Anime_LocalFile = Texts<"path" | "name"> & Flags<"locked" | "ignored"> & {
    mediaId: number
    parsedInfo?: Anime_LocalFileParsedData
    parsedFolderInfo?: Anime_LocalFileParsedData[]
    metadata?: Anime_LocalFileMetadata
}

export type Anime_UnknownGroup = { mediaId: number; localFiles?: Anime_LocalFile[] }
export type Anime_UnmatchedGroup = { dir: string; localFiles?: Anime_LocalFile[]; suggestions?: AL_BaseAnime[] }

export type LibraryExplorer_FileTreeNodeJSON = Texts<"name" | "path" | "normalizedPath"> & {
    kind: "directory" | "file"
    children?: LibraryExplorer_FileTreeNodeJSON[]
    localFile?: Anime_LocalFile
    mediaIds?: number[]
} & Partial<Numbers<"size" | "localFileCount" | "matchedLocalFileCount">>

export type LibraryExplorer_FileTreeJSON = {
    root?: LibraryExplorer_FileTreeNodeJSON
    localFiles?: Record<string, Anime_LocalFile>
}

export type DirectorySelectorResponse = { exists: boolean } & Partial<Record<"suggestions" | "content", { folderName: string }[]>>
export type MobileStorage_Access = { path: string } & Flags<"exists" | "readable" | "allFilesAccess">

export type Summary_ScanSummaryFile = {
    id: string
    localFile?: Anime_LocalFile
    logs?: Texts<"id" | "filePath" | "level" | "message">[]
}
export type Summary_ScanSummaryGroup = Texts<"id" | "mediaTitle" | "mediaImage"> & {
    mediaId: number
    mediaIsInCollection: boolean
    files?: Summary_ScanSummaryFile[]
}
export type Summary_ScanSummary = {
    id: string
    groups?: Summary_ScanSummaryGroup[]
    unmatchedFiles?: Summary_ScanSummaryFile[]
}
export type Summary_ScanSummaryItem = { createdAt?: string; scanSummary?: Summary_ScanSummary }

// Episodes

export type Metadata_EpisodeMetadata =
    & Texts<"title" | "image" | "airDate" | "summary" | "overview" | "episode">
    & Numbers<"anidbId" | "tvdbId" | "anidbEid" | "length" | "episodeNumber" | "seasonNumber" | "absoluteEpisodeNumber">
    & Flags<"hasImage">

export type Metadata_AnimeMetadata = Numbers<"episodeCount" | "specialCount"> & {
    titles?: Record<string, string>
    episodes?: Record<string, Metadata_EpisodeMetadata>
    fanart?: string
    mappings?: Partial<
        & Texts<"type" | "imdbId" | "themoviedbId">
        & Numbers<"anilistId" | "malId" | "kitsuId" | "anisearchId" | "anidbId" | "livechartId" | "thetvdbId">
    >
}

type EpisodeInfo = { isFiller?: boolean } & Partial<
    Pick<Metadata_EpisodeMetadata, "anidbId" | "title" | "image" | "hasImage" | "airDate" | "length" | "summary" | "overview">
>

export type Anime_Episode = Texts<"displayTitle" | "episodeTitle">
    & Numbers<"episodeNumber" | "absoluteEpisodeNumber" | "progressNumber">
    & Flags<"isDownloaded" | "isInvalid" | "_isNakamaEpisode">
    & {
        type: Anime_LocalFileType
        aniDBEpisode?: string
        localFile?: Anime_LocalFile
        fileMetadata?: Anime_LocalFileMetadata
        episodeMetadata?: EpisodeInfo
        baseAnime?: AL_BaseAnime
        torrentAvailability?: "available" | "checking" | "waiting" | "unknown"
        fanartImage?: string
    }

export type Anime_EpisodeCollection = {
    hasMappingError: boolean
    episodes?: Anime_Episode[]
    metadata?: Metadata_AnimeMetadata
}

export type Anime_UpcomingEpisode = Numbers<"mediaId" | "episodeNumber" | "airingAt" | "timeUntilAiring"> & {
    baseAnime?: AL_BaseAnime
    episodeMetadata?: EpisodeInfo
    fanartImage?: string
}
export type Anime_UpcomingEpisodes = { episodes?: Anime_UpcomingEpisode[] }

export type Anime_ScheduleItem = Texts<"title" | "time" | "image">
    & Numbers<"mediaId" | "episodeNumber">
    & Flags<"isMovie" | "isSeasonFinale">
    & { dateTime?: string }

// Entries and collections

export type Anime_EntryListData =
    & Pick<AL_AnimeCollection_MediaListCollection_Lists_Entries, "status" | "progress" | "score" | "repeat" | "createdAt" | "updatedAt">
    & Partial<Texts<"startedAt" | "completedAt">>

export type Anime_NakamaEntryLibraryData = Numbers<"unwatchedCount" | "mainFileCount">
export type Anime_EntryLibraryData = Anime_NakamaEntryLibraryData & { allFilesLocked: boolean; sharedPath: string }

export type Anime_EntryDownloadInfo = Flags<"canBatch" | "batchAll" | "hasInaccurateSchedule" | "rewatch"> & {
    absoluteOffset: number
    episodesToDownload?: { episodeNumber: number; aniDBEpisode: string; episode?: Anime_Episode }[]
}

export type Anime_LibraryCollectionEntry = {
    mediaId: number
    media?: AL_BaseAnime
    listData?: Anime_EntryListData
    libraryData?: Anime_EntryLibraryData
    nakamaLibraryData?: Anime_NakamaEntryLibraryData
}

export type Anime_Entry = Anime_LibraryCollectionEntry & Numbers<"anidbId" | "currentEpisodeCount"> & {
    downloadInfo?: Anime_EntryDownloadInfo
    episodes?: Anime_Episode[]
    nextEpisode?: Anime_Episode
    localFiles?: Anime_LocalFile[]
    fanartImage?: string
    _isNakamaEntry: boolean
}

export type Anime_LibraryCollectionList = {
    type?: AL_MediaListStatus
    status?: AL_MediaListStatus
    entries?: Anime_LibraryCollectionEntry[]
}

export type Anime_StreamCollection = {
    continueWatchingList?: Anime_Episode[]
    anime?: AL_BaseAnime[]
    listData?: Record<number, Anime_EntryListData>
}

export type Anime_LibraryCollection = {
    continueWatchingList?: Anime_Episode[]
    lists?: Anime_LibraryCollectionList[]
    unmatchedLocalFiles?: Anime_LocalFile[]
    ignoredLocalFiles?: Anime_LocalFile[]
    unmatchedGroups?: Anime_UnmatchedGroup[]
    unknownGroups?: Anime_UnknownGroup[]
    stats?: Numbers<"totalEntries" | "totalFiles" | "totalShows" | "totalMovies" | "totalSpecials"> & { totalSize: string }
    stream?: Anime_StreamCollection
}

// Playlists

export type Anime_WatchType = "localfile" | "debrid" | "torrent" | "nakama" | "online"
export type Anime_PlaylistEpisode = Flags<"isCompleted" | "isNakama"> & { episode?: Anime_Episode; watchType: Anime_WatchType }
export type Anime_Playlist = { dbId: number; name: string; episodes?: Anime_PlaylistEpisode[] }

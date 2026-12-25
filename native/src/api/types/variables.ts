import type {
    AL_BaseAnime, AL_FuzzyDateInput, AL_MediaFormat, AL_MediaListStatus, AL_MediaSeason, AL_MediaSort, AL_MediaStatus,
    Anime_AutoSelectProfile, Anime_LocalFile, Anime_Playlist, ChapterDownloader_DownloadID,
    Continuity_UpdateWatchHistoryItemOptions, HibikeTorrent_AnimeTorrent, HibikeTorrent_BatchEpisodeFiles,
    Manga_MangaSourceRefreshJob, Models_DebridSettings, Models_HomeItem, Models_MediaMetadataParent, Models_Settings,
    Models_Theme, Models_TorrentstreamSettings, Nakama_WatchPartySession, Onlinestream_VideoSource,
} from "./index"
import type { Flags, Numbers, Sorted, Texts } from "./base"

// Request bodies, named after the endpoint they belong to.

type OfMedia = { mediaId: number }
type AtProvider = OfMedia & { provider: string }
type ById = { id: string }
type ByPath = { path: string }

// AniList

type Search<Sort> = { page?: number; perPage?: number; search?: string; sort?: Sort[] }
type MediaSearch = Search<AL_MediaSort> & {
    status?: AL_MediaStatus[]
    format?: AL_MediaFormat
    genres?: string[]
    tags?: string[]
    averageScore_greater?: number
    isAdult?: boolean
    countryOfOrigin?: string
}

export type AnilistListAnime_Variables = MediaSearch & { season?: AL_MediaSeason; seasonYear?: number }
export type AnilistListManga_Variables = MediaSearch & { year?: number }
export type AnilistListRecentAiringAnime_Variables = Search<Sorted<"ID" | "MEDIA_ID" | "TIME" | "EPISODE">> & {
    airingAt_greater?: number
    airingAt_lesser?: number
    notYetAired?: boolean
}
export type EditAnilistListEntry_Variables = Partial<OfMedia & Numbers<"score" | "progress">> & {
    type: string
    status?: AL_MediaListStatus
    startedAt?: AL_FuzzyDateInput
    completedAt?: AL_FuzzyDateInput
}
export type DeleteAnilistListEntry_Variables = Partial<OfMedia & { type: string }>
export type Login_Variables = { token: string }

// Anime entries and local files

export type AddUnknownMedia_Variables = { mediaIds: number[] }
export type AnimeEntryBulkAction_Variables = OfMedia & { action: string }
export type AnimeEntryManualMatch_Variables = OfMedia & { paths: string[] }
export type FetchAnimeEntrySuggestions_Variables = { dir: string }
export type ToggleAnimeEntrySilenceStatus_Variables = OfMedia
export type UpdateAnimeEntryProgress_Variables = OfMedia & Numbers<"episodeNumber" | "totalEpisodes"> & { malId?: number }
export type UpdateAnimeEntryRepeat_Variables = OfMedia & { repeat: number }
export type UpdateContinuityWatchHistoryItem_Variables = { options: Continuity_UpdateWatchHistoryItemOptions }
export type SaveMediaMetadataParent_Variables = Pick<Models_MediaMetadataParent, "mediaId" | "parentId" | "specialOffset">
export type DeleteMediaMetadataParent_Variables = OfMedia

export type LocalFileBulkAction_Variables = { action: string }
export type UpdateLocalFileData_Variables = Pick<Anime_LocalFile, "path" | "metadata" | "locked" | "ignored" | "mediaId">
export type UpdateLocalFiles_Variables = { paths: string[]; action: string; mediaId?: number }
export type DeleteLocalFiles_Variables = { paths: string[] }
export type ScanLocalFiles_Variables = Flags<"enhanced" | "enhanceWithOfflineDatabase" | "skipLockedFiles" | "skipIgnoredFiles">
export type DirectorySelector_Variables = { input: string }
export type OpenInExplorer_Variables = ByPath
export type MobileStorageAccess_Variables = ByPath

type PlaylistContent = Required<Pick<Anime_Playlist, "name" | "episodes">>

export type CreatePlaylist_Variables = PlaylistContent
export type UpdatePlaylist_Variables = PlaylistContent & { dbId: number }
export type DeletePlaylist_Variables = { dbId: number }

// Playback

export type PlaybackPlayVideo_Variables = ByPath
export type DirectstreamPlayLocalFile_Variables = ByPath & { clientId: string }
export type NakamaPlayVideo_Variables = ByPath & OfMedia & Texts<"anidbEpisode" | "clientId"> & { forcePlaybackMethod?: string }
export type NakamaCreateWatchParty_Variables = Pick<Nakama_WatchPartySession, "settings">
export type NakamaJoinWatchParty_Variables = { clientId: string }
export type VideoCoreSaveScreenshot_Variables = Texts<"dir" | "filename">

export type DlnaCastLoad_Variables = Texts<"url" | "title" | "artworkUrl"> & { positionMs: number }
export type DlnaCastStart_Variables = DlnaCastLoad_Variables & { deviceId: string }
export type DlnaCastSwitchStream_Variables = { url: string }
export type DlnaCastControl_Variables = { action: string; value: number }
export type DlnaCastStop_Variables = { resume: boolean }

type StartStream = OfMedia & Texts<"aniDBEpisode" | "clientId"> & {
    episodeNumber: number
    autoSelect: boolean
    playbackType: "none" | "noneAndAwait" | "default" | "nativeplayer" | "externalPlayerLink"
    torrent?: HibikeTorrent_AnimeTorrent
    fileIndex?: number
    batchEpisodeFiles?: HibikeTorrent_BatchEpisodeFiles
}

export type TorrentstreamStartStream_Variables = StartStream & { preload?: boolean }
export type DebridStartStream_Variables = StartStream & { fileId: string }
export type DeleteTorrentstreamBatchHistory_Variables = OfMedia

export type GetOnlineStreamEpisodeSource_Variables = AtProvider & { episodeNumber: number; dubbed: boolean; refresh?: boolean }
export type OnlineStreamEmptyCache_Variables = OfMedia
export type OnlinestreamManualSearch_Variables = Texts<"provider" | "query"> & { dubbed: boolean }
export type OnlinestreamManualMapping_Variables = AtProvider & { animeId: string }
export type GetOnlinestreamMapping_Variables = AtProvider
export type RemoveOnlinestreamMapping_Variables = AtProvider

// Torrents

type Download = { destination: string; media?: AL_BaseAnime }

export type DownloadTorrentFile_Variables = Download & { clientId: string }
export type DebridAddTorrents_Variables = Download & { torrents: HibikeTorrent_AnimeTorrent[] }
export type TorrentClientDownload_Variables = DebridAddTorrents_Variables & {
    smartSelect: { enabled: boolean; missingEpisodeNumbers: number[] }
    deselect?: { enabled: boolean; indices: number[] }
}
export type TorrentClientAction_Variables = { action: string; value?: boolean }
    & Partial<Texts<"hash" | "dir" | "tracker" | "name" | "magnet"> & Numbers<"index" | "priority" | "downloadLimit" | "uploadLimit">>
export type SearchTorrent_Variables = { media?: AL_BaseAnime } & Partial<
    & Texts<"type" | "provider" | "query" | "resolution">
    & Numbers<"episodeNumber" | "absoluteOffset">
    & Flags<"batch" | "bestRelease">
>

// Manga

export type GetMangaEntryChapters_Variables = AtProvider
export type GetMangaEntryPages_Variables = AtProvider & { chapterId: string; doublePage: boolean }
export type UpdateMangaProgress_Variables = OfMedia & Numbers<"chapterNumber" | "totalChapters"> & { malId?: number; auto?: boolean }
export type StartMangaSourceRefresh_Variables = Pick<Manga_MangaSourceRefreshJob, "mode"> & { mediaIds?: number[] }
export type MangaManualSearch_Variables = Texts<"provider" | "query">
export type PreviewMangaMapping_Variables = Texts<"provider" | "mangaId">
export type MangaManualMapping_Variables = AtProvider & { mangaId: string }
export type GetMangaMapping_Variables = AtProvider
export type RemoveMangaMapping_Variables = AtProvider
export type DownloadMangaChapters_Variables = AtProvider & { chapterIds: string[]; startNow: boolean }
export type GetMangaDownloadData_Variables = OfMedia & { cached: boolean }
export type DeleteMangaDownloadedChapters_Variables = { downloadIds: ChapterDownloader_DownloadID[] }

// Saved on the phone

type SavedMedia = OfMedia & Texts<"title" | "coverUrl" | "bannerUrl">

export type MobileOfflineBatch_Variables = SavedMedia & Texts<"provider" | "quality" | "server"> & {
    dubbed: boolean
    episodes: ({ number: number } & Texts<"title" | "image" | "description">)[]
}
export type MobileOfflineDownload_Variables = SavedMedia
    & Texts<"key" | "url" | "type" | "quality" | "episode" | "episodeTitle" | "episodeImageUrl" | "episodeDescription">
    & {
        dubbed: boolean
        headers: Record<string, string>
        subtitles: NonNullable<Onlinestream_VideoSource["subtitles"]>
    }
export type MobileOfflineCacheManga_Variables = SavedMedia & Texts<"description" | "format"> & { genres: string[]; year: number }
export type MobileOfflineAction_Variables = ById & { action: string }
export type MobileOfflinePosition_Variables = ById & { positionMs: number }
export type MobileOfflineNetwork_Variables = Flags<"connected" | "metered">
export type MobileOfflineSettings_Variables = { wifiOnly: boolean }

// Extensions

export type FetchExternalExtensionData_Variables = { manifestUri: string }
export type InstallExternalExtension_Variables = { manifestUri: string }
export type InstallExternalExtensionRepository_Variables = { repositoryUri: string; install: boolean }
export type UninstallExternalExtension_Variables = ById
export type ReloadExternalExtension_Variables = ById
export type UpdateExtensionCode_Variables = ById & { payload: string }
export type SetExternalExtensionDisabled_Variables = ById & { disabled: boolean }
export type SaveExtensionUserConfig_Variables = ById & { version: number; values: Record<string, string> }
export type GrantPluginPermissions_Variables = ById & { clientId: string }
export type GetAllExtensions_Variables = { withUpdates: boolean }
export type SetPluginSettingsPinnedTrays_Variables = { pinnedTrayPluginIds: string[] }

export type CustomSourceListAnime_Variables = Texts<"provider" | "search"> & Numbers<"page" | "perPage">
export type CustomSourceListManga_Variables = CustomSourceListAnime_Variables

// Settings

export type SaveSettings_Variables = Required<
    Pick<Models_Settings, "library" | "mediaPlayer" | "torrent" | "anilist" | "discord" | "manga" | "notifications" | "nakama">
>
export type GettingStarted_Variables = SaveSettings_Variables
    & Flags<"enableTranscode" | "enableTorrentStreaming">
    & Texts<"debridProvider" | "debridApiKey">
export type PatchSetting_Variables = ByPath & { value: any }
export type SaveDebridSettings_Variables = { settings: Models_DebridSettings }
export type SaveTorrentstreamSettings_Variables = { settings: Models_TorrentstreamSettings }
export type SaveAutoSelectProfile_Variables = { profile?: Anime_AutoSelectProfile }
export type UpdateHomeItems_Variables = { items: Models_HomeItem[] }
export type UpdateTheme_Variables = { theme: Models_Theme }
export type RemoveFileCacheBucket_Variables = { bucket: string }
export type SaveIssueReport_Variables = { description: string } & Numbers<"viewportWidth" | "viewportHeight"> & {
    screenshots: (Texts<"data" | "pageUrl"> & Partial<Texts<"caption" | "timestamp">>)[]
}

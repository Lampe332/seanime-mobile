import type {
    AnilistAnime, PartialDate, AnilistFormat, ListStatus, AnilistSeason, AnilistSort, AnilistStatus,
    AutoSelectRules, LocalFile, AnimePlaylist, ChapterDownloadId,
    WatchPositionUpdate, TorrentResult, BatchEpisodeFiles,
    MangaSourceRefresh, DebridSettings, HomeItem, MetadataParent, AppSettings,
    ThemeSettings, TorrentStreamSettings, WatchParty, StreamVideo,
} from "./index"
import type { Flags, Numbers, Sorted, Texts } from "./base"

// Request bodies, named after the endpoint they belong to.

type OfMedia = { mediaId: number }
type AtProvider = OfMedia & { provider: string }
type ById = { id: string }
type ByPath = { path: string }

// AniList

type Search<Sort> = { page?: number; perPage?: number; search?: string; sort?: Sort[] }
type MediaSearch = Search<AnilistSort> & {
    status?: AnilistStatus[]
    format?: AnilistFormat
    genres?: string[]
    tags?: string[]
    averageScore_greater?: number
    isAdult?: boolean
    countryOfOrigin?: string
}

export type AnimeSearchInput = MediaSearch & { season?: AnilistSeason; seasonYear?: number }
export type MangaSearchInput = MediaSearch & { year?: number }
export type AiringAnimeInput = Search<Sorted<"ID" | "MEDIA_ID" | "TIME" | "EPISODE">> & {
    airingAt_greater?: number
    airingAt_lesser?: number
    notYetAired?: boolean
}
export type EditListEntryInput = Partial<OfMedia & Numbers<"score" | "progress">> & {
    type: string
    status?: ListStatus
    startedAt?: PartialDate
    completedAt?: PartialDate
}
export type RemoveFromListInput = Partial<OfMedia & { type: string }>
export type LoginInput = { token: string }

// Anime entries and local files

export type AddUnknownMediaInput = { mediaIds: number[] }
export type AnimeFilesActionInput = OfMedia & { action: string }
export type MatchFilesByHandInput = OfMedia & { paths: string[] }
export type AnimeSuggestionsInput = { dir: string }
export type ToggleAnimeSilencedInput = OfMedia
export type UpdateAnimeProgressInput = OfMedia & Numbers<"episodeNumber" | "totalEpisodes"> & { malId?: number }
export type UpdateAnimeRepeatInput = OfMedia & { repeat: number }
export type SaveWatchPositionInput = { options: WatchPositionUpdate }
export type SaveMetadataParentInput = Pick<MetadataParent, "mediaId" | "parentId" | "specialOffset">
export type DeleteMetadataParentInput = OfMedia

export type LocalFilesActionInput = { action: string }
export type EditLocalFileInput = Pick<LocalFile, "path" | "metadata" | "locked" | "ignored" | "mediaId">
export type EditLocalFilesInput = { paths: string[]; action: string; mediaId?: number }
export type DeleteLocalFilesInput = { paths: string[] }
export type ScanLibraryInput = Flags<"enhanced" | "enhanceWithOfflineDatabase" | "skipLockedFiles" | "skipIgnoredFiles">

type PlaylistContent = Required<Pick<AnimePlaylist, "name" | "episodes">>

export type CreatePlaylistInput = PlaylistContent
export type SavePlaylistInput = PlaylistContent & { dbId: number }
export type DeletePlaylistInput = { dbId: number }

// Playback

export type PlayLocalFileInput = ByPath & { clientId: string }
export type PlaySharedVideoInput = ByPath & OfMedia & Texts<"anidbEpisode" | "clientId"> & { forcePlaybackMethod?: string }
export type CreateWatchPartyInput = Pick<WatchParty, "settings">
export type JoinWatchPartyInput = { clientId: string }

type StartStream = OfMedia & Texts<"aniDBEpisode" | "clientId"> & {
    episodeNumber: number
    autoSelect: boolean
    playbackType: "none" | "noneAndAwait" | "default" | "nativeplayer" | "externalPlayerLink"
    torrent?: TorrentResult
    fileIndex?: number
    batchEpisodeFiles?: BatchEpisodeFiles
}

export type StartTorrentStreamInput = StartStream & { preload?: boolean }
export type StartDebridStreamInput = StartStream & { fileId: string }
export type ForgetBatchHistoryInput = OfMedia

/** What the user chose before; `audio` = the spellings of one language */
export type PreferredStream = { server?: string; quality?: string; audio?: string[] }
/** `acceptsPartial`: the first server with sources is enough; `prefer`: worth a short wait */
export type StreamEpisodeSourceInput = AtProvider & { episodeNumber: number; dubbed: boolean; refresh?: boolean; acceptsPartial?: boolean; prefer?: PreferredStream }
export type ClearStreamCacheInput = OfMedia
export type SearchStreamMatchInput = Texts<"provider" | "query"> & { dubbed: boolean }
export type SaveStreamMatchInput = AtProvider & { animeId: string }
export type StreamMatchInput = AtProvider
export type RemoveStreamMatchInput = AtProvider

// Torrents

type Download = { destination: string; media?: AnilistAnime }

export type AddDebridTorrentsInput = Download & { torrents: TorrentResult[] }
export type DownloadTorrentsInput = AddDebridTorrentsInput & {
    smartSelect: { enabled: boolean; missingEpisodeNumbers: number[] }
    deselect?: { enabled: boolean; indices: number[] }
}
export type TorrentActionInput = { action: string; value?: boolean }
    & Partial<Texts<"hash" | "dir" | "tracker" | "name" | "magnet"> & Numbers<"index" | "priority" | "downloadLimit" | "uploadLimit">>
export type TorrentSearchInput = { media?: AnilistAnime } & Partial<
    & Texts<"type" | "provider" | "query" | "resolution">
    & Numbers<"episodeNumber" | "absoluteOffset">
    & Flags<"batch" | "bestRelease">
>

// Manga

export type MangaChapterListInput = AtProvider
export type MangaPagesInput = AtProvider & { chapterId: string; doublePage: boolean }
export type UpdateMangaProgressInput = OfMedia & Numbers<"chapterNumber" | "totalChapters"> & { malId?: number; auto?: boolean }
export type StartMangaSourceRefreshInput = Pick<MangaSourceRefresh, "mode"> & { mediaIds?: number[] }
export type SearchMangaMatchInput = Texts<"provider" | "query">
export type PreviewMangaMatchInput = Texts<"provider" | "mangaId">
export type SaveMangaMatchInput = AtProvider & { mangaId: string }
export type MangaMatchInput = AtProvider
export type RemoveMangaMatchInput = AtProvider
export type DownloadChaptersInput = AtProvider & { chapterIds: string[]; startNow: boolean }
export type MangaDownloadDataInput = OfMedia & { cached: boolean }
export type DeleteDownloadedChaptersInput = { downloadIds: ChapterDownloadId[] }

// Saved on the phone

type SavedMedia = OfMedia & Texts<"title" | "coverUrl" | "bannerUrl">

export type OfflineBatchInput = SavedMedia & Texts<"provider" | "quality" | "server"> & {
    dubbed: boolean
    episodes: ({ number: number } & Texts<"title" | "image" | "description">)[]
}
/** One episode as OfflineBatchInput would queue it */
export type OfflinePreviewInput = OfMedia & Texts<"provider" | "server"> & { dubbed: boolean; episodeNumber: number }
export type OfflineDownloadInput = SavedMedia
    & Texts<"key" | "url" | "type" | "quality" | "episode" | "episodeTitle" | "episodeImageUrl" | "episodeDescription">
    & {
        dubbed: boolean
        headers: Record<string, string>
        subtitles: NonNullable<StreamVideo["subtitles"]>
        /** where the address came from: asked for a new one once it has run out */
        provider?: string
        server?: string
    }
/** One saved episode (`id`) or several at once (`ids`) */
export type OfflineActionInput = { id?: string; ids?: string[]; action: string }
export type SaveOfflinePositionInput = ById & { positionMs: number }
export type MobileOfflineNetworkInput = Flags<"connected" | "metered">
export type SaveOfflineSettingsInput = { wifiOnly: boolean }

// Extensions

export type ExtensionManifestInput = { manifestUri: string }
export type InstallExtensionInput = { manifestUri: string }
export type InstallRepositoryInput = { repositoryUri: string; install: boolean }
export type UninstallExtensionInput = ById
export type ReloadExtensionInput = ById
export type UpdateExtensionCodeInput = ById & { payload: string }
export type SetExtensionDisabledInput = ById & { disabled: boolean }
export type SaveExtensionUserConfigInput = ById & { version: number; values: Record<string, string> }
export type AllowPluginPermissionsInput = ById & { clientId: string }
export type InstalledExtensionsInput = { withUpdates: boolean }
export type SetPinnedTraysInput = { pinnedTrayPluginIds: string[] }

export type CustomSourceAnimeInput = Texts<"provider" | "search"> & Numbers<"page" | "perPage">
export type CustomSourceMangaInput = CustomSourceAnimeInput

// Settings

export type SaveSettingsInput = Required<
    Pick<AppSettings, "library" | "mediaPlayer" | "torrent" | "anilist" | "discord" | "manga" | "notifications" | "nakama">
>
export type FinishSetupInput = SaveSettingsInput
    & Flags<"enableTranscode" | "enableTorrentStreaming">
    & Texts<"debridProvider" | "debridApiKey">
export type PatchSettingInput = ByPath & { value: any }
export type SaveDebridSettingsInput = { settings: DebridSettings }
export type SaveTorrentStreamSettingsInput = { settings: TorrentStreamSettings }
export type SaveAutoSelectProfileInput = { profile?: AutoSelectRules }
export type SaveHomeItemsInput = { items: HomeItem[] }
export type SaveThemeSettingsInput = { theme: ThemeSettings }
export type RemoveFileCacheBucketInput = { bucket: string }

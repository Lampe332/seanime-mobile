import type { Flags, Numbers, Row, Texts } from "./base"

type Library =
    & Texts<
        | "libraryPath" | "torrentProvider" | "autoSelectTorrentProvider" | "dohProvider" | "scannerMatchingAlgorithm"
        | "scannerConfig" | "updateChannel" | "defaultPlaybackSource"
    >
    & Flags<
        | "autoUpdateProgress" | "disableUpdateCheck" | "autoScan" | "enableOnlinestream" | "includeOnlineStreamingInLibrary"
        | "disableAnimeCardTrailers" | "enableManga" | "openTorrentClientOnStart" | "openWebURLOnStart" | "refreshLibraryOnStart"
        | "autoPlayNextEpisode" | "enableWatchContinuity" | "autoSyncOfflineLocalData" | "autoSyncToLocalAccount"
        | "autoSaveCurrentMediaOffline" | "useFallbackMetadataProvider" | "scannerUseLegacyMatching"
        | "enableExtensionSecureMode" | "showTorrentAvailability"
    >
    & { libraryPaths: string[]; scannerMatchingThreshold: number }

type MediaPlayer =
    & Texts<
        | "defaultPlayer" | "host" | "screenshotDir" | "vlcUsername" | "vlcPassword" | "vlcPath" | "mpcPath"
        | "mpvSocket" | "mpvPath" | "mpvArgs" | "iinaSocket" | "iinaPath" | "iinaArgs"
        | "vcTranslateTargetLanguage" | "vcTranslateProvider" | "vcTranslateApiKey" | "vcTranslateBaseUrl" | "vcTranslateModel"
    >
    & Numbers<"vlcPort" | "mpcPort">
    & Flags<"vcTranslate" | "mpvPrismLogging" | "mpvPrismEnabled">

type Torrent =
    & Texts<
        | "defaultTorrentClient" | "qbittorrentPath" | "qbittorrentHost" | "qbittorrentUsername" | "qbittorrentPassword"
        | "qbittorrentTags" | "qbittorrentCategory" | "transmissionPath" | "transmissionHost" | "transmissionUsername"
        | "transmissionPassword"
    >
    & Numbers<
        | "qbittorrentPort" | "transmissionPort" | "seanimePort" | "seanimeMaxConnections" | "seanimeDownloadLimit"
        | "seanimeUploadLimit" | "seanimeMaxActiveDownloads"
    >
    & Flags<"showActiveTorrentCount" | "hideTorrentList">

export type Models_Settings = Row<{
    library?: Library
    mediaPlayer?: MediaPlayer
    torrent?: Torrent
    manga?: Texts<"defaultMangaProvider" | "mangaLocalSourceDirectory"> & Flags<"mangaAutoUpdateProgress">
    anilist?: Flags<"hideAudienceScore" | "enableAdultContent" | "blurAdultContent" | "disableCacheLayer">
    listSync?: { automatic: boolean; origin: string }
    autoDownloader?: { provider: string; interval: number }
        & Flags<"enabled" | "downloadAutomatically" | "enableEnhancedQueries" | "enableSeasonCheck" | "useDebrid">
    discord?: Flags<
        | "enableRichPresence" | "enableAnimeRichPresence" | "enableMangaRichPresence" | "richPresenceUseMediaTitleStatus"
        | "richPresenceHideSeanimeRepositoryButton" | "richPresenceShowAniListMediaButton" | "richPresenceShowAniListProfileButton"
    >
    notifications?: Flags<"disableNotifications" | "disableAutoDownloaderNotifications" | "disableAutoScannerNotifications">
    nakama?: Texts<"username" | "hostPassword" | "remoteServerURL" | "remoteServerPassword">
        & Flags<"enabled" | "isHost" | "includeNakamaAnimeLibrary" | "hostShareLocalAnimeLibrary" | "hostEnablePortForwarding">
        & { hostUnsharedAnimeIds: number[] }
}>

export type Models_DebridSettings = Row<
    & Texts<"provider" | "apiKey" | "streamPreferredResolution">
    & Flags<"enabled" | "includeDebridStreamInLibrary" | "streamAutoSelect">
>

export type Models_TorrentstreamSettings = Row<
    & Texts<"preferredResolution" | "downloadDir" | "torrentClientHost" | "streamingServerHost" | "streamUrlAddress">
    & Numbers<"torrentClientPort" | "streamingServerPort">
    & Flags<
        | "enabled" | "autoSelect" | "disableIPV6" | "addToLibrary" | "includeInLibrary" | "slowSeeding"
        | "preloadNextStream" | "disableAcceleratedStartup"
    >
>

export type Models_Theme = Row<
    & Texts<
        | "backgroundColor" | "accentColor" | "sidebarBackgroundColor" | "animeEntryScreenLayout" | "customCSS" | "mobileCustomCSS"
        | "libraryScreenBannerType" | "libraryScreenCustomBannerImage" | "libraryScreenCustomBannerPosition"
        | "libraryScreenCustomBackgroundImage" | "libraryScreenCustomBackgroundBlur"
        | "mediaPageBannerType" | "mediaPageBannerSize" | "mediaPageBannerInfoBoxSize"
        | "continueWatchingDefaultSorting" | "animeLibraryCollectionDefaultSorting" | "mangaLibraryCollectionDefaultSorting"
    >
    & Numbers<"libraryScreenCustomBackgroundOpacity" | "libraryScreenCustomBannerOpacity">
    & Flags<
        | "enableColorSettings" | "expandSidebarOnHover" | "hideTopNavbar" | "disableSidebarTransparency" | "enableBlurringEffects"
        | "enableMediaCardBlurredBackground" | "enableMediaPageBlurredBackground" | "disableLibraryScreenGenreSelector"
        | "smallerEpisodeCarouselSize" | "useLegacyEpisodeCard" | "disableCarouselAutoScroll" | "showEpisodeCardAnimeInfo"
        | "showAnimeUnwatchedCount" | "showMangaUnreadCount" | "hideEpisodeCardDescription" | "hideDownloadedEpisodeCardFilename"
        | "hideAnimeSpoilers" | "hideAnimeSpoilerThumbnails" | "hideAnimeSpoilerTitles" | "hideAnimeSpoilerDescriptions"
        | "hideAnimeSpoilerSkipNextEpisode" | "groupSeriesInLists"
    >
    & { unpinnedMenuItems: string[]; homeItems?: string[] }
>

export type Models_HomeItem = Texts<"id" | "type"> & { schemaVersion: number; options?: any }
export type Models_MediaMetadataParent = Row<Numbers<"mediaId" | "parentId" | "specialOffset">>

import type { Flags, Row, Texts } from "./base"
import type { Models_DebridSettings, Models_Settings, Models_Theme, Models_TorrentstreamSettings } from "./settings"

export type INTERNAL_FeatureKey =
    | "ManageOfflineMode" | "ViewSettings" | "UpdateSettings" | "ViewLogs" | "ViewAccount" | "ManageAccount" | "ManageLists"
    | "ManagePlaylist" | "ManageLocalAnimeLibrary" | "RefreshMetadata" | "ManageMangaDownloads" | "ManageMangaSource"
    | "WatchingLocalAnime" | "TorrentStreaming" | "DebridStreaming" | "OnlineStreaming" | "Transcode" | "Reading"
    | "ViewAutoDownloader" | "ManageAutoDownloader" | "ViewScanSummaries" | "ViewExtensions" | "ManageExtensions"
    | "ManageHomeScreen" | "OpenInExplorer" | "PluginTray" | "ManageNakama" | "ManageDebrid" | "Proxy" | "PushRequests"

export type User = {
    token: string
    isSimulated: boolean
    viewer?: {
        name: string
        avatar?: Partial<Texts<"large" | "medium">>
        bannerImage?: string
        isBlocked?: boolean
        options?: Partial<Flags<"airingNotifications" | "displayAdultContent">> & { profileColor?: string }
    }
}

export type Status =
    & Texts<
        | "os" | "version" | "versionName" | "dataDir" | "anilistClientId"
        | "clientDevice" | "clientPlatform" | "clientUserAgent"
    >
    & Flags<"isOffline" | "updating" | "serverReady" | "serverHasPassword" | "contentLocked">
    & {
        user?: User
        settings?: Models_Settings
        themeSettings?: Models_Theme
        torrentstreamSettings?: Models_TorrentstreamSettings
        debridSettings?: Models_DebridSettings
        mediastreamSettings?: Row<
            & Texts<
                | "transcodeHwAccel" | "transcodeHwAccelCustomSettings" | "transcodePreset" | "preTranscodeLibraryDir"
                | "ffmpegPath" | "ffprobePath"
            >
            & Flags<"transcodeEnabled" | "disableAutoSwitchToDirectPlay" | "directPlayOnly" | "preTranscodeEnabled">
            & { transcodeThreads: number }
        >
        featureFlags?: {}
        disabledFeatures?: INTERNAL_FeatureKey[]
    }

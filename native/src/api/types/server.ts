import type { Flags, Row, Texts } from "./base"
import type { DebridSettings, AppSettings, ThemeSettings, TorrentStreamSettings } from "./settings"

export type FeatureKey =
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
        settings?: AppSettings
        themeSettings?: ThemeSettings
        torrentstreamSettings?: TorrentStreamSettings
        debridSettings?: DebridSettings
        mediastreamSettings?: Row<
            & Texts<
                | "transcodeHwAccel" | "transcodeHwAccelCustomSettings" | "transcodePreset" | "preTranscodeLibraryDir"
                | "ffmpegPath" | "ffprobePath"
            >
            & Flags<"transcodeEnabled" | "disableAutoSwitchToDirectPlay" | "directPlayOnly" | "preTranscodeEnabled">
            & { transcodeThreads: number }
        >
        featureFlags?: {}
        disabledFeatures?: FeatureKey[]
    }

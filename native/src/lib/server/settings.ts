import type { GettingStarted_Variables } from "@/api/generated/endpoint.types"
import pick from "lodash/pick"
import { z } from "zod"

export const enum TORRENT_PROVIDER {
    NONE = "none",
}

export const enum DEBRID_SERVICE {
    TORBOX = "torbox",
}

const text = (initial = "") => z.string().default(initial)
const flag = (initial = false) => z.boolean().default(initial)
const amount = (initial: number) => z.number().default(initial)

/** What the first start may ask for; every field but the players' addresses has a default */
export const gettingStartedSchema = z.object({
    libraryPath: text(),
    torrentProvider: text(),
    nakamaUsername: text(),
    enableManga: flag(true),
    enableOnlinestream: flag(),
    enableWatchContinuity: flag(),
    enableRichPresence: flag(),
    enableAdultContent: flag(),
    enableTorrentStreaming: flag(),
    enableTranscode: flag(),

    defaultPlayer: z.string(),
    mediaPlayerHost: z.string(),
    vlcPort: z.number(),
    vlcUsername: text(),
    vlcPassword: text(),
    vlcPath: text(),
    mpcPort: z.number(),
    mpcPath: text(),
    mpvSocket: text(),
    mpvPath: text(),
    mpvPrismLogging: flag(),
    mpvPrismEnabled: flag(),
    iinaSocket: text(),
    iinaPath: text(),
    screenshotDir: text(),

    defaultTorrentClient: text("qbittorrent"),
    qbittorrentPath: text(),
    qbittorrentHost: text(),
    qbittorrentPort: z.number(),
    qbittorrentUsername: text(),
    qbittorrentPassword: text(),
    transmissionPath: text(),
    transmissionHost: text(),
    transmissionPort: amount(9091),
    transmissionUsername: text(),
    transmissionPassword: text(),
    seanimePort: amount(50007),
    seanimeMaxConnections: amount(50),
    seanimeDownloadLimit: amount(0),
    seanimeUploadLimit: amount(0),
    seanimeMaxActiveDownloads: amount(3),

    debridProvider: text("none"),
    debridApiKey: text(),
})

/** The complete settings a new installation saves, from the first start's answers */
export function getDefaultSettings(data: z.infer<typeof gettingStartedSchema>): GettingStarted_Variables {
    return {
        ...pick(data, ["enableTorrentStreaming", "enableTranscode", "debridProvider", "debridApiKey"]),
        library: {
            ...pick(data, ["libraryPath", "enableManga", "enableOnlinestream", "enableWatchContinuity"]),
            torrentProvider: data.torrentProvider ?? "",
            autoSelectTorrentProvider: "",
            autoUpdateProgress: true,
            disableUpdateCheck: false,
            autoScan: false,
            disableAnimeCardTrailers: false,
            dohProvider: "",
            openTorrentClientOnStart: false,
            openWebURLOnStart: false,
            refreshLibraryOnStart: false,
            autoPlayNextEpisode: false,
            libraryPaths: [],
            autoSyncOfflineLocalData: false,
            includeOnlineStreamingInLibrary: false,
            scannerMatchingThreshold: 0,
            scannerMatchingAlgorithm: "",
            autoSyncToLocalAccount: false,
            autoSaveCurrentMediaOffline: false,
            useFallbackMetadataProvider: false,
            scannerUseLegacyMatching: false,
            scannerConfig: "",
            updateChannel: "github",
            enableExtensionSecureMode: false,
            defaultPlaybackSource: "",
            showTorrentAvailability: false,
        },
        mediaPlayer: {
            ...pick(data, ["defaultPlayer", "vlcPort", "vlcPassword", "mpcPort"]),
            host: data.mediaPlayerHost,
            vlcUsername: data.vlcUsername ?? "",
            vlcPath: data.vlcPath ?? "",
            mpcPath: data.mpcPath ?? "",
            mpvSocket: data.mpvSocket ?? "",
            mpvPath: data.mpvPath ?? "",
            mpvArgs: "",
            mpvPrismLogging: data.mpvPrismLogging ?? false,
            mpvPrismEnabled: data.mpvPrismEnabled ?? false,
            iinaSocket: data.iinaSocket ?? "",
            iinaPath: data.iinaPath ?? "",
            iinaArgs: "",
            vcTranslate: false,
            vcTranslateApiKey: "",
            vcTranslateProvider: "",
            vcTranslateTargetLanguage: "",
            vcTranslateBaseUrl: "",
            vcTranslateModel: "",
            screenshotDir: data.screenshotDir ?? "",
        },
        torrent: {
            ...pick(data, [
                "defaultTorrentClient",
                "qbittorrentPath", "qbittorrentHost", "qbittorrentPort", "qbittorrentUsername", "qbittorrentPassword",
                "transmissionPath", "transmissionHost", "transmissionPort", "transmissionUsername", "transmissionPassword",
                "seanimePort", "seanimeMaxConnections", "seanimeDownloadLimit", "seanimeUploadLimit", "seanimeMaxActiveDownloads",
            ]),
            qbittorrentTags: "",
            qbittorrentCategory: "",
            showActiveTorrentCount: false,
            hideTorrentList: false,
        },
        manga: {
            defaultMangaProvider: "",
            // new installations save reading progress like watching progress; who turned it off keeps that
            mangaAutoUpdateProgress: true,
            mangaLocalSourceDirectory: "",
        },
        anilist: {
            enableAdultContent: data.enableAdultContent,
            hideAudienceScore: false,
            blurAdultContent: false,
            disableCacheLayer: false,
        },
        discord: {
            enableRichPresence: data.enableRichPresence,
            enableAnimeRichPresence: true,
            enableMangaRichPresence: true,
            richPresenceHideSeanimeRepositoryButton: false,
            richPresenceShowAniListMediaButton: false,
            richPresenceShowAniListProfileButton: false,
            richPresenceUseMediaTitleStatus: true,
        },
        notifications: {
            disableNotifications: false,
            disableAutoDownloaderNotifications: false,
            disableAutoScannerNotifications: false,
        },
        nakama: {
            username: data.nakamaUsername,
            enabled: false,
            isHost: false,
            hostPassword: "",
            remoteServerURL: "",
            remoteServerPassword: "",
            hostShareLocalAnimeLibrary: false,
            includeNakamaAnimeLibrary: false,
            hostUnsharedAnimeIds: [],
            hostEnablePortForwarding: false,
        },
    }
}

export function getDefaultMpvSocket(os: string): string {
    return os === "windows" ? "\\\\.\\pipe\\mpv_ipc" : "/tmp/mpv_socket"
}

export function getDefaultIinaSocket(_os: string): string {
    return "/tmp/iina_socket"
}

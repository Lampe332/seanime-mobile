// geschrieben nach: Plan „Eigener Kern" §5.2/§5.3 (eine Naht in buildSeaQuery, Kern ohne Oberfläche)

/*
 * The app's own core: everything the screens ask for is answered here, on the device
 * (docs/EIGENER-KERN.md). Two rules hold for everything in this folder:
 *
 * - The core knows no screen: no React, no component, nothing of the app outside this folder. It runs in the logic tests
 *   without a device (core.test.ts keeps that true).
 * - The screens know only what this file exports, never what lies behind it.
 */

import { type CoreEnvironment, type CoreRequest, type CoreRoute, matchCoreRoute } from "./registry"

// The core itself
export { CORE_ROUTES, type CoreEnvironment, type CoreRoute } from "./registry"
export { CoreError } from "./errors"
export { emitCoreEvent, onCoreEvent, type CoreEvent, type CoreEventType } from "./events"
export { createBlockingWatch, LONGEST_PIECE_MS, type BlockingWatch, type PieceWhere } from "./blocking"
export { openCoreDatabase, type CoreDatabase, type LineWait } from "./database/database"
export type { SqlDriver } from "./database/migrations"

// Settings, moving in, backup
export { APPEARANCE_FIRST_START, APPEARANCE_SHAPE, SETTINGS_SHAPE } from "./settings/shape"
export { ACCOUNT_TOKEN_SECRET, moveFromServer, moveFromServerOnce, moveSummary, type OldData, type SecretStore } from "./move/move"
export { backupFileName, backupSummary, makeBackup, readBackup, restoreBackup, type BackupFile, type BackupSummary, type RestoreMode } from "./backup/backup"

// Lists
export { ANILIST_URL } from "./anilist/client"
export { watchAnilistState } from "./anilist/cache-only"
export { waitingChangesOfAnilistAccount } from "./anilist/change-queue"
export { anilistSyncState, sendWaitingChanges } from "./anilist/send-changes"

// Extensions
export { deviceSandboxEngine, type SandboxNativeModule } from "./extensions/sandbox/device-engine"
export type { SandboxEngine } from "./extensions/sandbox/sandbox"
export { piecesOverLimit, runSandboxSelfTest, type SelfTestPiece } from "./extensions/sandbox/selftest"
export { openExtensionSandbox, type HelperFetch } from "./extensions/helpers/helpers"
export type { HiddenBrowser, HiddenPage } from "./extensions/browser/browser"
export { createExtensionBrowser, type CloudflareEvent, type ExtensionBrowser } from "./extensions/browser/cloudflare"
export { openExtensionSandboxes } from "./extensions/manage/manage"
export { placeWithWaits, type ExtensionPlace } from "./extensions/manage/installed"

// Library and playing
export type { LocalFolderEntry, LocalFolders } from "./library/scan"
export { hearPlayer, playingOf, type PlayerMessage } from "./playback/playback"
export { hearPlaylist, playlistHearsPlayer, type PlaylistMessage } from "./playback/playlists"

// Downloads
export { continuedRequest, rangeOutcome, readLoaderEvent, readLoaderStatus, type LoaderEvent, type LoaderRequest, type NativeLoader } from "./download/loader"
export type { OfflineDevice, OfflineNetwork } from "./offline/types"
export { offlineArtworkAddress, offlineFileAddress, repeatOldEpisodes } from "./offline/service"
export { OLD_OFFLINE_FOLDER } from "./offline/legacy"
export { folderName as mangaFolderName, repeatOldChapters } from "./manga/downloads"
export { OLD_MANGA_FOLDER } from "./manga/legacy"

// Torrents
export type { TorrentDevice, TorrentSessionSettings } from "./torrent/device"
export { runningTorrentStream, torrentHearsPlayer } from "./torrent/torrent"
export { resumeClientAtStart } from "./torrent/client"
export { chooseTorrent, type AutoSelectProfile, type FoundTorrent } from "./torrent/autoselect"

// Other devices
export { forward as castForward, forwardClose as castForwardClose, kindOf as castKindOf, searchRenderers, soap as castSoap, type CastOutlet, type CastSearcher } from "./cast/cast"
export { SSDP_HOST, SSDP_PORT } from "./cast/upnp"
export { askNakamaStatus, nakamaAtStart, type NakamaSocket } from "./nakama/guest"

/**
 * The core's answer to a request, or null when the core has no code for the interface (the request then fails at once,
 * the app runs without its server). The returned function gives what the server put under "data", or throws.
 */
export function coreAnswerFor(
    method: string,
    endpoint: string,
    routes?: CoreRoute[],
): ((request: Pick<CoreRequest, "query" | "body">, environment: CoreEnvironment) => Promise<unknown>) | null {
    const match = matchCoreRoute(method, endpoint, routes)
    if (!match) return null
    // a hook that put its query into the address ("…/marketplace?marketplace=…") passes no query of its own
    const search = endpoint.split("#")[0].split("?")[1]
    const fromAddress = search ? Object.fromEntries(new URLSearchParams(search)) : undefined
    return (request, environment) => match.route.answer({ ...request, query: request.query ?? fromAddress, path: match.path }, environment)
}

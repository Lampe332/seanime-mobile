// geschrieben nach: Plan „Eigener Kern" §5.2/§5.3 (eine Naht in buildSeaQuery, Kern ohne Oberfläche)

/*
 * The app's own core: what the Go server does today, written anew in TypeScript, moved over area by area
 * (docs/EIGENER-KERN.md). Two rules hold for everything in this folder:
 *
 * - The core knows no screen: no React, no component, nothing of the app outside this folder. It runs in the logic tests
 *   without a device (core-boundary.test.ts keeps that true).
 * - The screens know only what this file exports, never what lies behind it.
 */

import { type CoreEnvironment, type CoreRequest, type CoreRoute, matchCoreRoute } from "./registry"

export { type LineWait, openCoreDatabase } from "./database/database"
export type { CoreDatabase } from "./database/database"
export type { SqlDriver } from "./database/migrations"
export { LONGEST_PIECE_MS, createBlockingWatch, type PieceWhere } from "./blocking"
export type { BlockingWatch } from "./blocking"
export type { LocalFolderEntry, LocalFolders } from "./library/scan"
export { ANILIST_URL } from "./anilist/client"
export { anilistSyncState, sendWaitingChanges, waitingChangesOfAnilistAccount } from "./anilist/changes"
export { backupFileName, backupSummary, makeBackup, readBackup, restoreBackup } from "./backup/backup"
export type { BackupFile, BackupSummary, RestoreMode } from "./backup/backup"
export { watchAnilistState } from "./anilist/cache-only"
export { CoreError } from "./errors"
export { deviceSandboxEngine } from "./extensions/sandbox/device-engine"
export type { SandboxNativeModule } from "./extensions/sandbox/device-engine"
export type { SandboxEngine } from "./extensions/sandbox/sandbox"
export { piecesOverLimit, runSandboxSelfTest } from "./extensions/sandbox/selftest"
export { openExtensionSandbox } from "./extensions/helpers/helpers"
export type { HelperFetch } from "./extensions/helpers/helpers"
export type { SelfTestPiece } from "./extensions/sandbox/selftest"
export type { HiddenBrowser, HiddenPage } from "./extensions/browser/browser"
export { createExtensionBrowser } from "./extensions/browser/cloudflare"
export type { CloudflareEvent, ExtensionBrowser } from "./extensions/browser/cloudflare"
export { CORE_EVENT_TYPES, emitCoreEvent, onCoreEvent } from "./events"
export type { CoreEvent, CoreEventType } from "./events"
export { ACCOUNT_TOKEN_SECRET, moveFromServer, moveFromServerOnce, moveSummary } from "./move/move"
export type { OldData, SecretStore } from "./move/move"
export type { CoreEnvironment, CoreRoute } from "./registry"
export { CORE_ROUTES } from "./registry"
export { openExtensionSandboxes } from "./extensions/manage/manage"
export { placeWithWaits } from "./extensions/manage/installed"
export type { ExtensionPlace } from "./extensions/manage/installed"
export { continuedRequest, rangeOutcome, readLoaderEvent, readLoaderStatus } from "./download/loader"
export type { LoaderEvent, LoaderRequest, NativeLoader } from "./download/loader"
export { offlineArtworkAddress, offlineFileAddress, repeatOldEpisodes } from "./offline/offline"
export { folderName as mangaFolderName, repeatOldChapters } from "./manga/downloads"
export { OLD_MANGA_FOLDER } from "./manga/legacy"
export { OLD_OFFLINE_FOLDER } from "./offline/legacy"
export { hearPlayer, playingOf } from "./playback/playback"
export { hearPlaylist, playlistHearsPlayer, type PlaylistMessage } from "./playback/playlists"
export type { PlayerMessage } from "./playback/playback"
export type { OfflineDevice, OfflineNetwork } from "./offline/offline"
export { runningTorrentStream, torrentHearsPlayer } from "./torrent/torrent"
export { resumeClientAtStart } from "./torrent/client"
export { chooseTorrent } from "./torrent/autoselect"
export type { AutoSelectProfile, FoundTorrent } from "./torrent/autoselect"
export type { TorrentDevice, TorrentSessionSettings } from "./torrent/torrent"
export { forward as castForward, forwardClose as castForwardClose, kindOf as castKindOf, searchRenderers, soap as castSoap } from "./cast/cast"
export type { CastOutlet, CastSearcher } from "./cast/cast"
export { SSDP_HOST, SSDP_PORT } from "./cast/upnp"
export { askNakamaStatus, nakamaAtStart } from "./nakama/guest"
export type { NakamaSocket } from "./nakama/guest"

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
export { APPEARANCE_FIRST_START, APPEARANCE_SHAPE, SETTINGS_SHAPE } from "./settings/shape"

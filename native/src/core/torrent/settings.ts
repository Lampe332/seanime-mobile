// geschrieben nach: App-Typen TorrentStreamSettings und BatchHistory (src/api/generated), docs/EIGENER-KERN.md §4q; kein Server-Quelltext

import { eq } from "drizzle-orm"
import { inOrder } from "../database/database"
import { settingsSections, torrentKept } from "../database/schema"
import { CoreError } from "../errors"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { isRecord, type Json, recordOf, whole } from "../values"
import type { TorrentDevice, TorrentLimits, TorrentSessionSettings } from "./device"

export async function deviceOf(environment: CoreEnvironment): Promise<TorrentDevice> {
    if (!environment.torrent) throw new CoreError("torrents are not available here")
    const device = await environment.torrent()
    await applySavedLimits(device, environment)
    return device
}

export const SETTINGS_KEY = "settings"
export const batchKey = (mediaId: number) => `batch:${mediaId}`

export async function kept(environment: CoreEnvironment, key: string): Promise<Json | null> {
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select({ content: torrentKept.content }).from(torrentKept).where(eq(torrentKept.key, key)))
    return rows.length > 0 ? rows[0].content : null
}

export async function keep(environment: CoreEnvironment, key: string, content: Json | null): Promise<void> {
    const database = await environment.database()
    if (content === null) {
        await inOrder(database, () => database.delete(torrentKept).where(eq(torrentKept.key, key)))
        return
    }
    const values = { key, content, changedAt: environment.now() }
    await inOrder(database, () => database.insert(torrentKept).values(values).onConflictDoUpdate({ target: torrentKept.key, set: values }))
}

/** The settings as the screens know them (`TorrentStreamSettings`), before the user saved any */
const TORRENT_SETTINGS: Json = {
    enabled: false, autoSelect: true, preferredResolution: "", disableIPV6: false, downloadDir: "", addToLibrary: false,
    torrentClientHost: "", torrentClientPort: 0, streamingServerHost: "", streamingServerPort: 0, includeInLibrary: false,
    streamUrlAddress: "", slowSeeding: false, preloadNextStream: false, disableAcceleratedStartup: false,
    // the app's own, not a field of the server's row: a complete download is paused instead of shared on
    stopSeedingWhenFinished: false,
}

/** PATCH /api/v1/torrentstream/settings with the area on: kept by the core → the saved settings */
export async function saveTorrentSettings(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    const wanted = recordOf(request.body).settings
    if (!isRecord(wanted)) throw new CoreError("settings must be an object", 400)
    const before = await kept(environment, SETTINGS_KEY)
    const now = new Date(environment.now()).toISOString()
    const saved: Json = { id: 1, createdAt: typeof before?.createdAt === "string" ? before.createdAt : now, updatedAt: now }
    // a field of another kind than the screens send keeps what it was
    for (const [name, standard] of Object.entries(TORRENT_SETTINGS)) saved[name] = typeof wanted[name] === typeof standard ? wanted[name] : before?.[name] ?? standard
    await keep(environment, SETTINGS_KEY, saved)
    return saved
}

/**
 * The saved settings the device's session can use: `downloadDir` (an absolute path or a file:// address) as the place
 * of a stream's files, `torrentClientPort` (1–65535) as the port it listens on. The others have no counterpart in the
 * module (yet) and only stay saved.
 */
export function sessionSettingsOf(settings: Json | null): TorrentSessionSettings {
    const folder = typeof settings?.downloadDir === "string" ? settings.downloadDir.trim() : ""
    const port = settings?.torrentClientPort
    return {
        downloadDir: /^(\/|file:\/\/\/)/.test(folder) ? folder : "",
        listenPort: typeof port === "number" && Number.isInteger(port) && port > 0 && port <= 65535 ? port : 0,
    }
}

/** How many downloads run at once before the user chose (the settings' own start value, and the screen's) */
const ACTIVE_DOWNLOADS = 3
/** The most a limit can be: 1 GiB per second, far above any line and well inside the module's whole numbers */
const LIMIT_MOST_KB = 1024 * 1024

/**
 * the limits the session gets, from the settings' section `torrent` (`seanimeDownloadLimit` and
 * `seanimeUploadLimit` in KiB per second as the screen shows them, 0: none; `seanimeMaxActiveDownloads`) and the
 * torrent stream row (`stopSeedingWhenFinished`). Anything that is no such number counts as not set.
 */
export function limitsOf(section: Json | null, settings: Json | null): TorrentLimits {
    const kb = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), LIMIT_MOST_KB) * 1024 : 0)
    const active = section?.seanimeMaxActiveDownloads
    return {
        downloadLimit: kb(section?.seanimeDownloadLimit),
        uploadLimit: kb(section?.seanimeUploadLimit),
        activeDownloads: typeof active === "number" && Number.isInteger(active) && active >= 1 ? Math.min(active, 100) : ACTIVE_DOWNLOADS,
        stopWhenFinished: settings?.stopSeedingWhenFinished === true,
    }
}

/** Every use of the session passes here (deviceOf), so a change of the settings reaches a running session with the next request */
async function applySavedLimits(device: TorrentDevice, environment: CoreEnvironment): Promise<void> {
    if (!device.useLimits || !environment.database) return
    try {
        const database = await environment.database()
        const rows = await inOrder(database, () => database.select({ content: settingsSections.content }).from(settingsSections).where(eq(settingsSections.section, "torrent")))
        const section = rows.length > 0 && isRecord(rows[0].content) ? rows[0].content : null
        await device.useLimits(limitsOf(section, await kept(environment, SETTINGS_KEY)))
    }
    catch {
        // settings that cannot be read: the session keeps the limits it has
    }
}

export async function applySavedSettings(device: TorrentDevice, environment: CoreEnvironment): Promise<void> {
    device.useSettings?.(sessionSettingsOf(await kept(environment, SETTINGS_KEY)))
}

/** The status with the core's torrent settings in it, once the user saved some with the area on */
export async function withTorrentSettings(status: unknown, environment: CoreEnvironment): Promise<unknown> {
    if (!isRecord(status)) return status
    const own = await kept(environment, SETTINGS_KEY)
    return own ? { ...status, torrentstreamSettings: own } : status
}

/** POST /api/v1/torrentstream/batch-history: the batch an episode of this anime was last streamed from */
export async function torrentBatchHistory(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    const mediaId = whole(recordOf(request.body).mediaId)
    return (mediaId ? await kept(environment, batchKey(mediaId)) : null) ?? { torrent: null, metadata: null, batchEpisodeFiles: null }
}

/** POST /api/v1/torrentstream/batch-history/delete → true */
export async function deleteTorrentBatchHistory(request: CoreRequest, environment: CoreEnvironment): Promise<true> {
    const mediaId = whole(recordOf(request.body).mediaId)
    if (mediaId) await keep(environment, batchKey(mediaId), null)
    return true
}

/** Whether a torrent of the session is one of the torrent client's (client.ts keeps them under `client:<info hash>`) */
export async function isClientTorrent(environment: CoreEnvironment, infoHash: string): Promise<boolean> {
    if (!environment.database) return false
    return (await kept(environment, `client:${infoHash}`)) !== null
}

// geschrieben nach: App-Typ TorrentResult (src/api/generated) und docs/EIGENER-KERN.md §4q (Phase 6b-2); kein Server-Quelltext

import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import type { StreamEnvironment } from "../streams/onlinestream"
import { torrentFileAddressOf } from "./autoselect"
import { autoSelectTorrent, magnetFromProvider } from "./search"
import { isRecord, type Json, whole } from "../values"
import type { TorrentDevice, TorrentDeviceFile, TorrentDeviceStatus } from "./device"
import { kept, SETTINGS_KEY } from "./settings"

/** The file list of a magnet link must be there within this time */
export const METADATA_PATIENCE_MS = 60_000
const METADATA_STEP_MS = 400

/** The magnet link of a torrent as the app hands it over: its own, or one made of its info hash; "" when it has neither */
export function magnetOf(torrent: Json): string {
    if (typeof torrent.magnetLink === "string" && /^magnet:\?/i.test(torrent.magnetLink)) return torrent.magnetLink
    const infoHash = typeof torrent.infoHash === "string" ? torrent.infoHash.trim().toLowerCase() : ""
    return /^[0-9a-f]{40}$/.test(infoHash) ? `magnet:?xt=urn:btih:${infoHash}` : ""
}

/**
 * Why a magnet link got no file list, with the numbers the session saw. The list comes from peers only (a web seed has
 * the files, not the list), so the text says whether no peer was reached or the reached ones do not have it.
 */
export function noFileListText(status: TorrentDeviceStatus, waitedMs: number): string {
    const numbers = [`peers ${status.peers}${status.peersKnown === undefined ? "" : ` of ${status.peersKnown} known`}`]
    if (status.dhtNodes !== undefined) numbers.push(`DHT nodes ${status.dhtNodes}`)
    if (status.trackersOk !== undefined) numbers.push(`trackers ${status.trackersOk} answered, ${status.trackersFailed ?? 0} failed`)
    if (status.webSeeds !== undefined) numbers.push(`web seeds ${status.webSeeds}`)
    const why = status.peers > 0 ? "no connected peer has it" : "no peer was reached"
    return `the torrent's file list did not come within ${Math.round(waitedMs / 1000)} s: ${why} (${numbers.join(", ")}). Another torrent with more seeders may start.`
}

/** The file list of a torrent; a magnet link gets it from its peers first. `wanted` false: the wait ends at once. */
export async function filesOf(device: TorrentDevice, infoHash: string, environment: CoreEnvironment, wanted: () => boolean = () => true): Promise<TorrentDeviceFile[]> {
    const until = environment.now() + METADATA_PATIENCE_MS
    for (;;) {
        if (!wanted()) throw new CoreError("the torrent is no longer wanted")
        const status = await device.status(infoHash)
        if (status.error) throw new CoreError(`the torrent stopped: ${status.error}`)
        if (status.hasMetadata) return device.files(infoHash)
        if (environment.now() >= until) throw new CoreError(noFileListText(status, METADATA_PATIENCE_MS), 504)
        await device.wait(METADATA_STEP_MS)
    }
}

/** Where the core finds torrents and asks providers (the extensions, search.ts); missing: neither is possible */
export type TorrentFinder = () => Promise<StreamEnvironment>

/**
 * The torrent of a request and its magnet link: the one the app chose, else (`autoSelect`) the one the core picks; a
 * torrent without magnet link and info hash is asked of its provider
 */
export async function torrentOf(body: Json, environment: CoreEnvironment, finder?: TorrentFinder): Promise<{ torrent: Json, magnet: string }> {
    let torrent = isRecord(body.torrent) ? body.torrent : null
    if (!torrent) {
        if (body.autoSelect !== true || !finder) throw new CoreError("no torrent chosen", 400)
        const settings = await kept(environment, SETTINGS_KEY)
        const resolution = typeof settings?.preferredResolution === "string" ? settings.preferredResolution : ""
        torrent = (await autoSelectTorrent(await finder(), whole(body.mediaId), whole(body.episodeNumber), resolution)).torrent
    }
    let magnet = magnetOf(torrent)
    if (!magnet && finder && typeof torrent.provider === "string" && torrent.provider) magnet = await magnetFromProvider(await finder(), torrent)
    if (!magnet) throw new CoreError("the torrent has neither a magnet link nor an info hash, and its provider gave none", 400)
    return { torrent, magnet }
}

/**
 * Adds a torrent to the session: by its `.torrent` file when its provider names one (no peer is needed for the file
 * list, and the web seeds the file names can serve a torrent nobody seeds), else, or when that file cannot
 * be had, by its magnet link → the info hash
 */
export async function addTorrent(device: TorrentDevice, torrent: Json, magnet: string, folder?: string): Promise<string> {
    const address = torrentFileAddressOf(torrent)
    if (address && device.addTorrentFileFrom) {
        try {
            return await (folder ? device.addTorrentFileFrom(address, folder) : device.addTorrentFileFrom(address))
        }
        catch {
            // no file there, or none the session reads: the magnet link is the other way
        }
    }
    return folder ? device.addMagnet(magnet, folder) : device.addMagnet(magnet)
}

// geschrieben nach: docs/EIGENER-KERN.md §4q (Phase 6b-2: was die App vom Torrent-Gerät braucht); kein Server-Quelltext

import { VIDEO_EXTENSIONS } from "../library/local-files"

export type TorrentDeviceFile = { index: number, path: string, size: number, pieceStart: number, pieceEnd: number }

export type TorrentDeviceStatus = {
    infoHash: string
    /** The torrent's name once its file list is there (the torrent client's list); missing on a device that does not say */
    name?: string
    state: string
    error: string
    hasMetadata: boolean
    /** 0–1 */
    progress: number
    /** Bytes per second */
    downRate: number
    upRate: number
    peers: number
    seeds: number
    bytesDone: number
    bytesWanted: number
    /** What the session saw of the ways to peers; missing on a device that does not say */
    peersKnown?: number
    dhtNodes?: number
    trackersOk?: number
    trackersFailed?: number
    webSeeds?: number
    /** where a torrent of the download queue stands, from 0; -1 or missing: not in the queue */
    queuePosition?: number
}

/** what the session may use; a stream is outside all of it (modules/core-torrent) */
export type TorrentLimits = {
    /** Bytes per second, all downloads together; 0: no limit */
    downloadLimit: number
    /** Bytes per second, all uploads together; 0: no limit */
    uploadLimit: number
    /** How many downloads of the torrent client run at once; the others wait as "queued" */
    activeDownloads: number
    /** A download that is complete is paused instead of shared on */
    stopWhenFinished: boolean
}

/** What of the saved torrent stream settings the device's session uses when it starts next */
export type TorrentSessionSettings = {
    /** Where a stream's files go ("": the app's cache) */
    downloadDir: string
    /** The port the session listens on (0: any free one) */
    listenPort: number
}

/** The device's side: the one session of the torrent module. Every call starts the session when it does not run. */
export type TorrentDevice = {
    /** The settings the session starts with the next time it starts (a running session keeps its own) */
    useSettings?: (settings: TorrentSessionSettings) => void
    /** the limits, for a running session at once, else for the next one. Missing: the device has none. */
    useLimits?: (limits: TorrentLimits) => Promise<void>
    /** The answer is the info hash (40 hex digits, lower case); a torrent the session has already answers with its hash */
    addMagnet: (uri: string, folder?: string) => Promise<string>
    /**
     * Loads the `.torrent` file at this address and adds it: the file list, the trackers and the web seeds are there at
     * once. The answer is the info hash. Missing: the device cannot.
     */
    addTorrentFileFrom?: (address: string, folder?: string) => Promise<string>
    files: (infoHash: string) => Promise<TorrentDeviceFile[]>
    status: (infoHash: string) => Promise<TorrentDeviceStatus>
    /** 0: not loaded, 7: first */
    setFilePriority: (infoHash: string, index: number, priority: number) => Promise<void>
    setSequential: (infoHash: string, on: boolean) => Promise<void>
    /** the torrent client: kept in the torrent's resume data. Missing: the device cannot pause. */
    setPaused?: (infoHash: string, paused: boolean) => Promise<void>
    /**
     * into the download queue or out of it. A waiting torrent is paused and gets no file list from its peers, so
     * the torrent client queues one only after its files are chosen (client.ts). Missing: the device has no queue.
     */
    setQueued?: (infoHash: string, queued: boolean) => Promise<void>
    /** holds the app's process in front while the torrent client downloads (a notice); the answer: whether it did */
    keepRunning?: (on: boolean, title: string) => Promise<boolean>
    /** moves the torrent's files to another folder and goes on from there. Missing: the device cannot. */
    moveStorage?: (infoHash: string, folder: string) => Promise<void>
    setPieceDeadlines: (infoHash: string, firstPiece: number, count: number, firstMs: number, stepMs: number) => Promise<void>
    /** The address of the file at the module's outlet */
    serve: (infoHash: string, index: number) => Promise<string>
    remove: (infoHash: string, deleteFiles: boolean) => Promise<void>
    /** Ends the session; nothing happens without one */
    stop: () => Promise<void>
    /** Every torrent of the session, once per second; the answer ends the listening */
    onStatus: (listener: (statuses: TorrentDeviceStatus[]) => void) => () => void
    /** A wait the watch of the screens' thread sees */
    wait: (milliseconds: number) => Promise<void>
    /** A line for the log (numbers, no names); missing: nothing is written */
    note?: (text: string) => void
}
export const nameOf = (path: string) => path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1)
const extensionOf = (path: string) => path.slice(path.lastIndexOf(".") + 1).toLowerCase()
export const isVideo = (file: TorrentDeviceFile) => VIDEO_EXTENSIONS.has(extensionOf(file.path))

const MIME: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mkv: "video/x-matroska", webm: "video/webm", avi: "video/x-msvideo", ts: "video/mp2t" }

export const amount = (bytes: number) => {
    const units = ["B", "KB", "MB", "GB", "TB"]
    let value = Math.max(0, bytes)
    let unit = 0
    while (value >= 1000 && unit < units.length - 1) {
        value /= 1000
        unit++
    }
    return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`
}

/** The type of a video file by its ending, for the player */
export const mimeOf = (path: string) => MIME[extensionOf(path)] ?? "video/*"

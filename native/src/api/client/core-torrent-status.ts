// geschrieben nach: docs/EIGENER-KERN.md §4q (Phase 6b-1) und der Schnittstelle des eigenen Moduls (modules/core-torrent/src/CoreTorrent.nitro.ts), BEP 3 (Info-Hash); kein Server-Quelltext


/** "queued": a torrent of the download queue that waits for its turn */
const TORRENT_STATES = ["checking", "metadata", "downloading", "finished", "seeding", "paused", "queued"] as const
export type TorrentState = typeof TORRENT_STATES[number]

/** One torrent's state, as it comes once per second and from `status` */
export type TorrentStatus = {
    /** 40 hex digits, lower case */
    infoHash: string
    name: string
    state: TorrentState
    /** "" for none */
    error: string
    hasMetadata: boolean
    /** 0–1 */
    progress: number
    /** Bytes per second */
    downRate: number
    upRate: number
    peers: number
    seeds: number
    piecesHave: number
    /** 0 without metadata */
    pieces: number
    bytesDone: number
    bytesWanted: number
    /** Peers the torrent knows of, connected or not */
    peersKnown: number
    /** Nodes in the DHT's routing table (the whole session) */
    dhtNodes: number
    /** Announces to trackers since the torrent was added: answered, failed, the last failure's text ("" for none) */
    trackersOk: number
    trackersFailed: number
    trackerError: string
    /** Web seed addresses the torrent has */
    webSeeds: number
    /** Where a queued torrent stands among the queued ones that still download, from 0; -1: not in the queue */
    queuePosition: number
}

export const isInfoHash = (text: string) => /^[0-9a-f]{40}$/.test(text)

const amount = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null

/** One status as the module sends it, checked; null for anything that is none */
export function readTorrentStatus(raw: unknown): TorrentStatus | null {
    if (typeof raw !== "object" || raw === null) return null
    const event = raw as Record<string, unknown>
    const infoHash = typeof event.infoHash === "string" ? event.infoHash.toLowerCase() : ""
    if (!isInfoHash(infoHash)) return null
    const progress = amount(event.progress)
    const downRate = amount(event.downRate)
    const upRate = amount(event.upRate)
    const peers = amount(event.peers)
    const seeds = amount(event.seeds)
    const piecesHave = amount(event.piecesHave)
    const pieces = amount(event.pieces)
    const bytesDone = amount(event.bytesDone)
    const bytesWanted = amount(event.bytesWanted)
    if (progress === null || downRate === null || upRate === null || peers === null || seeds === null || piecesHave === null || pieces === null || bytesDone === null || bytesWanted === null) return null
    const state = TORRENT_STATES.find(known => known === event.state)
    if (!state) return null
    return {
        infoHash,
        name: typeof event.name === "string" ? event.name : "",
        state,
        error: typeof event.error === "string" ? event.error : "",
        hasMetadata: event.hasMetadata === true,
        progress: Math.min(1, progress),
        downRate, upRate, peers, seeds, piecesHave, pieces, bytesDone, bytesWanted,
        // a module without them counts as 0
        peersKnown: amount(event.peersKnown) ?? 0,
        dhtNodes: amount(event.dhtNodes) ?? 0,
        trackersOk: amount(event.trackersOk) ?? 0,
        trackersFailed: amount(event.trackersFailed) ?? 0,
        trackerError: typeof event.trackerError === "string" ? event.trackerError : "",
        webSeeds: amount(event.webSeeds) ?? 0,
        // a module without the queue says nothing
        queuePosition: amount(event.queuePosition) ?? -1,
    }
}

/** The numbers of a starting torrent as one short line for the log, once per second */
export function startLine(status: TorrentStatus, sinceMs: number): string {
    return `torrent: start ${status.infoHash.slice(0, 8)}… ${Math.round(sinceMs / 1000)} s: peers ${status.peers}/${status.peersKnown}, seeds ${status.seeds}, dht ${status.dhtNodes}, `
        + `trackers ${status.trackersOk} ok ${status.trackersFailed} failed, web seeds ${status.webSeeds}, metadata ${status.hasMetadata ? "yes" : "no"}, ${status.downRate} B/s`
}

/** A torrent has started when its file list is there and its first bytes are (or nothing of it is wanted) */
export const hasStarted = (status: TorrentStatus) => status.hasMetadata && (status.bytesDone > 0 || status.bytesWanted === 0)

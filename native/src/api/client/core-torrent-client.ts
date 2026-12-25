// geschrieben nach: docs/EIGENER-KERN.md §4q (Phase 6b-1) und der Schnittstelle des eigenen Moduls (modules/core-torrent/src/CoreTorrent.nitro.ts), BEP 3 (Info-Hash); kein Server-Quelltext
import type { TorrentLimits } from "@/core/torrent/device"
import type { CoreTorrent } from "../../../modules/core-torrent/src/CoreTorrent.nitro"
import { isInfoHash, readTorrentStatus, type TorrentStatus } from "@/api/client/core-torrent-status"

/*
 * A thin shell around the native torrent module (modules/core-torrent, libtorrent on a thread of its own). It checks what
 * goes in (folders as plain paths, info hashes, numbers), reads what comes out (status once per second) and turns the
 * module's `ERR_TORRENT: ` rejections into TorrentError. No method holds the app's thread: the module answers every call
 * from its own thread.
 */

/** What the shell needs of the native module; the tests put their own in */
export type TorrentNative = Pick<CoreTorrent, "start" | "stop" | "addMagnet" | "addTorrentFile" | "remove" | "files" | "setFilePriority" | "setSequential" | "setPaused" | "setQueued" | "setLimits" | "moveStorage" | "setPieceDeadlines" | "clearDeadlines" | "status" | "connectPeer" | "serve" | "shareFile" | "shareTorrent" | "unshare">

/** The outlet's address of a file: loopback only, behind a token (modules/core-torrent/cpp/StreamServer.hpp) */
export const isOutletAddress = (address: string) => /^http:\/\/127\.0\.0\.1:\d{1,5}\/[0-9a-f]{32}\/[0-9a-f]{40}\/\d+\/[^/?#]+$/.test(address)
/** A share of the outlet into the local network: an IPv4 address of the device, a token of 64 hex digits, the name */
export const isShareAddress = (address: string) => /^http:\/\/(?:\d{1,3}\.){3}\d{1,3}:\d{1,5}\/[0-9a-f]{64}\/[^/?#]+$/.test(address) && !/^http:\/\/127\./.test(address)

export type TorrentSettings = {
    /** The session's own folder (state, resume data): a plain path or a `file://` address inside the app's storage */
    folder: string
    /** 0 or missing: any free port */
    listenPort?: number
    connections?: number
    /** Ways of finding peers, each on unless said otherwise */
    dht?: boolean
    lsd?: boolean
    trackers?: boolean
    pex?: boolean
    /** Ask the router for an open port; on unless said otherwise */
    portMapping?: boolean
    /** uTP (BitTorrent over UDP) besides TCP; on unless said otherwise */
    utp?: boolean
}

type TorrentFile = {
    index: number
    /** Below the folder the torrent is saved to */
    path: string
    size: number
    offset: number
    pieceStart: number
    /** The last piece that holds bytes of the file */
    pieceEnd: number
}

export class TorrentError extends Error {
    override name = "TorrentError"
}

const DEFAULT_CONNECTIONS = 60
const ERROR_MARK = "ERR_TORRENT: "

/** A folder for the module: `file:///data/…` or `/data/…` becomes the plain path without a slash at its end */
export function plainPath(address: string): string {
    let path = address
    if (!address.startsWith("/")) {
        const match = /^file:\/\/(\/.*)$/.exec(address)
        if (!match?.[1]) throw new TorrentError("the folder must be a path inside the app's storage")
        try {
            path = decodeURIComponent(match[1])
        }
        catch {
            throw new TorrentError("the folder's address cannot be read")
        }
    }
    return path.length > 1 ? path.replace(/\/+$/, "") || "/" : path
}

/** A path with `.` or `..` in it names another place than it reads */
const hasDotSegment = (path: string) => path.split("/").some(part => part === "." || part === "..")

const BASE64_URL ="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

/** The bytes of a base64url text (a `.torrent` file inside a link); null when it is none */
export function base64UrlBytes(text: string): Uint8Array | null {
    const letters = text.replace(/=+$/, "")
    if (!/^[A-Za-z0-9_-]*$/.test(letters) || letters.length % 4 === 1) return null
    const bytes = new Uint8Array(Math.floor(letters.length * 3 / 4))
    let held = 0
    let bits = 0
    let at = 0
    for (const letter of letters) {
        held = ((held << 6) | BASE64_URL.indexOf(letter)) & 0xffff
        bits += 6
        if (bits >= 8) {
            bits -= 8
            bytes[at++] = (held >> bits) & 0xff
        }
    }
    return bytes
}

function torrentError(error: unknown): TorrentError {
    if (error instanceof TorrentError) return error
    const text = error instanceof Error ? error.message : String(error)
    const at = text.indexOf(ERROR_MARK)
    return new TorrentError(at >= 0 ? text.slice(at + ERROR_MARK.length) : text)
}

function whole(value: number, what: string): number {
    if (!Number.isSafeInteger(value) || value < 0) throw new TorrentError(`${what} must be a whole number`)
    return value
}

export type TorrentClient = ReturnType<typeof createTorrentClient>

export function createTorrentClient(native: TorrentNative) {
    const listeners = new Set<(statuses: TorrentStatus[]) => void>()
    // the running session's own folder (state, resume data), "" without a session: nothing is moved into it
    let sessionFolder = ""
    // called by the module once per second with every torrent of the session
    const onNative = (statuses: unknown) => {
        if (listeners.size === 0 || !Array.isArray(statuses)) return
        const read = statuses.map(readTorrentStatus).filter((status): status is TorrentStatus => status !== null)
        if (read.length === 0) return
        for (const listener of [...listeners]) listener(read)
    }
    const call = async <Result>(work: () => Promise<Result>): Promise<Result> => {
        try {
            return await work()
        }
        catch (error) {
            throw torrentError(error)
        }
    }
    const hash = (infoHash: string) => {
        const lower = infoHash.toLowerCase()
        if (!isInfoHash(lower)) throw new TorrentError("that is no info hash")
        return lower
    }
    const added = (infoHash: string) => {
        const lower = infoHash.toLowerCase()
        if (!isInfoHash(lower)) throw new TorrentError("the module answered without an info hash")
        return lower
    }

    return {
        /** Starts the session; the torrents of the last one come back from their resume data. Fails while one runs. */
        start: (settings: TorrentSettings) => call(async () => {
            const folder = plainPath(settings.folder)
            await native.start({
                folder,
                listenPort: whole(settings.listenPort ?? 0, "the port"),
                connections: whole(settings.connections ?? DEFAULT_CONNECTIONS, "the number of connections"),
                dht: settings.dht ?? true,
                lsd: settings.lsd ?? true,
                trackers: settings.trackers ?? true,
                pex: settings.pex ?? true,
                portMapping: settings.portMapping ?? true,
                utp: settings.utp ?? true,
            }, onNative)
            sessionFolder = folder
        }),
        /** Saves resume data and state and ends the session; nothing happens without one */
        stop: () => call(async () => {
            await native.stop()
            sessionFolder = ""
        }),
        /** The answer is the info hash; a torrent the session has already is answered with its hash */
        addMagnet: (uri: string, saveFolder: string) => call(async () => {
            if (!/^magnet:\?/i.test(uri)) throw new TorrentError("that is no magnet link")
            return added(await native.addMagnet(uri, plainPath(saveFolder)))
        }),
        addTorrentFile: (bytes: Uint8Array, saveFolder: string) => call(async () => {
            if (bytes.byteLength === 0) throw new TorrentError("the torrent file is empty")
            // exactly the file's bytes, as a buffer of its own
            const buffer = new ArrayBuffer(bytes.byteLength)
            new Uint8Array(buffer).set(bytes)
            return added(await native.addTorrentFile(buffer, plainPath(saveFolder)))
        }),
        /** With `deleteFiles` the answer comes when the files are gone */
        remove: (infoHash: string, deleteFiles: boolean) => call(() => native.remove(hash(infoHash), deleteFiles)),
        files: (infoHash: string): Promise<TorrentFile[]> => call(async () => (await native.files(hash(infoHash))).map(file => ({
            index: file.index, path: file.path, size: file.size, offset: file.offset, pieceStart: file.pieceStart, pieceEnd: file.pieceEnd,
        }))),
        /** 0: not loaded, 1–7: loaded, 7 first */
        setFilePriority: (infoHash: string, index: number, priority: number) => call(async () => {
            if (whole(priority, "the priority") > 7) throw new TorrentError("the priority goes from 0 to 7")
            await native.setFilePriority(hash(infoHash), whole(index, "the file's index"), priority)
        }),
        setSequential: (infoHash: string, on: boolean) => call(() => native.setSequential(hash(infoHash), on)),
        /** Pauses or resumes one torrent; a paused one stays paused after a restart */
        setPaused: (infoHash: string, paused: boolean) => call(() => native.setPaused(hash(infoHash), paused)),
        /** Into the download queue or out of it; of the queued torrents only `activeDownloads` download at once */
        setQueued: (infoHash: string, queued: boolean) => call(() => native.setQueued(hash(infoHash), queued)),
        /** The session's limits from now on, in bytes per second (0: none); a stream is never braked or queued */
        setLimits: (limits: TorrentLimits) => call(async () => {
            if (whole(limits.activeDownloads, "the number of downloads at once") < 1) throw new TorrentError("at least one download runs at once")
            await native.setLimits({
                downloadLimit: whole(limits.downloadLimit, "the download limit"),
                uploadLimit: whole(limits.uploadLimit, "the upload limit"),
                activeDownloads: limits.activeDownloads,
                stopWhenFinished: limits.stopWhenFinished,
            })
        }),
        /**
         * Moves the torrent's files to another folder (a path or `file://`); the answer comes when they are there.
         * Nothing there is replaced: a file of the same name in the folder fails the move.
         */
        moveStorage: (infoHash: string, folder: string) => call(async () => {
            const path = plainPath(folder)
            // the module checks the real place (links resolved, other torrents' folders); what the text shows is refused here
            if (hasDotSegment(path)) throw new TorrentError("the folder to move to must be a plain path, without . or ..")
            if (sessionFolder && (path === sessionFolder || path.startsWith(`${sessionFolder}/`))) throw new TorrentError("the files cannot be moved into the session's own folder")
            await native.moveStorage(hash(infoHash), path)
        }),
        /** Piece `firstPiece + n` is wanted within `firstMs + n * stepMs` milliseconds, for `count` pieces */
        setPieceDeadlines: (infoHash: string, firstPiece: number, count: number, firstMs: number, stepMs: number) => call(() => native.setPieceDeadlines(
            hash(infoHash), whole(firstPiece, "the first piece"), whole(count, "the number of pieces"), whole(firstMs, "the first deadline"), whole(stepMs, "the step"),
        )),
        clearDeadlines: (infoHash: string) => call(() => native.clearDeadlines(hash(infoHash))),
        status: (infoHash: string) => call(async () => {
            const status = readTorrentStatus(await native.status(hash(infoHash)))
            if (!status) throw new TorrentError("the module answered without a status")
            return status
        }),
        /** One peer by its IP address, past every way of finding peers */
        connectPeer: (infoHash: string, host: string, port: number) => call(async () => {
            if (whole(port, "the peer's port") < 1 || port > 65535) throw new TorrentError("the peer's port is out of range")
            await native.connectPeer(hash(infoHash), host, port)
        }),
        /**
         * The address one file is served at for the app's player (GET and HEAD with Range). A reader that asks for bytes
         * the torrent does not have yet waits for them, and the download is pulled to where it reads.
         */
        serve: (infoHash: string, index: number) => call(async () => {
            const address = await native.serve(hash(infoHash), whole(index, "the file's index"))
            if (!isOutletAddress(address)) throw new TorrentError("the module answered without an address of its outlet")
            return address
        }),
        /**
         * Phase 7b: a plain file of the app's storage (path or `file://`) shared into the local network for a TV at
         * `toward` (its IPv4 address; "" for the Wi-Fi's address). Needs no session.
         */
        shareFile: (path: string, toward: string) => call(async () => {
            const address = await native.shareFile(plainPath(path), toward)
            if (!isShareAddress(address)) throw new TorrentError("the module answered without an address in the network")
            return address
        }),
        /** Like `shareFile` for one file of a torrent of the session */
        shareTorrent: (infoHash: string, index: number, toward: string) => call(async () => {
            const address = await native.shareTorrent(hash(infoHash), whole(index, "the file's index"), toward)
            if (!isShareAddress(address)) throw new TorrentError("the module answered without an address in the network")
            return address
        }),
        /** Every share into the network ends */
        unshare: () => call(() => native.unshare()),
        /** Every torrent of the session, once per second while there is one; the answer ends the listening */
        onStatus(listener: (statuses: TorrentStatus[]) => void): () => void {
            listeners.add(listener)
            return () => void listeners.delete(listener)
        },
    }
}

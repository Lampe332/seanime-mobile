// geschrieben nach: docs/EIGENER-KERN.md §4q (Phase 6b-1) und der Schnittstelle des eigenen Moduls (modules/core-torrent/src/CoreTorrent.nitro.ts), BEP 3 (Info-Hash); kein Server-Quelltext
import type { BlockingWatch, TorrentDevice, TorrentSessionSettings } from "@/core"
import type { TorrentLimits } from "@/core/torrent/device"
import type { TorrentNoticeHost } from "@/core/torrent/torrent-notice"
import { tr } from "@/lib/language/app-language"
import { shortcutLink } from "@/lib/nav/app-links"
import { logger } from "@/lib/helpers/debug"
import { createTorrentClient, plainPath, type TorrentClient, TorrentError } from "@/api/client/core-torrent-client"
import { hasStarted, startLine } from "@/api/client/core-torrent-status"

/*
 * The app's one BitTorrent session on the device. Its callers: the core's torrent area through `torrentDeviceFor`
 * (core/torrent/torrent.ts) and the checks of the test app (core-torrent-selftest.ts, core-torrent-stream-check.ts),
 * started by links (app-links.ts).
 */

/** What the device's side needs of the app's file system (expo-file-system/legacy); the tests put their own in */
export type TorrentFolders = {
    cacheDirectory: string | null
    documentDirectory: string | null
    getInfoAsync: (address: string) => Promise<{ exists: boolean }>
    readDirectoryAsync: (address: string) => Promise<string[]>
    deleteAsync: (address: string, options?: { idempotent?: boolean }) => Promise<void>
}

/** The start of a torrent is logged this long at most */
const START_LOG_MS = 180_000
/** A `.torrent` file must be there within this time and is at most this large */
const TORRENT_FILE_PATIENCE_MS = 15_000
const TORRENT_FILE_LIMIT = 8 * 1024 * 1024

let device: Promise<TorrentClient> | null = null
/** The area's session, one for every request of the core, and where its streams are saved */
let session: Promise<TorrentClient> | null = null
let saveFolder = ""
/** Whether that place is the app's cache (and not a folder the user chose) */
let saveInCache = true
/** What the notice says while the download service holds the process for torrents; null while it does not */
let kept: string | null = null
/** Whether the app's return to the front renews that service */
let renewing = false
/** Torrents whose start is logged once per second: how each listening ends */
const starting = new Map<string, () => void>()

/** Whether the torrent module was loaded in this run (test link core?memory=report) */
export function torrentLoaded(): boolean {
    return device !== null
}

/** The module is loaded when the session is first asked for, so an app that never uses torrents never touches it */
export function deviceTorrent(): Promise<TorrentClient> {
    if (device) return device
    const loading = import("../../../modules/core-torrent").then(module => createTorrentClient(module.default))
    device = loading
    // a failed loading is tried again with the next request
    loading.catch(() => {
        if (device === loading) device = null
    })
    return loading
}

/**
 * The device's side of the core's torrent area (core/torrent/torrent.ts): the one session, started
 * when it is first needed (its state under the app's documents, what a stream loads under the app's cache), every call
 * a wait the watch of the screens' thread sees.
 */
export function torrentDeviceFor(
    watch: BlockingWatch,
    client: () => Promise<TorrentClient> = deviceTorrent,
    folders: () => Promise<TorrentFolders> = () => import("expo-file-system/legacy"),
): TorrentDevice & TorrentNoticeHost {
    // the saved settings (core/torrent/torrent.ts, sessionSettingsOf) for the next start of the session
    let wanted: TorrentSessionSettings = { downloadDir: "", listenPort: 0 }
    // the limits the settings ask for, and what the running session was last told ("": nothing yet)
    let limits: TorrentLimits | null = null
    let told = ""
    const tellLimits = async (torrent: TorrentClient) => {
        if (!limits) return
        const text = JSON.stringify(limits)
        if (text === told) return
        told = text
        try {
            await torrent.setLimits(limits)
            log.info(`torrent: limits down ${limits.downloadLimit} B/s, up ${limits.uploadLimit} B/s, ${limits.activeDownloads} downloads at once, stop when finished ${limits.stopWhenFinished ? "on" : "off"}`)
        }
        catch (error) {
            told = ""
            log.info(`torrent: the limits could not be set (${error instanceof Error ? error.message : String(error)})`)
        }
    }
    // when each torrent was added, for the log line of its file list (metadata from peers for a magnet)
    const addedAt = new Map<string, number>()
    let listed = new Set<string>()
    const log = logger("Core")
    const short = (infoHash: string) => `${infoHash.slice(0, 8)}…`
    /** What is left in the streams' folder, for the log after a removal: the count of its entries (-1: unknown) */
    const leftInFolder = async (): Promise<{ count: number, text: string }> => {
        try {
            const files = await folders()
            const address = `file://${saveFolder}`
            const info = await files.getInfoAsync(address)
            if (!info.exists) return { count: 0, text: "folder gone" }
            const count = (await files.readDirectoryAsync(address)).length
            return { count, text: `${count} entries left in the folder` }
        }
        catch {
            return { count: -1, text: "folder not readable" }
        }
    }
    const endStartLog = (infoHash: string) => {
        starting.get(infoHash)?.()
        starting.delete(infoHash)
    }
    /** One line of numbers per second from adding a torrent until it has started: what the session sees of peers, DHT and trackers */
    const logStart = (torrent: TorrentClient, infoHash: string) => {
        if (starting.has(infoHash)) return
        const since = Date.now()
        let lastError = ""
        starting.set(infoHash, torrent.onStatus(statuses => {
            const mine = statuses.find(status => status.infoHash === infoHash)
            if (!mine) return
            const waited = Date.now() - since
            log.info(startLine(mine, waited))
            if (mine.trackerError && mine.trackerError !== lastError) {
                lastError = mine.trackerError
                log.info(`torrent: a tracker of ${short(infoHash)} failed: ${lastError}`)
            }
            if (hasStarted(mine) || waited >= START_LOG_MS) endStartLog(infoHash)
        }))
    }
    const start = async () => {
        const [torrent, files] = await Promise.all([client(), folders()])
        saveFolder = plainPath(`${files.cacheDirectory}core-torrent-streams`)
        saveInCache = true
        if (wanted.downloadDir) {
            try {
                saveFolder = plainPath(wanted.downloadDir)
                saveInCache = false
            }
            catch {
                // a place the module cannot use: the app's cache, as without the setting
            }
        }
        try {
            await torrent.start({ folder: plainPath(`${files.documentDirectory}core-torrent`), listenPort: wanted.listenPort })
        }
        catch (error) {
            // a session that runs already (a check of the test app started it) is the one to use
            if (!(error instanceof TorrentError) || !error.message.includes("running already")) throw error
        }
        told = ""
        await tellLimits(torrent)
        return torrent
    }
    const open = () => {
        if (session) return session
        const opening = start()
        session = opening
        // whatever failed (the module, the folders, the session): the next request tries again
        opening.catch(() => {
            if (session === opening) session = null
        })
        return opening
    }
    const call = <Args extends unknown[], Result>(work: (torrent: TorrentClient, ...args: Args) => Promise<Result>) =>
        watch.waiting(async (...args: Args) => work(await open(), ...args), "torrent")
    return {
        useSettings(settings) {
            wanted = settings
        },
        // a running session hears a change at once, the next one when it starts; no session is started for it
        useLimits: watch.waiting(async (next: TorrentLimits) => {
            limits = next
            const running = session
            if (running) await running.then(tellLimits, () => {})
        }, "torrent"),
        addMagnet: call(async (torrent, uri: string, folder?: string) => {
            // never queued here: a torrent that waits in the queue is paused and gets no file list (see setQueued)
            const infoHash = await torrent.addMagnet(uri, folder || saveFolder)
            addedAt.set(infoHash, Date.now())
            log.info(`torrent: magnet added (${short(infoHash)}, trackers ${(uri.match(/[?&]tr=/g) ?? []).length}, web seeds ${(uri.match(/[?&]ws=/g) ?? []).length})`)
            logStart(torrent, infoHash)
            return infoHash
        }),
        addTorrentFileFrom: call(async (torrent, address: string, folder?: string) => {
            const controller = new AbortController()
            const timer = setTimeout(() => controller.abort(), TORRENT_FILE_PATIENCE_MS)
            try {
                const response = await fetch(address, { signal: controller.signal })
                if (!response.ok) throw new TorrentError(`the torrent file answered ${response.status}`)
                const bytes = new Uint8Array(await response.arrayBuffer())
                if (bytes.byteLength > TORRENT_FILE_LIMIT) throw new TorrentError("the torrent file is too large")
                const infoHash = await torrent.addTorrentFile(bytes, folder || saveFolder)
                addedAt.set(infoHash, Date.now())
                log.info(`torrent: torrent file added (${short(infoHash)}, ${bytes.byteLength} bytes)`)
                logStart(torrent, infoHash)
                return infoHash
            }
            catch (error) {
                // no address in the log
                log.info(`torrent: the torrent file could not be used (${error instanceof TorrentError ? error.message : error instanceof Error ? error.name : "unknown"})`)
                throw error
            }
            finally {
                clearTimeout(timer)
            }
        }),
        files: call(async (torrent, infoHash: string) => {
            const files = await torrent.files(infoHash)
            if (!listed.has(infoHash)) {
                listed.add(infoHash)
                const since = addedAt.get(infoHash)
                log.info(`torrent: file list of ${short(infoHash)} has ${files.length} files${since ? `, ${Date.now() - since} ms after adding` : ""}`)
            }
            return files
        }),
        status: call((torrent, infoHash: string) => torrent.status(infoHash)),
        setFilePriority: call((torrent, infoHash: string, index: number, priority: number) => torrent.setFilePriority(infoHash, index, priority)),
        setSequential: call((torrent, infoHash: string, on: boolean) => torrent.setSequential(infoHash, on)),
        setPaused: call(async (torrent, infoHash: string, paused: boolean) => {
            await torrent.setPaused(infoHash, paused)
            log.info(`torrent: ${short(infoHash)} ${paused ? "paused" : "resumed"}`)
        }),
        // the torrent client's downloads take their turn; asked by the core once the files of one are chosen
        setQueued: call(async (torrent, infoHash: string, queued: boolean) => {
            await torrent.setQueued(infoHash, queued)
            log.info(`torrent: ${short(infoHash)} ${queued ? "into the queue" : "out of the queue"}`)
        }),
        // the download module's service holds the process while the torrent client downloads
        keepRunning: watch.waiting(async (on: boolean, title: string) => {
            const module = (await import("../../../modules/core-download")).default
            kept = on ? title : null
            if (on && !renewing) {
                // Android ends the service after some hours and its lock runs out too: with the app in front again both
                // may start anew (the client asks only once while it downloads)
                renewing = true
                const { AppState } = await import("react-native")
                AppState.addEventListener("change", state => {
                    if (state === "active" && kept !== null) void module.keepTorrents(true, kept).catch(() => false)
                })
            }
            const done = await module.keepTorrents(on, title).catch(() => false)
            log.info(`torrent: process ${on ? (done ? "held in front" : "could not be held (app in the background)") : "released"}`)
            return done
        }, "torrent keep"),
        moveStorage: call(async (torrent, infoHash: string, folder: string) => {
            await torrent.moveStorage(infoHash, folder)
            log.info(`torrent: files of ${short(infoHash)} moved`)
        }),
        // core/torrent/torrent-notice.ts: the progress in that notice, a notice at a torrent's end; tapping opens Downloads
        notices: {
            t: tr,
            update: watch.waiting(async ({ title, text, done, total }) => {
                const module = (await import("../../../modules/core-download")).default
                return module.updateTorrentNotice(title, text, done, total, shortcutLink("/android-downloads")).catch(() => false)
            }, "torrent notice"),
            end: watch.waiting(async (hash: string, title: string, text: string) => {
                const module = (await import("../../../modules/core-download")).default
                return module.notice(`torrent-${hash}`, title, text, tr("Episode downloads", "Folgen-Downloads"), shortcutLink("/android-downloads")).catch(() => false)
            }, "torrent end notice"),
            ask: async () => (await import("@/features/android-downloads/logic/download-notifications")).askForDownloadNotices(),
        },
        setPieceDeadlines: call((torrent, infoHash: string, firstPiece: number, count: number, firstMs: number, stepMs: number) => torrent.setPieceDeadlines(infoHash, firstPiece, count, firstMs, stepMs)),
        serve: call(async (torrent, infoHash: string, index: number) => {
            const address = await torrent.serve(infoHash, index)
            // the address without its token
            log.info(`torrent: outlet for file ${index} of ${short(infoHash)} at ${address.replace(/\/[0-9a-f]{32}\/.*$/, "/<token>/…")}`)
            return address
        }),
        remove: call(async (torrent, infoHash: string, deleteFiles: boolean) => {
            endStartLog(infoHash)
            addedAt.delete(infoHash)
            listed.delete(infoHash)
            try {
                await torrent.remove(infoHash, deleteFiles)
            }
            catch (error) {
                log.info(`torrent: ${short(infoHash)} could not be removed (${error instanceof Error ? error.message : String(error)}); ${(await leftInFolder()).text}`)
                throw error
            }
            log.info(`torrent: ${short(infoHash)} removed${deleteFiles ? " with its files" : ""}; ${(await leftInFolder()).text}`)
        }),
        stop: watch.waiting(async () => {
            const old = session
            session = null
            told = ""
            listed = new Set()
            for (const infoHash of [...starting.keys()]) endStartLog(infoHash)
            if (old) {
                await (await old).stop()
                const left = await leftInFolder()
                let text = left.text
                // What a stream loaded lies in the app's cache, and with the session gone nothing of it is needed:
                // whatever a removal left behind (a torrent that never got removed, a part file) goes now.
                if (saveInCache && left.count > 0) {
                    await (await folders()).deleteAsync(`file://${saveFolder}`, { idempotent: true }).catch(() => {})
                    text += `, folder cleared: ${(await leftInFolder()).text}`
                }
                log.info(`torrent: session stopped; ${text}`)
            }
        }, "torrent"),
        onStatus(listener) {
            let off = () => {}
            let ended = false
            void open().then(torrent => {
                if (!ended) off = torrent.onStatus(listener)
            }, () => {})
            return () => {
                ended = true
                off()
            }
        },
        wait: watch.waiting((milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds)), "torrent wait"),
        // the core's own lines (the file chosen of a collection): numbers only
        note: (text: string) => log.info(`torrent: ${text}`),
    }
}

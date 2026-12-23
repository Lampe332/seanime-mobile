// geschrieben nach: App-Code src/api/hooks/torrent_client.hooks.ts, src/main/android-downloads/_screens/torrent-downloads.tsx (Liste, Pause, Fortsetzen, Entfernen, Restzeit "<n> hours left"), src/main/entry/_containers/torrent-search/torrent-search-phone.tsx (Download-Blatt), App-Typen TorrentClient_Torrent, TorrentClient_TorrentStatus, TorrentClientAction_Variables und TorrentClientDownload_Variables (src/api/generated), Form der Aufzeichnungen TORRENT_CLIENT.* vom 13.11.2026 und docs/EIGENER-KERN.md §4q (Phase 6f); kein Server-Quelltext

import { like } from "drizzle-orm"
import { inOrder } from "../database/database"
import { torrentKept } from "../database/schema"
import { CoreError } from "../errors"
import { refreshAfterDownload } from "../library/folders"
import { libraryFolders } from "../library/scan"
import type { CoreEnvironment, CoreRequest } from "../registry"
import {
    addTorrent,
    amount,
    deviceOf,
    episodeFilesOf,
    episodeOfName,
    filesOf,
    isVideo,
    keep,
    numberingOf,
    runningTorrentStream,
    type TorrentDevice,
    type TorrentDeviceFile,
    type TorrentDeviceStatus,
    type TorrentFinder,
    torrentOf,
    letGoOfPassing,
} from "./torrent"
import {
    endNoticeOf,
    endWatch,
    isLoading,
    type NoticeTorrent,
    noticeThrottle,
    ongoingNoticeOf,
    secondsLeft,
    spaceText,
    type Translate,
    type TorrentNoticeHost,
    type TorrentNotices,
} from "./torrent-notice"

/*
 * The torrent client without the server (area `torrent`, phase 6f): torrents to download, not to stream. They run in
 * the same session of the torrent module as a stream, each saved to the folder the download sheet names (the anime's
 * folder in the library, so the library scan finds the episodes). The module keeps them across restarts by their
 * resume data (paused ones stay paused); the core keeps which of the session's torrents are the client's, in
 * `torrent_kept` under `client:<info hash>`. While one of them downloads, the device holds the app's process in front
 * (`keepRunning`: a notice of the download module), else Android freezes a process in the background.
 * 4.2.0 (torrent-notice.ts): that notice shows the progress once a second, a torrent's end gets a notice of its own and
 * the library reads the folder of a finished one again. A running stream's torrent can be kept from the player
 * (`keepTorrentStream`): it becomes one of the client's.
 *
 * 4.2.0, the download queue: every torrent of the client takes its turn in it, so the row `client:<info hash>` is also
 * what says "queued". The module forgets that for a torrent the user paused when the app ends (a pause takes
 * libtorrent's queue flag out of the resume data), so the core says it again at the app's start and before a resume
 * (`enqueue`). A torrent is queued only after its files are chosen: one that waits in the queue is paused and gets no
 * file list from its peers.
 */

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)
const PREFIX = "client:"
const isInfoHash = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{40}$/.test(value)

/**
 * `choice`: the files still to be chosen, kept so that a restart before the file list came does not load every file.
 * `again`: how to add the torrent once more when the session lost it; gone with the choice, else every file would load.
 */
type ClientRow = {
    hash: string, name: string, destination: string, mediaId: number, addedAt: string, choice?: FileChoice, again?: { torrent: Json, magnet: string }
}

async function clientRows(environment: CoreEnvironment): Promise<ClientRow[]> {
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select({ content: torrentKept.content }).from(torrentKept).where(like(torrentKept.key, `${PREFIX}%`)))
    return rows
        .map(row => row.content as Partial<ClientRow>)
        .filter((row): row is ClientRow => isInfoHash(row.hash))
        .sort((a, b) => String(a.addedAt).localeCompare(String(b.addedAt)))
}

/** Whether the session has torrents of the client, so it must not end with a stream (torrent.ts, stop) */
export async function hasClientTorrents(environment: CoreEnvironment): Promise<boolean> {
    if (!environment.database) return false
    return (await clientRows(environment)).length > 0
}

/** Into the download queue (4.2.0). A device without a queue, or a torrent it cannot queue, downloads outside it. */
async function enqueue(device: TorrentDevice, infoHash: string): Promise<void> {
    if (!device.setQueued) return
    await device.setQueued(infoHash, true).catch(error => device.note?.(`torrent client: a torrent could not be queued (${error instanceof Error ? error.message : String(error)})`))
}

/* ---- Holding the process while something downloads ---- */

let known = new Map<string, ClientRow>()
let unlisten: (() => void) | null = null
let held: boolean | null = null
let heldAt = 0
/** A held process whose notice cannot be shown for this long has lost its service (Android ends it after its hours) */
const SERVICE_STARTS_MS = 30_000
let resumedAtStart = false
let ends = endWatch()
let shown: ReturnType<typeof noticeThrottle> | null = null
/** Torrents whose files are chosen once their file list is there (it was not within the download's request) */
let choosing = new Set<string>()
/** Torrents out of the session whose files the disk still deletes: no longer in the list, else they stood there as failed */
const removing = new Set<string>()

/** Tests: nothing listens, nothing is held, the next run resumes again */
export function forgetTorrentClient() {
    unlisten?.()
    unlisten = null
    known = new Map()
    held = null
    resumedAtStart = false
    ends = endWatch()
    shown = null
    choosing = new Set()
    removing.clear()
}

/** The notices of the device (api/client/core-torrent.ts); the type of the device in torrent.ts does not name them */
const noticesOf = (device: TorrentDevice): TorrentNotices | undefined => (device as TorrentDevice & TorrentNoticeHost).notices
const ENGLISH: Translate = en => en
const wordsOf = (device: TorrentDevice): Translate => noticesOf(device)?.t ?? ENGLISH

async function hold(device: TorrentDevice, environment: CoreEnvironment, on: boolean) {
    if (held === on || !device.keepRunning) return
    held = on
    heldAt = environment.now()
    // a new notice (or none): the next progress goes out at once
    shown?.reset()
    const done = await device.keepRunning(on, wordsOf(device)("Torrent download", "Torrent-Download")).catch(() => false)
    // a start refused in the background is tried again with the next change
    if (on && !done) held = null
}

/** The client's torrents of one status of the session, with their names */
function torrentsOf(statuses: TorrentDeviceStatus[], t: Translate): NoticeTorrent[] {
    return statuses.filter(status => known.has(status.infoHash)).map(status => ({
        hash: status.infoHash,
        name: status.name || known.get(status.infoHash)?.name || t("Torrent download", "Torrent-Download"),
        status,
    }))
}

/** Each second: the progress into the held process' notice, a notice at a torrent's end, the library after a finished one */
function tell(device: TorrentDevice, environment: CoreEnvironment, torrents: NoticeTorrent[]) {
    const notices = noticesOf(device)
    const t = wordsOf(device)
    for (const end of ends.ends(torrents)) {
        device.note?.(`torrent client: a torrent ${end.kind}`)
        const folder = known.get(end.hash)?.destination
        if (end.kind === "finished" && folder) void refreshAfterDownload(environment, folder)
        if (!notices) continue
        const { title, text } = endNoticeOf(end, t)
        void notices.end(end.hash, title, text).catch(() => false)
    }
    if (!notices || !held) return
    shown ??= noticeThrottle(async notice => {
        const done = await notices.update(notice).catch(() => false)
        // the service is gone: the next status starts it again
        if (!done && held && environment.now() - heldAt > SERVICE_STARTS_MS) held = null
        return done
    }, environment.now)
    shown.offer(ongoingNoticeOf(torrents, t))
}

const rowOf = async (environment: CoreEnvironment, infoHash: string) => (await clientRows(environment)).find(row => row.hash === infoHash)

/** The kept row without the choice that is done; a torrent removed meanwhile stays removed, a newer choice stays */
async function choiceDone(environment: CoreEnvironment, infoHash: string, done?: FileChoice) {
    const row = await rowOf(environment, infoHash)
    if (!row?.choice || (done && JSON.stringify(row.choice) !== JSON.stringify(done))) return
    const { choice: _choice, again: _again, ...rest } = row
    await keep(environment, `${PREFIX}${infoHash}`, rest)
}

/**
 * Waits for the file list, then loads the files the row asks for by then (a second request may have added its own
 * meanwhile) → their bytes; null: nothing is left to choose.
 */
async function chooseKept(device: TorrentDevice, environment: CoreEnvironment, infoHash: string, more = false): Promise<number | null> {
    const files = await fileListOf(device, infoHash, environment)
    const choice = (await rowOf(environment, infoHash))?.choice
    if (!choice) return null
    const bytes = await chooseFiles(device, infoHash, files, choice, environment, more)
    await choiceDone(environment, infoHash, choice)
    return bytes
}

/** Files chosen for a torrent whose file list came only after the download's request */
async function chooseLater(device: TorrentDevice, environment: CoreEnvironment, status: TorrentDeviceStatus) {
    if (!choosing.has(status.infoHash) || !status.hasMetadata || status.error) return
    choosing.delete(status.infoHash)
    await chooseKept(device, environment, status.infoHash).catch(async error => {
        device.note?.(`torrent client: files could not be chosen later (${error instanceof Error ? error.message : String(error)})`)
        await choiceDone(environment, status.infoHash)
    })
    // the files are chosen (or could not be): now the torrent takes its turn in the queue
    await enqueue(device, status.infoHash)
}

/** Whether the session has the torrent; one it lost (its resume data is gone) is added again as it was, if the row says how */
async function isBack(device: TorrentDevice, row: ClientRow): Promise<boolean> {
    if (await device.status(row.hash).then(() => true, () => false)) return true
    if (!row.again) return false
    device.note?.("torrent client: the session lost a torrent, it is added again")
    return addTorrent(device, row.again.torrent, row.again.magnet, row.destination).then(hash => hash === row.hash, () => false)
}

/** Listens to the session while the client has torrents: the process is held exactly while one of them loads */
async function watchClient(device: TorrentDevice, environment: CoreEnvironment) {
    const rows = await clientRows(environment)
    for (const hash of known.keys()) if (!rows.some(row => row.hash === hash)) ends.forget(hash)
    known = new Map(rows.map(row => [row.hash, row]))
    if (known.size === 0) {
        unlisten?.()
        unlisten = null
        await hold(device, environment, false)
        return
    }
    unlisten ??= device.onStatus(statuses => {
        const torrents = torrentsOf(statuses, wordsOf(device))
        void hold(device, environment, torrents.some(torrent => isLoading(torrent.status) || torrent.status.state === "queued"))
        tell(device, environment, torrents)
        for (const torrent of torrents) if (choosing.has(torrent.hash)) void chooseLater(device, environment, torrent.status)
    })
    // at once as well, not only with the next status a second later
    let loading = false
    for (const hash of known.keys()) loading ||= await device.status(hash).then(status => isLoading(status) || status.state === "queued", () => false)
    await hold(device, environment, loading)
}

/**
 * At the app's start (the first status with the area on): the session starts when the client has torrents, the module
 * brings them back from their resume data, and they go on downloading. Unasked work, after the request.
 */
export function resumeClientAtStart(environment: CoreEnvironment): void {
    if (resumedAtStart || !environment.torrent || !environment.database) return
    resumedAtStart = true
    const work = async () => {
        const rows = await clientRows(environment)
        if (rows.length === 0) return
        const device = await deviceOf(environment)
        let back = 0
        for (const row of rows) {
            if (!(await isBack(device, row))) continue
            back++
            // its files are chosen first (chooseLater, which queues it)
            if (row.choice) {
                choosing.add(row.hash)
                continue
            }
            // the module no longer knows that a torrent paused before the restart belongs to the queue
            await enqueue(device, row.hash)
        }
        device.note?.(`torrent client: ${back} of ${rows.length} torrents back after the start`)
        await watchClient(device, environment)
    }
    setTimeout(() => void (environment.unasked ? environment.unasked("torrent client at start", work) : work()).catch(() => undefined), 0)
}

/* ---- GET /api/v1/torrent-client/list ---- */

/** The time left in the words the screen reads ("3 hours left", "No ETA") */
export function etaOf(status: TorrentDeviceStatus): string {
    const seconds = status.state === "downloading" ? secondsLeft(status) : null
    if (!seconds) return "No ETA"
    if (seconds < 60) return `${seconds} seconds left`
    if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes left`
    return `${Math.floor(seconds / 3600)} hours left`
}

/** The module's word for a torrent as the screen's status (TorrentClient_TorrentStatus) */
export function clientStatusOf(status: TorrentDeviceStatus): string {
    if (status.error) return "error"
    if (status.state === "paused") return "paused"
    if (status.state === "finished" || status.state === "seeding") return "seeding"
    if (status.state === "downloading") return "downloading"
    if (status.state === "queued") return "queued"
    // still without its file list, or its files are checked ("Preparing")
    return "other"
}

/** One torrent in the form of TorrentClient_Torrent */
export function clientTorrentOf(row: ClientRow, status: TorrentDeviceStatus | null): Json {
    const name = status?.name || row.name || row.hash
    return {
        name,
        hash: row.hash,
        seeds: status?.seeds ?? 0,
        upSpeed: `${amount(status?.upRate ?? 0)}/s`,
        downSpeed: `${amount(status?.downRate ?? 0)}/s`,
        progress: status ? Math.min(1, Math.max(0, status.progress)) : 0,
        size: amount(status?.bytesWanted ?? 0),
        eta: status ? etaOf(status) : "No ETA",
        status: status ? clientStatusOf(status) : "error",
        contentPath: `${row.destination.replace(/\/+$/, "")}/${name}`,
        peers: status?.peers ?? 0,
        ratio: 0,
        addedAt: row.addedAt,
        queueIndex: Math.max(0, status?.queuePosition ?? 0),
        forceStart: false,
        sequential: false,
        error: status ? status.error : "the torrent is no longer in the session",
    }
}

/** GET /api/v1/torrent-client/list → the client's torrents, `null` without any (as recorded) */
export async function torrentClientList(_request: CoreRequest, environment: CoreEnvironment): Promise<Json[] | null> {
    const rows = (await clientRows(environment)).filter(row => !removing.has(row.hash))
    if (rows.length === 0) return null
    const device = await deviceOf(environment)
    const list: Json[] = []
    for (const row of rows) list.push(clientTorrentOf(row, await device.status(row.hash).catch(() => null)))
    await watchClient(device, environment)
    return list
}

/* ---- POST /api/v1/torrent-client/action ---- */

/**
 * The title's folder of a torrent deleted with its files, once nothing is left in it: only below a library folder,
 * never the library folder itself nor one that another torrent loads into. The device looks again whether it is empty.
 */
async function removeTitleFolder(environment: CoreEnvironment, folder: string) {
    const inside = folder.replace(/\/+$/, "")
    const roots = await libraryFolders(environment)
    if (!environment.localFolders || roots.includes(inside) || !roots.some(root => inside.startsWith(`${root}/`))) return
    // also a folder that holds another torrent's or another library folder
    const used = [...(await clientRows(environment)).map(row => row.destination.replace(/\/+$/, "")), ...roots]
    if (used.some(path => path === inside || path.startsWith(`${inside}/`))) return
    await (await environment.localFolders()).removeEmptyFolder(inside)
}

/** POST /api/v1/torrent-client/action: pause, resume, remove (with its files), remove-keep-files → true */
export async function torrentClientAction(request: CoreRequest, environment: CoreEnvironment): Promise<true> {
    const body = isRecord(request.body) ? request.body : {}
    const action = typeof body.action === "string" ? body.action : ""
    // the phone has no file manager to open a folder in (the server opened one on the computer it ran on)
    if (action.startsWith("open")) throw new CoreError("opening a folder is not available on the phone", 400)
    if (!["pause", "resume", "remove", "remove-keep-files"].includes(action)) throw new CoreError(`the torrent client of the core does not know the action "${action}"`, 400)
    const hash = typeof body.hash === "string" ? body.hash.toLowerCase() : ""
    const row = await rowOf(environment, hash)
    if (!row) throw new CoreError("the torrent client has no such torrent", 404)
    const device = await deviceOf(environment)
    if (action === "pause" || action === "resume") {
        if (!device.setPaused) throw new CoreError("torrents cannot be paused here")
        // a resumed torrent takes its turn again, also when the start's enqueue has not come to it yet
        if (action === "resume") {
            await isBack(device, row)
            // its files are chosen first (chooseLater, which queues it)
            if (row.choice) choosing.add(hash)
            else await enqueue(device, hash)
        }
        await device.setPaused(hash, action === "pause")
    }
    else {
        removing.add(hash)
        try {
            await device.remove(hash, action === "remove")
            await keep(environment, `${PREFIX}${hash}`, null)
        }
        catch (error) {
            // a torrent the session lost is only forgotten; anything else stays and is told
            const text = error instanceof Error ? error.message : String(error)
            if (!/no such torrent/.test(text)) throw new CoreError(`the torrent could not be removed: ${text}`)
            await keep(environment, `${PREFIX}${hash}`, null)
        }
        finally {
            removing.delete(hash)
        }
        choosing.delete(hash)
        if (action === "remove") {
            // an empty folder left behind is no reason to call the removal failed
            await removeTitleFolder(environment, row.destination).catch(() => undefined)
            // the library still lists the files that are gone
            void refreshAfterDownload(environment, row.destination)
        }
    }
    await watchClient(device, environment)
    return true
}

/* ---- POST /api/v1/torrent-client/download ---- */

/** A folder the module can save to: an absolute path or a file:// address */
function folderOf(destination: unknown): string {
    const text = typeof destination === "string" ? destination.trim() : ""
    if (/^file:\/\/\//.test(text)) {
        try {
            return decodeURIComponent(text.slice("file://".length))
        }
        catch {
            return ""
        }
    }
    return text.startsWith("/") ? text : ""
}

/** `mediaId`: whose episodes `smart` names; `also`: an earlier choice still to be made, its files are loaded too */
type FileChoice = { smart: number[], deselected: number[], mediaId?: number, also?: FileChoice }

/** With `smartSelect` only the video files of the missing episodes, with `deselect` not those indices; null: the whole torrent */
function choiceOf(body: Json, mediaId: number): FileChoice | null {
    const smart = isRecord(body.smartSelect) && body.smartSelect.enabled === true && Array.isArray(body.smartSelect.missingEpisodeNumbers)
        ? (body.smartSelect.missingEpisodeNumbers as unknown[]).filter((value): value is number => typeof value === "number")
        : []
    const deselected = isRecord(body.deselect) && body.deselect.enabled === true && Array.isArray(body.deselect.indices)
        ? (body.deselect.indices as unknown[]).filter((value): value is number => typeof value === "number")
        : []
    return smart.length === 0 && deselected.length === 0 ? null : { smart, deselected, ...(mediaId ? { mediaId } : {}) }
}

/** The session's own priority of a file that is loaded */
const LOADED = 4

/** The torrent's file list; one the session had already may wait in the queue without it, and would never get it there */
async function fileListOf(device: TorrentDevice, infoHash: string, environment: CoreEnvironment): Promise<TorrentDeviceFile[]> {
    if (device.setQueued) {
        const status = await device.status(infoHash)
        if (status.state === "queued" && !status.hasMetadata) await device.setQueued(infoHash, false).catch(() => undefined)
    }
    return filesOf(device, infoHash, environment)
}

/** The files a choice and the ones before it name (indices); empty: none fits */
async function wantedOf(files: TorrentDeviceFile[], choice: FileChoice, environment: CoreEnvironment): Promise<Set<number>> {
    const { smart, deselected, mediaId, also } = choice
    let chosen = files
    if (smart.length > 0) {
        const read = files.filter(isVideo).map(file => ({ file, path: file.path, ...episodeOfName(file.path) }))
        const numbering = mediaId ? await numberingOf(environment, mediaId) : { episodeCount: 0, absoluteOffset: 0 }
        chosen = episodeFilesOf(read, smart, numbering).map(one => one.file)
    }
    const wanted = new Set(chosen.map(file => file.index))
    for (const index of deselected) wanted.delete(index)
    if (also) for (const index of await wantedOf(files, also, environment)) wanted.add(index)
    return wanted
}

/**
 * The files to load (choiceOf) → the bytes of the files loaded. `more`: the torrent loads chosen files already; these
 * come on top, and the ones chosen before go on.
 */
async function chooseFiles(device: TorrentDevice, infoHash: string, files: TorrentDeviceFile[], choice: FileChoice, environment: CoreEnvironment, more = false): Promise<number> {
    const wanted = await wantedOf(files, choice, environment)
    // nothing would be left: the whole torrent, rather than a download of nothing
    if (wanted.size === 0) {
        device.note?.(`torrent client: no file of ${files.length} fits the missing episodes, all are loaded`)
        for (const file of files) wanted.add(file.index)
    }
    const stream = runningTorrentStream()
    const playing = stream?.infoHash === infoHash ? stream.index : -1
    for (const file of files) {
        // with an earlier choice as well: that one may have switched files of this one off already
        if ((more || choice.also) && wanted.has(file.index) && file.index !== playing) await device.setFilePriority(infoHash, file.index, LOADED)
        if (!more && !wanted.has(file.index)) await device.setFilePriority(infoHash, file.index, 0)
    }
    device.note?.(`torrent client: ${wanted.size} of ${files.length} files chosen`)
    return files.filter(file => wanted.has(file.index)).reduce((sum, file) => sum + file.size, 0)
}

/** The free bytes of the phone's storage, as the Downloads tab shows them (OfflineDevice.freeBytes); null: not known */
async function freeBytesOf(environment: CoreEnvironment): Promise<number | null> {
    if (!environment.offline) return null
    try {
        const offline = await environment.offline()
        return offline.freeBytes ? await offline.freeBytes() : null
    }
    catch {
        return null
    }
}

/**
 * POST /api/v1/torrent-client/download: every torrent of the sheet into the destination (the anime's folder in the
 * library) → true. A torrent without magnet link and info hash is asked of its provider, as for a stream.
 * 4.2.0: what does not fit into the free storage is refused with the numbers before it loads (the whole torrent before
 * it starts, chosen files once their sizes are known); a file list that does not come within the patience leaves the
 * torrent loading ("Getting file list…"), its files are chosen once the list is there. The first torrent asks for the
 * permission to show notices.
 */
export async function torrentClientDownload(request: CoreRequest, environment: CoreEnvironment, finder?: TorrentFinder): Promise<true> {
    const body = isRecord(request.body) ? request.body : {}
    const torrents = Array.isArray(body.torrents) ? body.torrents.filter(isRecord) : []
    if (torrents.length === 0) throw new CoreError("no torrent chosen", 400)
    const folder = folderOf(body.destination)
    if (!folder) throw new CoreError("the destination must be a folder on the phone (a path starting with /)", 400)
    const mediaId = isRecord(body.media) && typeof body.media.id === "number" ? body.media.id : 0
    const device = await deviceOf(environment)
    const t = wordsOf(device)
    const before = await clientRows(environment)
    const choice = choiceOf(body, mediaId)
    const free = await freeBytesOf(environment)
    // the bytes of the sheet's torrents so far
    let planned = 0
    const add = async (chosen: Json) => {
        const { torrent, magnet } = await torrentOf({ torrent: chosen }, environment, finder)
        const listed = typeof torrent.size === "number" && torrent.size > 0 ? torrent.size : 0
        const named = /btih:([0-9a-f]{40})/i.exec(magnet)?.[1]?.toLowerCase() ?? (typeof torrent.infoHash === "string" ? torrent.infoHash.toLowerCase() : "")
        // in the list, but no longer in the session: added below as a new one
        const lost = !!(await rowOf(environment, named)) && !(await device.status(named).then(() => true, () => false))
        const rowBefore = async (hash: string) => lost && hash === named ? undefined : rowOf(environment, hash)
        if (!choice && free !== null && !(await rowBefore(named)) && planned + listed > free) throw new CoreError(spaceText(planned + listed, free, t), 507)
        let infoHash = await addTorrent(device, torrent, magnet, folder)
        const row = await rowBefore(infoHash)
        if (!row && await letGoOfPassing(device, infoHash)) infoHash = await addTorrent(device, torrent, magnet, folder)
        const streams = runningTorrentStream()?.infoHash === infoHash
        // files of it are switched off already: by an earlier choice, or by the stream that plays one of them
        const chosenBefore = row ? !row.choice : streams
        const more = chosenBefore && (await device.status(infoHash)).hasMetadata
        // stopped by the user, by "Stop sharing when finished" or by an error: asked for again it loads again. Without its
        // file list at once (stopped it would never get one), else once the files are chosen: a complete one is stopped again.
        const status = row ? await device.status(infoHash) : null
        let stopped = status !== null && (status.state === "paused" || !!status.error)
        const goOn = async () => {
            if (stopped) await device.setPaused?.(infoHash, false)
            stopped = false
        }
        if (!status?.hasMetadata) await goOn()
        // its end is told again, and the library reads the further files
        ends.forget(infoHash)
        ends.expect(infoHash)
        choosing.delete(infoHash)
        const destination = row?.destination ?? folder
        await keep(environment, `${PREFIX}${infoHash}`, {
            hash: infoHash,
            name: typeof torrent.name === "string" ? torrent.name : "",
            // the files of a torrent in the list stay where they are
            destination,
            mediaId,
            addedAt: new Date(environment.now()).toISOString(),
            // an earlier choice that still waits for the file list is not replaced
            ...(choice ? { choice: row?.choice ? { ...choice, also: row.choice } : choice } : {}),
            // with files switched off the session's own data alone knows which
            ...(more ? {} : { again: { torrent, magnet } }),
        })
        // the stream's torrent lies in the stream's folder, which is emptied
        if (!row && streams && device.moveStorage) await moveKept(device, environment, infoHash, folder)
        let bytes: number | null = null
        try {
            if (choice) {
                try {
                    bytes = await chooseKept(device, environment, infoHash, more)
                }
                catch (error) {
                    // no file list within the patience (a magnet without peers yet): it is in the list and goes on
                    if (!(error instanceof CoreError && error.status === 504)) throw error
                    if ((await rowOf(environment, infoHash))?.choice) choosing.add(infoHash)
                    device.note?.("torrent client: no file list yet, the files are chosen once it is there")
                }
            }
            else if (more) await chooseFiles(device, infoHash, await fileListOf(device, infoHash, environment), { smart: [], deselected: [] }, environment, true)
        }
        finally {
            // only now: queued before its file list, a magnet link behind `activeDownloads` running downloads would be
            // paused, get no list, and later load every file instead of the chosen ones. One still waiting for its
            // list is queued by chooseLater.
            if (!choosing.has(infoHash)) await enqueue(device, infoHash)
            await goOn()
        }
        // a new torrent whose chosen files do not fit goes again, before more than its first pieces came
        const fresh = !row && runningTorrentStream()?.infoHash !== infoHash
        if (bytes !== null && free !== null && fresh && planned + bytes > free) {
            await device.remove(infoHash, true).catch(() => undefined)
            await keep(environment, `${PREFIX}${infoHash}`, null)
            choosing.delete(infoHash)
            throw new CoreError(spaceText(planned + bytes, free, t), 507)
        }
        planned += bytes ?? listed
        // all of it is there already: no end is told later (tell), so the library reads its folder now
        if (await isDone(device, infoHash)) void refreshAfterDownload(environment, destination)
    }
    const failed: unknown[] = []
    try {
        for (const chosen of torrents) {
            try {
                await add(chosen)
            }
            catch (error) {
                // the others of the sheet are added all the same; without space none is
                if (error instanceof CoreError && error.status === 507) throw error
                failed.push(error)
            }
        }
    }
    finally {
        await watchClient(device, environment)
    }
    if (before.length === 0) void noticesOf(device)?.ask().catch(() => undefined)
    if (failed.length > 0) throw failed[0]
    return true
}

/* ---- POST /api/v1/torrentstream/keep (4.2.0, "Keep in library") ---- */

const isDone = (device: TorrentDevice, infoHash: string) => device.status(infoHash).then(status => status.state === "finished" || status.state === "seeding", () => false)

/** The files of the stream's torrent into the folder of its new row; a move that fails takes the row back (keepTorrentStream) */
async function moveKept(device: TorrentDevice, environment: CoreEnvironment, infoHash: string, folder: string) {
    try {
        await device.moveStorage?.(infoHash, folder)
    }
    catch (error) {
        await keep(environment, `${PREFIX}${infoHash}`, null)
        if (runningTorrentStream()?.infoHash !== infoHash) {
            await device.remove(infoHash, true).catch(() => undefined)
            if (!(await hasClientTorrents(environment))) await device.stop().catch(() => undefined)
        }
        await watchClient(device, environment)
        throw new CoreError(`the files could not be moved: ${error instanceof Error ? error.message : String(error)}`)
    }
}

/**
 * POST /api/v1/torrentstream/keep, the app's own: the running stream's torrent goes into the torrent client instead of
 * away with its files when the player closes, and its files move into the destination (the anime's folder in the
 * library, as the download sheet names it) → `{ hash, destination }`. The stream goes on all the while; its file
 * priorities stay as the stream set them (only the watched file, the others 0). The row comes first, so a player closed
 * during the move does not remove the torrent; a move that fails takes the row back (libtorrent leaves the files where
 * they were), and a stream that ended meanwhile then goes as it would have.
 */
export async function keepTorrentStream(request: CoreRequest, environment: CoreEnvironment): Promise<Json> {
    const body = isRecord(request.body) ? request.body : {}
    const folder = folderOf(body.destination)
    if (!folder) throw new CoreError("the destination must be a folder on the phone (a path starting with /)", 400)
    const stream = runningTorrentStream()
    if (!stream) throw new CoreError("no torrent stream is running", 409)
    const { infoHash } = stream
    const device = await deviceOf(environment)
    const rows = await clientRows(environment)
    const had = rows.find(row => row.hash === infoHash)
    if (had) return { hash: infoHash, destination: had.destination }
    if (!device.moveStorage) throw new CoreError("the files cannot be moved on this device")
    const file = (await device.files(infoHash)).find(one => one.index === stream.index)
    const free = await freeBytesOf(environment)
    if (file && free !== null && file.size > free) throw new CoreError(spaceText(file.size, free, wordsOf(device)), 507)
    const name = await device.status(infoHash).then(status => status.name ?? "", () => "")
    await keep(environment, `${PREFIX}${infoHash}`, { hash: infoHash, name, destination: folder, mediaId: stream.mediaId, addedAt: new Date(environment.now()).toISOString() })
    await moveKept(device, environment, infoHash, folder)
    device.note?.("torrent client: the stream's torrent was kept, its files moved")
    // already complete: no end is told later (tell), so the library reads its folder now
    if (await isDone(device, infoHash)) void refreshAfterDownload(environment, folder)
    await watchClient(device, environment)
    return { hash: infoHash, destination: folder }
}

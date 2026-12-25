// geschrieben nach: App-Code src/api/hooks/torrentstream.hooks.ts, handle-torrent-stream.ts und native-player.tsx (Ereignisse "open-and-await", "watch", "abort-open"), App-Typen TorrentStreamSettings, StartTorrentStreamInput, TorrentResult, BatchEpisodeFiles, BatchHistory, TorrentFilePreview, TorrentStreamStatus und PlaybackInfo (src/api/generated), Form der Aufzeichnungen TORRENTSTREAM.* vom 13.11.2026, eigenem $habari (extensions/helpers/prelude/habari.js, über library/local-files.ts) und docs/EIGENER-KERN.md §4q (Phase 6b-2); kein Server-Quelltext

import { listDataOf } from "../anilist/change-fields"
import { storedEntry } from "../anilist/store"
import { CoreError, errorText } from "../errors"
import { emitCoreEvent } from "../events"
import { parse } from "../extensions/helpers/prelude/habari"
import { animeWithEpisodes } from "../library/library"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { hasClientTorrents } from "./client"
import { isRecord, type Json, recordOf, whole } from "../values"
import { amount, isVideo, mimeOf, nameOf, type TorrentDevice, type TorrentDeviceFile, type TorrentDeviceStatus } from "./device"
import { addTorrent, filesOf, type TorrentFinder, torrentOf } from "./add"
import { applySavedSettings, batchKey, deviceOf, isClientTorrent, keep, kept, SETTINGS_KEY } from "./settings"
import { episodeOfName, fileChoiceOf, type FileWanted, type Numbering, positive } from "./files"

/*
 * Torrent streams without the server (area `torrent`): the torrent the app chose is added to the device's own session
 * (modules/core-torrent), the episode's file is picked by its name, and the app's player gets the address of the
 * module's outlet (`http://127.0.0.1:<port>/<token>/…`, with Range) the same way it gets a local file: as a
 * `native-player` "watch" message. One stream at a time; stopping it removes the torrent with what it loaded.
 *
 * Without a torrent and with `autoSelect` the core finds one itself (search.ts, rule in autoselect.ts), a
 * torrent without magnet link and info hash is asked of its provider, and the saved settings reach the session
 * (`sessionSettingsOf`). Not here: debrid.
 *
 * a stream's torrent the user kept from the player belongs to the torrent client (client.ts keepTorrentStream)
 * and is never removed with the stream; with `preloadNextStream` on, the next episode loads ahead (`preloadHearsPlayer`).
 */

/** Wanted at once when a stream starts: the first pieces of the file, and its last ones (an MP4's index, an MKV's cues) */
const FIRST_PIECES = 6
const LAST_PIECES = 2

/* ---- The stream ---- */

type Running = {
    infoHash: string
    index: number
    mediaId: number
    episodeNumber: number
    unlisten: () => void
    /** The id of the player's "watch": the player's status messages with it are this stream's */
    playerId: string
    /** for the next episode: the torrent's files, the season its name gives, whether the core picked the torrent */
    files: TorrentDeviceFile[]
    season: number
    autoSelected: boolean
    finder?: TorrentFinder
    /** Where the next episode comes from, once read (nextWayOf); null: not read yet */
    next: NextWay | null
    /** The session's last status of the torrent (once per second) */
    last: TorrentDeviceStatus | null
    /** "": not yet, "busy": under way, "done": started or nothing to do */
    preload: "" | "busy" | "done"
    /** When the settings or the network were last asked for the preload (they may say yes later) */
    preloadAskedAt: number
}

let running: Running | null = null
/** A torrent added only for its file list (the file chooser), not loaded */
let previewed: string | null = null
/** another torrent than the stream's, added ahead for the next episode; a stream of it takes it over */
let preloaded: string | null = null
/** The start under way; a newer one, a stop or the player closed while it loads puts another value here: it ends then */
let starting: { shown: boolean, infoHash?: string } | null = null
/** Torrents in the session only until their file list is read (`listOnly`); whoever takes one over takes it out of here */
let listing = new Set<string>()
/** One start after the other works on the session: a start that is over takes its torrent away before the next adds its own */
let sessionTurn: Promise<void> = Promise.resolve()

/** The season the torrent's name gives; 0: none, or several */
function seasonInName(torrent: { name?: unknown }): number {
    const seasons = (parse(typeof torrent.name === "string" ? torrent.name : "") as { season_number?: string[] }).season_number ?? []
    return seasons.length === 1 ? positive(seasons[0]) : 0
}

/** For tests: nothing runs, nothing was looked at, nothing is preloaded */
export function forgetTorrentStream() {
    running?.unlisten()
    running = null
    previewed = null
    preloaded = null
    starting = null
    listing = new Set()
    sessionTurn = Promise.resolve()
}

/** Whether a stream that runs or starts, or the next episode's preload, has the torrent */
const inUse = (infoHash: string) => running?.infoHash === infoHash || starting?.infoHash === infoHash || preloaded === infoHash

/**
 * For a download: a torrent only looked at or preloaded sits in the streaming folder with its files switched off, and
 * the session would hand it out as it is. It goes, so that the download adds it afresh → whether it did
 */
export async function letGoOfPassing(device: TorrentDevice, infoHash: string): Promise<boolean> {
    if (running?.infoHash === infoHash || starting?.infoHash === infoHash) return false
    const listed = listing.delete(infoHash)
    if (!listed && previewed !== infoHash && preloaded !== infoHash) return false
    if (previewed === infoHash) previewed = null
    if (preloaded === infoHash) preloaded = null
    await drop(device, infoHash)
    return true
}

/** The torrent preloaded for the next episode (tests, the log) */
export function preloadedTorrent(): string | null {
    return preloaded
}

/** The stream that runs, for the log and the checks: no address, no name */
export function runningTorrentStream(): { infoHash: string, index: number, mediaId: number, episodeNumber: number } | null {
    return running ? { infoHash: running.infoHash, index: running.index, mediaId: running.mediaId, episodeNumber: running.episodeNumber } : null
}

/**
 * What goes out once per second while a stream runs (`torrentstream-state`), from the torrent's adding on (the file list
 * wait included, `size` 0 until the file is chosen). No message of this kind was recorded: `status` has the fields of
 * the app's type Torrentstream_TorrentStatus plus `peers` and `downloadRate` (bytes per second) for the player's loading
 * screen (player/torrent-stream-state.ts), `state` is the module's word for the torrent.
 */
export function streamStateOf(status: TorrentDeviceStatus, size: number): Json {
    return {
        state: status.state,
        status: {
            uploadProgress: 0,
            downloadProgress: status.bytesDone,
            progressPercentage: Math.round(status.progress * 1000) / 10,
            downloadSpeed: `${amount(status.downRate)}/s`,
            uploadSpeed: `${amount(status.upRate)}/s`,
            size: amount(size),
            seeders: status.seeds,
            peers: status.peers,
            downloadRate: status.downRate,
        },
    }
}

async function drop(device: TorrentDevice, infoHash: string) {
    try {
        await device.remove(infoHash, true)
    }
    catch {
        // gone already
    }
}

/** A stream's torrent goes with its files, unless the torrent client has it (kept from the player, or downloaded) */
async function release(device: TorrentDevice, environment: CoreEnvironment, infoHash: string) {
    if (await isClientTorrent(environment, infoHash).catch(() => false)) return
    await drop(device, infoHash)
}

async function endRunning(device: TorrentDevice, environment: CoreEnvironment, except = "") {
    const old = running
    running = null
    old?.unlisten()
    if (old && old.infoHash !== except) await release(device, environment, old.infoHash)
}

/**
 * POST /api/v1/torrentstream/start: adds the torrent, picks the episode's file, pulls its start and its end, and hands
 * the outlet's address to the app's player ("watch") → true. `playbackType` "none"/"noneAndAwait" and `preload` only
 * prepare the stream. What the player shows while it waits ("open-and-await") are the core's own words.
 */
export async function startTorrentStream(request: CoreRequest, environment: CoreEnvironment, finder?: TorrentFinder): Promise<true> {
    const body = recordOf(request.body)
    const mediaId = whole(body.mediaId)
    const episodeNumber = whole(body.episodeNumber)
    if (!mediaId) throw new CoreError("mediaId must be a number", 400)
    const playback = typeof body.playbackType === "string" ? body.playbackType : "nativeplayer"
    if (playback === "externalPlayerLink") throw new CoreError("a torrent stream of the core is played by the app's own player only", 400)
    const device = await deviceOf(environment)
    const shown = (playback === "nativeplayer" || playback === "default") && body.preload !== true
    const tell = (text: string) => {
        if (shown) emitCoreEvent("native-player", { type: "open-and-await", payload: text })
    }
    let added = ""
    let unlisten: (() => void) | null = null
    let endTurn = () => {}
    const mine: NonNullable<typeof starting> = { shown }
    // one that only prepares never ends the one the user waits for
    if (shown || !starting?.shown) starting = mine
    const wanted = () => starting === mine
    const stillWanted = () => {
        if (!wanted()) throw new CoreError("the torrent is no longer wanted")
    }
    try {
        if (!isRecord(body.torrent)) tell("Looking for a torrent…")
        const { torrent, magnet } = await torrentOf(body, environment, finder)
        stillWanted()
        const turn = sessionTurn
        sessionTurn = new Promise(resolve => { endTurn = resolve })
        await turn
        stillWanted()
        await applySavedSettings(device, environment)
        tell("Adding the torrent…")
        const infoHash = await addTorrent(device, torrent, magnet)
        added = infoHash
        mine.infoHash = infoHash
        listing.delete(infoHash)
        stillWanted()
        await endRunning(device, environment, infoHash)
        if (previewed && previewed !== infoHash) await release(device, environment, previewed)
        previewed = null
        // a torrent preloaded for this episode is taken over; one for another episode goes
        if (preloaded && preloaded !== infoHash) await release(device, environment, preloaded)
        preloaded = null

        // the state from here on, so the player shows peers and seeders while the file list comes as well
        let size = 0
        unlisten = device.onStatus(statuses => {
            const mine = statuses.find(status => status.infoHash === infoHash)
            if (!mine) return
            if (running?.infoHash === infoHash) running.last = mine
            emitCoreEvent("torrentstream-state", streamStateOf(mine, size))
        })

        tell("Waiting for the torrent's file list…")
        const files = await filesOf(device, infoHash, environment, wanted)
        const wantedFile: FileWanted = { fileIndex: body.fileIndex, episodeNumber, season: seasonInName(torrent) }
        // a collection the user chose no file of: the anime's episode count and earlier seasons (absolute numbering)
        const collection = typeof body.fileIndex !== "number" && files.filter(isVideo).length > 1
        const choice = fileChoiceOf(files, collection ? { ...wantedFile, ...await numberingOf(environment, mediaId) } : wantedFile)
        stillWanted()
        if (!choice) throw new CoreError(`no file of the torrent fits episode ${episodeNumber}`, 404)
        const chosen = choice.file
        size = chosen.size
        device.note?.(`file ${chosen.index} of ${files.length} chosen for episode ${episodeNumber}: ${choice.how}`)

        tell("Loading the start of the episode…")
        // a torrent of the torrent client keeps the files it loads (kept from the player, or downloaded)
        const inClient = await isClientTorrent(environment, infoHash)
        for (const file of files) {
            if (!inClient && file.index !== chosen.index) await device.setFilePriority(infoHash, file.index, 0)
        }
        await device.setFilePriority(infoHash, chosen.index, 7)
        await device.setSequential(infoHash, true)
        await device.setPieceDeadlines(infoHash, chosen.pieceStart, FIRST_PIECES, 0, 250)
        await device.setPieceDeadlines(infoHash, Math.max(chosen.pieceStart, chosen.pieceEnd - (LAST_PIECES - 1)), LAST_PIECES, 1000, 250)
        const address = await device.serve(infoHash, chosen.index)

        const videos = files.filter(isVideo)
        if (videos.length > 1) {
            await keep(environment, batchKey(mediaId), {
                torrent,
                metadata: { ...parse(typeof torrent.name === "string" ? torrent.name : "") },
                batchEpisodeFiles: {
                    current: chosen.index,
                    currentEpisodeNumber: episodeNumber,
                    currentAniDBEpisode: typeof body.aniDBEpisode === "string" ? body.aniDBEpisode : "",
                    files: videos.map(file => ({ index: file.index, path: file.path, name: nameOf(file.path), episodeNumber: episodeOfName(file.path).episode })),
                },
            })
        }

        const extras = shown ? await playerExtrasOf(environment, mediaId, episodeNumber) : {}
        // from here to "watch" without a wait: a start that is over never reaches the player
        stillWanted()
        const playerId = `core-torrent-${environment.now()}`
        running = {
            infoHash, index: chosen.index, mediaId, episodeNumber, unlisten, playerId,
            files, season: wantedFile.season ?? 0, autoSelected: !isRecord(body.torrent), finder,
            next: null, last: null, preload: "", preloadAskedAt: Number.NEGATIVE_INFINITY,
        }

        if (shown) {
            emitCoreEvent("native-player", {
                type: "watch",
                payload: {
                    id: playerId,
                    streamType: "torrent",
                    streamPath: chosen.path,
                    mimeType: mimeOf(chosen.path),
                    streamUrl: address,
                    contentLength: chosen.size,
                    ...extras,
                    isNakamaWatchParty: false,
                },
            })
        }
        return true
    }
    catch (error) {
        // a stream that never ran stops its state here; a running one in endRunning
        if (unlisten && running?.unlisten !== unlisten) unlisten()
        if (running?.infoHash === added) await endRunning(device, environment)
        else if (added) await release(device, environment, added)
        // closed, or another stream took its place: nobody waits for this one, and its failure is not the other's
        if (!wanted()) return true
        if (shown) emitCoreEvent("native-player", { type: "abort-open", payload: errorText(error) })
        throw error
    }
    finally {
        if (wanted()) starting = null
        endTurn()
    }
}

/**
 * The anime's number of episodes as the core knows it (0: unknown) and the episodes of its earlier seasons (the
 * metadata's absolute number of episode 1, less 1, as the entry's `absoluteOffset`, library.ts); both 0 when unknown
 */
export async function numberingOf(environment: CoreEnvironment, mediaId: number): Promise<Numbering> {
    const built = await animeWithEpisodes(environment, mediaId).catch(() => null)
    const first = isRecord(built?.metadata?.episodes) ? built.metadata.episodes["1"] : null
    return {
        episodeCount: positive(built?.media.episodes),
        absoluteOffset: isRecord(first) ? Math.max(0, positive(first.absoluteEpisodeNumber) - 1) : 0,
        entrySeason: isRecord(first) ? positive(first.seasonNumber) : 0,
    }
}

/**
 * Title and episode for the player's top line. Without the anime's episodes (AniList and the metadata not to be had, or
 * an episode they do not know yet) the numbers alone: the player's messages carry them, and the progress hangs on them.
 */
export async function playerExtrasOf(environment: CoreEnvironment, mediaId: number, episodeNumber: number): Promise<Json> {
    const built = await animeWithEpisodes(environment, mediaId).catch(() => null)
    const entry = built ? await storedEntry(await environment.database(), "ANIME", mediaId).catch(() => null) : null
    const episode = built?.episodes.find(one => one.episodeNumber === episodeNumber && one.type === "main") ?? built?.episodes.find(one => one.episodeNumber === episodeNumber)
    const known = positive(built?.media.episodes)
    const numbered = episodeNumber > 0 && (known === 0 || episodeNumber <= known)
    return {
        ...(entry ? { entryListData: listDataOf(entry) } : {}),
        ...(episode ? { episode } : numbered ? { episode: { type: "main", displayTitle: `Episode ${episodeNumber}`, episodeNumber, progressNumber: episodeNumber } } : {}),
        media: built?.media ?? { id: mediaId },
    }
}

/** POST /api/v1/torrentstream/stop: the stream's torrent is removed with what it loaded, the session ends → true */
export async function stopTorrentStream(_request: CoreRequest, environment: CoreEnvironment): Promise<true> {
    const device = await deviceOf(environment)
    starting = null
    await sessionTurn
    // a stream started meanwhile ends what was there before it by itself
    const another = () => starting !== null
    if (another()) return true
    await endRunning(device, environment)
    if (previewed) await release(device, environment, previewed)
    previewed = null
    if (preloaded) await release(device, environment, preloaded)
    preloaded = null
    // the torrent client's downloads run in the same session: it ends only without them
    if (!(await hasClientTorrents(environment)) && !another()) await device.stop()
    return true
}

/**
 * Whether a message of the app's player (videocore) closes the core's torrent stream: the player was closed
 * ("video-terminated") on a torrent stream with the area `torrent` on. Goes to the core whether or not the area
 * `playback` hears the player (playback.ts tellPlayer), since only the core knows its stream.
 */
function closesTorrentStream(message: { type: string, payload?: unknown }): boolean {
    return message.type === "video-terminated" && isRecord(message.payload) && message.payload.playbackType === "torrent"
}

/**
 * The player closed the torrent stream: like `stop`, the torrent is removed with what it loaded (a torrent the user kept
 * stays in the torrent client) and the session ends. the player's status of the stream may start the preload of
 * the next episode (`preloadHearsPlayer`).
 */
export async function torrentHearsPlayer(message: { type: string, payload?: unknown }, environment: CoreEnvironment): Promise<string> {
    if (message.type === "video-terminated" && starting?.shown) {
        // the player names no stream while it waits for one; a name is the goodbye of the stream before, which the start ends
        if (isRecord(message.payload) && message.payload.id) return ""
        await stopTorrentStream({ path: {}, query: undefined, body: undefined } as CoreRequest, environment)
        return "torrent stream cancelled while it was loading"
    }
    if (!closesTorrentStream(message)) return preloadHearsPlayer(message, environment)
    if (!running && !previewed && !preloaded) return ""
    const keptOne = running ? await isClientTorrent(environment, running.infoHash).catch(() => false) : false
    await stopTorrentStream({ path: {}, query: undefined, body: undefined } as CoreRequest, environment)
    return keptOne ? "torrent stream stopped, its torrent stays in the torrent client" : "torrent stream stopped, its torrent removed with its files"
}

/* ---- the next episode, loaded ahead ("Preload the next episode", `preloadNextStream`) ---- */

/** The share of the episode watched from which the next one may load */
export const PRELOAD_AT = 0.9
/** The settings or the network said no: asked again after this long at the soonest */
export const PRELOAD_RETRY_MS = 30_000
/** libtorrent's lowest priority that loads: below every file of a stream (7) and of a download (4) */
export const PRELOAD_PRIORITY = 1

/** Where the next episode comes from: a file of the stream's torrent, another torrent the core picks, or nowhere */
type NextWay = { kind: "same", index: number } | { kind: "other", numbering: Numbering } | { kind: "none" }

/**
 * Whether the next episode may start loading. The stream's own torrent: once its file is loaded, or from 90 % watched
 * (the next file's priority is below the stream's, so it only takes what the stream leaves). Another torrent: from 90 %
 * watched and only once the stream's file is loaded, so the second torrent never takes bandwidth the stream still needs.
 */
export function preloadDue(kind: NextWay["kind"], watched: number, loaded: boolean): boolean {
    if (kind === "same") return loaded || watched >= PRELOAD_AT
    if (kind === "other") return loaded && watched >= PRELOAD_AT
    return false
}

/** Whether the session has all of the torrent the stream wants */
export const allLoaded = (status: TorrentDeviceStatus | null) => !!status && status.bytesWanted > 0 && status.bytesDone >= status.bytesWanted

/**
 * Why nothing may be preloaded now ("": it may): the setting is off, or the phone is on mobile data or a network it has
 * not told about. A start over mobile data asks the user first (metered-guard.tsx); a preload cannot ask, so it waits.
 */
async function preloadRefusal(environment: CoreEnvironment): Promise<string> {
    if ((await kept(environment, SETTINGS_KEY))?.preloadNextStream !== true) return "off"
    const network = environment.offline ? await environment.offline().then(device => device.network()).catch(() => null) : null
    if (!network?.known || !network.connected) return "the network is not known"
    if (network.metered) return "mobile data"
    return ""
}

/** The next episode's way: its file in the stream's torrent, else (the core picked the torrent) another torrent */
async function nextWayOf(now: Running, environment: CoreEnvironment): Promise<NextWay> {
    const episode = now.episodeNumber + 1
    const wanted: FileWanted = { episodeNumber: episode, season: now.season }
    let known: Numbering | null = null
    const numbering = async () => known ??= await numberingOf(environment, now.mediaId)
    const choice = fileChoiceOf(now.files, now.files.filter(isVideo).length > 1 ? { ...wanted, ...await numbering() } : wanted)
    if (choice && choice.file.index !== now.index) return { kind: "same", index: choice.file.index }
    if (!now.autoSelected || !now.finder) return { kind: "none" }
    const numbers = await numbering()
    // the last episode has no next one
    if (numbers.episodeCount > 0 && episode > numbers.episodeCount) return { kind: "none" }
    return { kind: "other", numbering: numbers }
}

/**
 * The player's status of the running stream (`video-status` and the like, with `currentTime` and `duration`): when the
 * next episode is due (preloadDue) and may load (preloadRefusal), it starts loading in the background. Never touches the
 * running stream's torrent beyond the next file's low priority, never ends it. → a line for the log ("": nothing).
 */
async function preloadHearsPlayer(message: { type: string, payload?: unknown }, environment: CoreEnvironment): Promise<string> {
    const now = running
    const payload = isRecord(message.payload) ? message.payload : null
    if (!now || now.preload !== "" || !payload || payload.id !== now.playerId) return ""
    const { currentTime, duration } = payload
    if (typeof currentTime !== "number" || typeof duration !== "number" || !Number.isFinite(currentTime) || !(duration > 0)) return ""
    const watched = currentTime / duration
    const loaded = allLoaded(now.last)
    // neither way is due yet
    if (!loaded && watched < PRELOAD_AT) return ""
    now.preload = "busy"
    try {
        now.next ??= await nextWayOf(now, environment)
        if (now.next.kind === "none") {
            now.preload = "done"
            return ""
        }
        if (!preloadDue(now.next.kind, watched, loaded) || environment.now() - now.preloadAskedAt < PRELOAD_RETRY_MS) {
            now.preload = ""
            return ""
        }
        now.preloadAskedAt = environment.now()
        const refusal = await preloadRefusal(environment)
        if (refusal) {
            now.preload = ""
            return refusal === "off" ? "" : `next episode not preloaded: ${refusal}`
        }
    }
    catch (error) {
        now.preload = ""
        throw error
    }
    const way = now.next
    const work = async () => {
        try {
            if (way.kind === "same") await preloadSameTorrent(now, way.index, environment)
            else if (way.kind === "other") await preloadOtherTorrent(now, way.numbering, environment)
        }
        catch (error) {
            (await deviceOf(environment).catch(() => null))?.note?.(`next episode not preloaded (${errorText(error)})`)
        }
        finally {
            now.preload = "done"
        }
    }
    void (environment.unasked ? environment.unasked("torrent preload", work) : work()).catch(() => undefined)
    return way.kind === "same" ? `preloading the next episode: file ${way.index} of the stream's torrent` : "preloading the next episode: looking for its torrent"
}

/** The next episode is a file of the stream's own torrent: only that file is wanted, at the lowest priority */
async function preloadSameTorrent(now: Running, index: number, environment: CoreEnvironment): Promise<void> {
    if (running !== now) return
    const device = await deviceOf(environment)
    await device.setFilePriority(now.infoHash, index, PRELOAD_PRIORITY)
    device.note?.(`next episode: file ${index} of the stream's torrent at the lowest priority`)
}

/**
 * The next episode needs another torrent: the one the core's auto select picks for it (the player's next episode picks it
 * the same way), added beside the stream into the streams' folder, with only the episode's file wanted at the lowest
 * priority. The stream's torrent stays as it is. A stream that ends meanwhile takes the preload with it.
 */
async function preloadOtherTorrent(now: Running, numbering: Numbering, environment: CoreEnvironment): Promise<void> {
    const episode = now.episodeNumber + 1
    const { torrent, magnet } = await torrentOf({ autoSelect: true, mediaId: now.mediaId, episodeNumber: episode }, environment, now.finder)
    if (running !== now) return
    const device = await deviceOf(environment)
    const infoHash = await addTorrent(device, torrent, magnet)
    // the stream's own torrent after all (its file was not found by name), or one the torrent client has: left as it is
    if (infoHash === now.infoHash || await isClientTorrent(environment, infoHash)) return
    if (running !== now) {
        await release(device, environment, infoHash)
        return
    }
    if (preloaded && preloaded !== infoHash) await release(device, environment, preloaded)
    preloaded = infoHash
    let files: TorrentDeviceFile[]
    try {
        // asked no more once the preload is gone (a stopped session is not started again for it)
        files = await filesOf(device, infoHash, environment, () => preloaded === infoHash)
    }
    catch (error) {
        if (preloaded === infoHash) {
            preloaded = null
            await release(device, environment, infoHash)
        }
        throw error
    }
    const choice = fileChoiceOf(files, { episodeNumber: episode, season: seasonInName(torrent), ...numbering })
    // a stream took the torrent over meanwhile (it sets the priorities itself), or the player closed
    if (preloaded !== infoHash) return
    if (!choice) {
        preloaded = null
        await release(device, environment, infoHash)
        device.note?.(`next episode not preloaded: no file of the torrent fits episode ${episode}`)
        return
    }
    for (const file of files) {
        if (preloaded !== infoHash) return
        await device.setFilePriority(infoHash, file.index, file.index === choice.file.index ? PRELOAD_PRIORITY : 0)
    }
    if (preloaded !== infoHash) return
    await device.setSequential(infoHash, true)
    device.note?.(`next episode: file ${choice.file.index} of another torrent at the lowest priority`)
}

/**
 * POST /api/v1/torrentstream/torrent-file-previews: the video files of a torrent for the file chooser, each with the
 * episode its name numbers. The torrent is added for its file list only: nothing of it is loaded until a stream starts.
 * each file with its `size`. `listOnly` (the download sheet's file choice): the torrent goes again as soon as its
 * list is read, so the download adds it afresh into the anime's folder. A torrent the stream, the next-episode preload or
 * the torrent client has keeps its priorities either way.
 */
export async function torrentFilePreviews(request: CoreRequest, environment: CoreEnvironment, finder?: TorrentFinder): Promise<Json[]> {
    const body = recordOf(request.body)
    const episodeNumber = whole(body.episodeNumber)
    const { torrent, magnet } = await torrentOf({ ...body, autoSelect: false }, environment, finder)
    const device = await deviceOf(environment)
    await applySavedSettings(device, environment)
    const infoHash = await addTorrent(device, torrent, magnet)
    const inClient = await isClientTorrent(environment, infoHash).catch(() => false)
    const held = inClient || inUse(infoHash)
    const passing = body.listOnly === true && !held && previewed !== infoHash
    if (!held && !passing) {
        if (previewed && previewed !== infoHash) await drop(device, previewed)
        previewed = infoHash
    }
    if (passing) listing.add(infoHash)
    // a stream or a download may take the torrent over while its list is waited for
    const ours = () => !held && !inUse(infoHash) && (passing ? listing.has(infoHash) : previewed === infoHash)
    try {
        const files = await filesOf(device, infoHash, environment)
        for (const file of files) {
            if (!ours()) break
            await device.setFilePriority(infoHash, file.index, 0)
        }
        return files.filter(isVideo).map(file => {
            const name = nameOf(file.path)
            const { episode } = episodeOfName(file.path)
            return {
                path: file.path,
                displayPath: file.path.slice(0, Math.max(0, file.path.length - name.length - 1)),
                displayTitle: episode ? `Episode ${episode}` : name,
                episodeNumber: episode,
                relativeEpisodeNumber: episode,
                isLikely: episode !== 0 && episode === episodeNumber,
                index: file.index,
                size: file.size,
            }
        })
    }
    catch (error) {
        // without its list it would load everything once the list comes, unseen
        if (!passing && ours()) {
            previewed = null
            await drop(device, infoHash)
        }
        throw error
    }
    finally {
        const letGo = passing && ours()
        if (passing) listing.delete(infoHash)
        if (letGo) {
            await drop(device, infoHash)
            // the session ends when nothing else is in it, as after a stream
            if (!running && !starting && !previewed && !preloaded && !(await hasClientTorrents(environment).catch(() => true)) && !starting) await device.stop().catch(() => undefined)
        }
    }
}

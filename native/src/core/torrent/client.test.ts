// geschrieben nach: Form der Aufzeichnungen TORRENT_CLIENT.GetActiveTorrentList (leere Liste: data null), TorrentClientAction und TorrentClientDownload vom 13.11.2026 (nur Feldnamen und Arten), App-Typ ClientTorrent und App-Code torrent-downloads.tsx / torrent-search-phone.tsx; das Gerät (Torrent-Sitzung mit Resume-Daten) ist hier ein Test-Double, kein Netz, kein Torrent

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { coreAnswerFor } from "../index"
import type { CoreEnvironment } from "../registry"
import { clientStatusOf, etaOf, forgetTorrentClient, resumeClientAtStart } from "./client"
import { settingsSections } from "../database/schema"
import type { TorrentDevice, TorrentDeviceFile, TorrentDeviceStatus, TorrentLimits } from "./device"
import { forgetTorrentStream } from "./torrent"
import { limitsOf } from "./settings"
import type { OngoingNotice, TorrentNotices } from "./torrent-notice"

type Json = Record<string, unknown>

/** The fields of ClientTorrent and their kinds (`addedAt` optional) */
const TORRENT_FIELDS: Record<string, string> = {
    name: "string", hash: "string", seeds: "number", upSpeed: "string", downSpeed: "string", progress: "number", size: "string", eta: "string",
    status: "string", contentPath: "string", peers: "number", ratio: "number", addedAt: "string", queueIndex: "number", forceStart: "boolean", sequential: "boolean", error: "string",
}
const STATUSES = ["downloading", "seeding", "paused", "other", "stopped", "queued", "error"]

const BATCH = "ab".repeat(20)
const SINGLE = "cd".repeat(20)
const FILES: TorrentDeviceFile[] = [
    { index: 0, path: "Show/[Group] Show - 01 [1080p].mkv", size: 900, pieceStart: 0, pieceEnd: 9 },
    { index: 1, path: "Show/[Group] Show - 02 [1080p].mkv", size: 900, pieceStart: 9, pieceEnd: 19 },
    { index: 2, path: "Show/[Group] Show - 03 [1080p].mkv", size: 950, pieceStart: 19, pieceEnd: 29 },
    { index: 3, path: "Show/Extras/[Group] Show - NCOP1 [1080p].mkv", size: 100, pieceStart: 29, pieceEnd: 30 },
]

/** What the module keeps on its disk across restarts: the resume data of every torrent */
type Saved = { folder: string, paused: boolean, priorities: Record<number, number>, state: string }
let disk = new Map<string, Saved>()
let calls: string[] = []
let held: boolean[] = []
let listeners: ((statuses: TorrentDeviceStatus[]) => void)[] = []
let clock = 0
let database: Promise<CoreDatabase> | null = null
/** Whether the session has the torrents' file lists (false: a magnet without peers yet) */
let metadata = true
/** The phone's free bytes (null: not known) */
let free: number | null = null
/** What the device's notices got (torrent-notice.ts) */
let updates: OngoingNotice[] = []
let ends: string[] = []
let asks = 0

/** The device with its notices, in English */
function withNotices(device: TorrentDevice): TorrentDevice {
    const notices: TorrentNotices = {
        t: english => english,
        update: async notice => {
            updates.push(notice)
            return true
        },
        end: async (_hash, title) => {
            ends.push(title)
            return true
        },
        ask: async () => void asks++,
    }
    return Object.assign(device, { notices })
}

/** One run of the app: a session that brings back what the disk holds when it is first used */
function deviceRun(): TorrentDevice {
    let session: Map<string, Saved> | null = null
    const open = () => session ??= new Map([...disk].map(([hash, saved]) => [hash, saved]))
    const one = (infoHash: string) => {
        const found = open().get(infoHash)
        if (!found) throw new Error("ERR_TORRENT: the session has no such torrent")
        return found
    }
    const statusOf = (infoHash: string): TorrentDeviceStatus => {
        const saved = one(infoHash)
        return {
            infoHash, name: infoHash === BATCH ? "[Group] Show (01-03)" : "Single", state: saved.paused ? "paused" : metadata ? saved.state : "metadata", error: "", hasMetadata: metadata,
            progress: saved.state === "seeding" ? 1 : 0.5, downRate: saved.paused ? 0 : 1_000_000, upRate: 0, peers: 1, seeds: 1, bytesDone: 500_000_000, bytesWanted: 1_000_000_000,
        }
    }
    const add = (uri: string, folder?: string) => {
        const infoHash = /btih:([0-9a-f]{40})/.exec(uri)?.[1] ?? BATCH
        calls.push(`add ${infoHash.slice(0, 2)} ${folder ?? "-"}`)
        if (!open().has(infoHash)) {
            const saved = { folder: folder ?? "/cache", paused: false, priorities: {}, state: "downloading" }
            open().set(infoHash, saved)
            disk.set(infoHash, saved)
        }
        return infoHash
    }
    return {
        addMagnet: async (uri, folder) => add(uri, folder),
        files: async infoHash => (one(infoHash), infoHash === BATCH ? FILES : [FILES[0]]),
        status: async infoHash => statusOf(infoHash),
        setFilePriority: async (infoHash, index, priority) => {
            one(infoHash).priorities[index] = priority
            calls.push(`priority ${index}=${priority}`)
        },
        setSequential: async () => undefined,
        setPaused: async (infoHash, paused) => {
            one(infoHash).paused = paused
            calls.push(`${paused ? "pause" : "resume"} ${infoHash.slice(0, 2)}`)
        },
        setQueued: async (infoHash, queued) => {
            one(infoHash)
            calls.push(`${queued ? "queue" : "unqueue"} ${infoHash.slice(0, 2)}`)
        },
        setPieceDeadlines: async () => undefined,
        serve: async () => "",
        remove: async (infoHash, deleteFiles) => {
            one(infoHash)
            open().delete(infoHash)
            disk.delete(infoHash)
            calls.push(`remove ${infoHash.slice(0, 2)} ${deleteFiles}`)
        },
        stop: async () => void calls.push("stop"),
        onStatus: listener => {
            listeners.push(listener)
            return () => void (listeners = listeners.filter(other => other !== listener))
        },
        keepRunning: async on => {
            held.push(on)
            return true
        },
        wait: async ms => void (clock += ms),
    }
}

let current: TorrentDevice = deviceRun()

const environment = {
    fetch: async (url: string) => {
        throw new TypeError(`no network in tests: ${url}`)
    },
    secret: async () => null,
    server: async () => {
        throw new Error("the server is not asked")
    },
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    pause: async () => undefined,
    torrent: async () => current,
    offline: async () => ({ freeBytes: async () => free }),
} as unknown as CoreEnvironment

const ask = (method: string, endpoint: string, body?: unknown) => {
    const answer = coreAnswerFor(method, `/api/v1/torrent-client/${endpoint}`)
    if (!answer) throw new Error(`not answered by the core: ${endpoint}`)
    return answer({ query: undefined, body }, environment) as Promise<unknown>
}
const list = () => ask("GET", "list") as Promise<Json[] | null>
const act = (hash: string, action: string) => ask("POST", "action", { hash, action })
const download = (more: Json = {}) => ask("POST", "download", {
    torrents: [{ name: "[Group] Show (01-03)", infoHash: BATCH, provider: "test" }],
    destination: "/storage/emulated/0/Anime/Show",
    smartSelect: { enabled: true, missingEpisodeNumbers: [2, 3] },
    media: { id: 4242 },
    ...more,
})
const settled = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
    forgetDatabases()
    database = null
    clock = 1_700_000_000_000
    disk = new Map()
    calls = []
    held = []
    listeners = []
    metadata = true
    free = null
    updates = []
    ends = []
    asks = 0
    current = deviceRun()
    forgetTorrentStream()
    forgetTorrentClient()
})
afterEach(() => {
    forgetTorrentClient()
})

describe("torrent client in the core", () => {
    it("answers an empty list as recorded (data null) without starting a session", async () => {
        expect(await list()).toBeNull()
        expect(calls).toEqual([])
    })

    it("downloads into the library's folder with only the missing episodes, listed in the app's form", async () => {
        expect(await download()).toBe(true)
        // queued last, when its files are chosen
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show", "priority 0=0", "priority 3=0", "queue ab"])
        const [torrent] = (await list())!
        expect(Object.keys(torrent).sort()).toEqual(Object.keys(TORRENT_FIELDS).sort())
        for (const [field, kind] of Object.entries(TORRENT_FIELDS)) expect(typeof torrent[field], field).toBe(kind)
        expect(torrent).toMatchObject({ hash: BATCH, name: "[Group] Show (01-03)", status: "downloading", progress: 0.5, size: "1.0 GB", contentPath: "/storage/emulated/0/Anime/Show/[Group] Show (01-03)" })
        expect(torrent.eta).toMatch(/^(\d+) (hour|minute|second)s? left$/)
        // the process is held while it loads
        expect(held).toEqual([true])
    })

    it("adds a torrent afresh into the folder when the stream's file chooser still had it", async () => {
        const previews = coreAnswerFor("POST", "/api/v1/torrentstream/torrent-file-previews")!
        await previews({ query: undefined, body: { torrent: { infoHash: BATCH }, episodeNumber: 1 } }, environment)
        expect(disk.get(BATCH)).toMatchObject({ folder: "/cache", priorities: { 0: 0, 1: 0 } })
        await download({ smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        expect(disk.get(BATCH)).toMatchObject({ folder: "/storage/emulated/0/Anime/Show", priorities: {} })
    })

    it("loads further files of a torrent it has, and goes on with the ones chosen before", async () => {
        await download()
        expect(disk.get(BATCH)!.priorities).toEqual({ 0: 0, 3: 0 })
        await download({ smartSelect: { enabled: true, missingEpisodeNumbers: [1] } })
        expect(disk.get(BATCH)!.priorities).toEqual({ 0: 4, 3: 0 })
        await download({ smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        expect(Object.values(disk.get(BATCH)!.priorities)).not.toContain(0)
    })

    it("a stopped torrent loads again when further files of it are downloaded", async () => {
        await download()
        // stopped by the user, or by "Stop sharing when finished" at its end
        await act(BATCH, "pause")
        calls = []
        await download({ smartSelect: { enabled: true, missingEpisodeNumbers: [1] } })
        expect((await list())![0].status).toBe("downloading")
        // resumed after the files are chosen: before, the core would find it complete and stop it again
        expect(calls.slice(-2)).toEqual(["queue ab", "resume ab"])
        // without a file list it is resumed first: a stopped torrent never gets one
        await act(BATCH, "pause")
        metadata = false
        calls = []
        await download({ smartSelect: { enabled: true, missingEpisodeNumbers: [1] } })
        expect(calls.filter(call => call !== "add ab /storage/emulated/0/Anime/Show")[0]).toBe("resume ab")
        expect((await list())![0].status).toBe("other")
    })

    it("pauses, resumes and removes with or without the files", async () => {
        await download({ smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        await download({ torrents: [{ name: "Single", infoHash: SINGLE }] })
        expect(await act(BATCH, "pause")).toBe(true)
        expect((await list())!.map(torrent => torrent.status)).toEqual(["paused", "downloading"])
        await act(BATCH, "resume")
        expect((await list())![0].status).toBe("downloading")
        await act(BATCH, "remove")
        await act(SINGLE, "remove-keep-files")
        expect(calls.filter(call => /^(pause|resume|remove)/.test(call))).toEqual(["pause ab", "resume ab", "remove ab true", "remove cd false"])
        expect(await list()).toBeNull()
    })

    it("a torrent whose files are still being deleted is gone from the list, not failed; it is back when the removal fails", async () => {
        await download()
        await download({ torrents: [{ name: "Single", infoHash: SINGLE }] })
        let finish: (error?: Error) => void = () => undefined
        // the session forgets the torrent at once, the disk answers later
        const run = current
        current = {
            ...run, status: async hash => {
                if (hash === BATCH) throw new Error("ERR_TORRENT: the session has no such torrent")
                return run.status(hash)
            },
            remove: () => new Promise<void>((resolve, reject) => { finish = error => error ? reject(error) : resolve() }),
        }
        const removal = act(BATCH, "remove").catch(error => error)
        await settled()
        await settled()
        expect((await list())!.map(torrent => torrent.hash)).toEqual([SINGLE])
        finish(new Error("the disk is busy"))
        expect(await removal).toMatchObject({ message: "the torrent could not be removed: the disk is busy" })
        expect((await list())!.map(torrent => torrent.hash)).toContain(BATCH)
    })

    it("deleted with its files: the library reads its folders again, so the episodes leave the app too", async () => {
        const opened = await environment.database()
        await opened.insert(settingsSections).values({ section: "library", content: { libraryPath: "/storage/Anime", libraryPaths: [] }, changedAt: clock })
        const read: string[] = []
        const withFolders = {
            ...environment, localFolders: async () => ({ removeEmptyFolder: async () => true, list: async (path: string) => { read.push(path); return [] } }),
        } as unknown as CoreEnvironment
        const post = (endpoint: string, body: Json) => coreAnswerFor("POST", `/api/v1/torrent-client/${endpoint}`)!({ query: undefined, body } as never, withFolders)
        const load = () => post("download", { torrents: [{ name: "T", infoHash: BATCH }], destination: "/storage/Anime/Show", smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        await load()
        await post("action", { hash: BATCH, action: "remove-keep-files" })
        await settled()
        expect(read).toEqual([])
        await load()
        await post("action", { hash: BATCH, action: "remove" })
        for (let i = 0; i < 20 && read.length === 0; i++) await settled()
        expect(read).toEqual(["/storage/Anime"])
    })

    it("deleted with its files: the title's empty folder goes too, never a library folder nor one still in use", async () => {
        const opened = await environment.database()
        await opened.insert(settingsSections).values({ section: "library", content: { libraryPath: "/storage/Anime", libraryPaths: ["/storage/Anime/Films/Old"] }, changedAt: clock })
        const asked: string[] = []
        const withFolders = { ...environment, localFolders: async () => ({ removeEmptyFolder: async (path: string) => !!asked.push(path) }) } as unknown as CoreEnvironment
        const post = (endpoint: string, body: Json) => coreAnswerFor("POST", `/api/v1/torrent-client/${endpoint}`)!({ query: undefined, body } as never, withFolders)
        const load = (infoHash: string, destination: string) => post("download", { torrents: [{ name: "T", infoHash }], destination, smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        const away = (hash: string, action = "remove") => post("action", { hash, action })
        // another torrent still loads into it
        await load(BATCH, "/storage/Anime/Show")
        await load(SINGLE, "/storage/Anime/Show")
        await away(BATCH)
        expect(asked).toEqual([])
        await away(SINGLE)
        expect(asked).toEqual(["/storage/Anime/Show"])
        // the library folder itself, a folder outside of it, one above another library folder, and files that stay
        for (const [folder, action] of [["/storage/Anime", "remove"], ["/storage/Download/Show", "remove"], ["/storage/Anime/Films", "remove"], ["/storage/Anime/Show", "remove-keep-files"]] as const) {
            await load(BATCH, folder)
            await away(BATCH, action)
        }
        expect(asked).toEqual(["/storage/Anime/Show"])
    })

    it("refuses what the phone cannot do and torrents it does not have", async () => {
        await download()
        await expect(act(BATCH, "open")).rejects.toMatchObject({ status: 400, message: "opening a folder is not available on the phone" })
        await expect(act(BATCH, "set-limits")).rejects.toMatchObject({ status: 400 })
        await expect(act(SINGLE, "pause")).rejects.toMatchObject({ status: 404 })
        await expect(download({ destination: "content://com.android.externalstorage.documents/tree/x" })).rejects.toMatchObject({ status: 400 })
        await expect(download({ torrents: [] })).rejects.toMatchObject({ status: 400 })
    })

    it("goes on after a restart of the app: back from the resume data, a paused torrent stays paused", async () => {
        await download({ smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        await download({ torrents: [{ name: "Single", infoHash: SINGLE }] })
        await act(SINGLE, "pause")
        // the app ends: a new run, a new session, the same disk and core.db
        forgetTorrentClient()
        forgetTorrentStream()
        current = deviceRun()
        held = []
        resumeClientAtStart(environment)
        await settled()
        await settled()
        expect(held).toEqual([true])
        expect((await list())!.map(torrent => `${String(torrent.hash).slice(0, 2)} ${torrent.status}`)).toEqual(["ab downloading", "cd paused"])
        // done: the process is let go
        listeners.forEach(listener => listener([{ infoHash: BATCH, state: "seeding", error: "", hasMetadata: true, progress: 1, downRate: 0, upRate: 0, peers: 0, seeds: 0, bytesDone: 1, bytesWanted: 1 }]))
        await settled()
        expect(held).toEqual([true, false])
    })

    it("keeps the session when a stream stops while the client has torrents", async () => {
        await download()
        await coreAnswerFor("POST", "/api/v1/torrentstream/stop")!({ query: undefined, body: {} }, environment)
        expect(calls).not.toContain("stop")
    })

    it("words the time left and the status as the screen reads them", () => {
        const base: TorrentDeviceStatus = { infoHash: BATCH, state: "downloading", error: "", hasMetadata: true, progress: 0, downRate: 1000, upRate: 0, peers: 0, seeds: 0, bytesDone: 0, bytesWanted: 30_000 }
        expect(etaOf(base)).toBe("30 seconds left")
        expect(etaOf({ ...base, bytesWanted: 600_000 })).toBe("10 minutes left")
        expect(etaOf({ ...base, bytesWanted: 7_200_000 })).toBe("2 hours left")
        expect(etaOf({ ...base, downRate: 0 })).toBe("No ETA")
        // as in the notice: over a day is no time worth telling
        expect(etaOf({ ...base, bytesWanted: 86_400_000 })).toBe("24 hours left")
        expect(etaOf({ ...base, bytesWanted: 86_401_000 })).toBe("No ETA")
        for (const [state, word] of [["metadata", "other"], ["finished", "seeding"], ["seeding", "seeding"], ["paused", "paused"], ["checking", "other"]]) {
            expect(clientStatusOf({ ...base, state })).toBe(word)
            expect(STATUSES).toContain(word)
        }
        expect(clientStatusOf({ ...base, error: "disk full" })).toBe("error")
    })
})

describe("limits and the download queue (4.2.0)", () => {
    const NONE: TorrentLimits = { downloadLimit: 0, uploadLimit: 0, activeDownloads: 3, stopWhenFinished: false }

    it("reads the limits of the settings: KiB per second as bytes, three downloads at once and sharing on unless set", () => {
        expect(limitsOf(null, null)).toEqual(NONE)
        expect(limitsOf({ seanimeDownloadLimit: 0, seanimeUploadLimit: 0, seanimeMaxActiveDownloads: 0 }, { stopSeedingWhenFinished: false })).toEqual(NONE)
        expect(limitsOf({ seanimeDownloadLimit: 2048, seanimeUploadLimit: 64, seanimeMaxActiveDownloads: 1 }, { stopSeedingWhenFinished: true }))
            .toEqual({ downloadLimit: 2048 * 1024, uploadLimit: 64 * 1024, activeDownloads: 1, stopWhenFinished: true })
        expect(limitsOf({ seanimeDownloadLimit: -5, seanimeUploadLimit: "64", seanimeMaxActiveDownloads: 2.5 }, { stopSeedingWhenFinished: "yes" })).toEqual(NONE)
        expect(limitsOf({ seanimeDownloadLimit: 1e12, seanimeMaxActiveDownloads: 5000 }, null)).toMatchObject({ downloadLimit: 1024 * 1024 * 1024, activeDownloads: 100 })
    })

    it("hands the saved limits to the device with every request, so a change reaches a running session", async () => {
        const seen: TorrentLimits[] = []
        current = { ...deviceRun(), useLimits: async limits => void seen.push(limits) }
        await download()
        expect(seen.at(-1)).toEqual(NONE)

        const opened = await environment.database()
        await opened.insert(settingsSections).values({ section: "torrent", content: { seanimeDownloadLimit: 1024, seanimeUploadLimit: 128, seanimeMaxActiveDownloads: 2 }, changedAt: clock })
        await coreAnswerFor("PATCH", "/api/v1/torrentstream/settings")!({ query: undefined, body: { settings: { stopSeedingWhenFinished: true } } }, environment)
        await list()
        expect(seen.at(-1)).toEqual({ downloadLimit: 1024 * 1024, uploadLimit: 128 * 1024, activeDownloads: 2, stopWhenFinished: true })
    })

    /**
     * A session whose queue is full, as libtorrent runs it: a queued torrent is paused, and a paused magnet link gets
     * no file list from its peers. The list is there once the torrent has run (not queued) for two seconds in all.
     */
    function fullQueue(): TorrentDevice {
        const device = deviceRun()
        let added = false
        let waiting = false
        let ranMs = 0
        let runningSince = 0
        const ran = () => ranMs + (added && !waiting ? clock - runningSince : 0)
        return {
            ...device,
            addMagnet: async (uri, folder) => {
                if (!added) runningSince = clock
                added = true
                return device.addMagnet(uri, folder)
            },
            setQueued: async (infoHash, on) => {
                await device.setQueued?.(infoHash, on)
                if (on === waiting) return
                if (on) ranMs = ran()
                else runningSince = clock
                waiting = on
            },
            status: async infoHash => {
                const status = await device.status(infoHash)
                return { ...status, state: waiting ? "queued" : status.state, downRate: waiting ? 0 : status.downRate, hasMetadata: ran() >= 2000 }
            },
        }
    }

    it("queues a magnet link only after its files are chosen: behind a full queue it still gets its file list", async () => {
        current = fullQueue()
        expect(await download()).toBe(true)
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show", "priority 0=0", "priority 3=0", "queue ab"])
        expect((await list())![0]).toMatchObject({ hash: BATCH })
        expect(disk.get(BATCH)?.priorities).toEqual({ 0: 0, 3: 0 })
    })

    it("takes a torrent that waits without its file list out of the queue until its files are chosen", async () => {
        const device = fullQueue()
        current = device
        // added without a choice of files: queued at once, behind the others, before any peer gave the list
        await download({ smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show", "queue ab"])
        expect((await device.status(BATCH)).hasMetadata).toBe(false)
        calls = []
        // asked for again, now with a choice
        await download()
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show", "unqueue ab", "priority 0=0", "priority 3=0", "queue ab"])
    })

    it("queues every torrent of the sheet, also when the files of one cannot be chosen", async () => {
        const device = deviceRun()
        current = { ...device, files: async infoHash => {
            if (infoHash === BATCH) throw new Error("ERR_TORRENT: the torrent has no file list yet")
            return device.files(infoHash)
        } }
        await expect(download()).rejects.toThrow(/no file list/)
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show", "queue ab"])
    })

    it("says again which torrents are queued after a restart and before a resume (the module forgets it for a paused one)", async () => {
        await download({ smartSelect: { enabled: false, missingEpisodeNumbers: [] } })
        await download({ torrents: [{ name: "Single", infoHash: SINGLE }] })
        await act(SINGLE, "pause")
        forgetTorrentClient()
        forgetTorrentStream()
        current = deviceRun()
        calls = []
        resumeClientAtStart(environment)
        await settled()
        await settled()
        expect(calls).toEqual(["queue ab", "queue cd"])
        calls = []
        await act(SINGLE, "resume")
        // into the queue first, so the resume hands it to the queue instead of starting it past the others
        expect(calls).toEqual(["queue cd", "resume cd"])
        calls = []
        await act(SINGLE, "pause")
        expect(calls).toEqual(["pause cd"])
    })

    it("downloads as before on a device without a queue", async () => {
        current = { ...deviceRun(), setQueued: undefined }
        expect(await download()).toBe(true)
        await act(BATCH, "pause")
        await act(BATCH, "resume")
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show", "priority 0=0", "priority 3=0", "pause ab", "resume ab"])
    })

    it("lists a waiting torrent with its place in the queue", async () => {
        const device = deviceRun()
        current = { ...device, status: async infoHash => ({ ...(await device.status(infoHash)), state: "queued", downRate: 0, queuePosition: 2 }) }
        await download()
        expect((await list())![0]).toMatchObject({ hash: BATCH, queueIndex: 2, eta: "No ETA" })
        // a device that says nothing of a queue, or a torrent outside it (-1), lists 0 as before
        current = { ...device, status: async infoHash => ({ ...(await device.status(infoHash)), queuePosition: -1 }) }
        expect((await list())![0]).toMatchObject({ queueIndex: 0 })
    })
})

describe("the torrent client's notices and checks (4.2.0)", () => {
    const status = (fields: Partial<TorrentDeviceStatus> = {}): TorrentDeviceStatus => ({
        infoHash: BATCH, name: "[Group] Show (01-03)", state: "downloading", error: "", hasMetadata: true, progress: 0.45, downRate: 3_100_000,
        upRate: 0, peers: 1, seeds: 1, bytesDone: 1_800_000_000, bytesWanted: 4_032_000_000, ...fields,
    })
    const tick = async (fields: Partial<TorrentDeviceStatus> = {}) => {
        listeners.forEach(listener => listener([status(fields)]))
        await settled()
    }

    it("shows the progress in the held notice at most once a second and tells the end exactly once", async () => {
        current = withNotices(deviceRun())
        await download()
        await tick()
        expect(updates).toEqual([{ title: "[Group] Show (01-03)", text: "45 % · ↓ 3.1 MB/s · 12 min left", done: 45, total: 100 }])
        clock += 400
        await tick({ progress: 0.46 })
        expect(updates).toHaveLength(1)
        clock += 600
        await tick({ progress: 0.46 })
        clock += 1000
        await tick({ progress: 0.46 })
        expect(updates.map(notice => notice.done)).toEqual([45, 46])
        // done: the process is let go, one notice of its own
        await tick({ state: "seeding", progress: 1, downRate: 0, bytesDone: 4_032_000_000 })
        clock += 1000
        await tick({ state: "seeding", progress: 1, downRate: 0, bytesDone: 4_032_000_000 })
        expect(ends).toEqual(["Download finished: [Group] Show (01-03)"])
        expect(held).toEqual([true, false])
        expect(updates).toHaveLength(2)
    })

    it("tells the end again when further files of a finished torrent were downloaded", async () => {
        current = withNotices(deviceRun())
        await download()
        await tick()
        await tick({ state: "finished", progress: 1 })
        await download({ smartSelect: { enabled: true, missingEpisodeNumbers: [1] } })
        await tick({ state: "finished", progress: 1 })
        await tick()
        await tick({ state: "finished", progress: 1 })
        expect(ends).toEqual(["Download finished: [Group] Show (01-03)", "Download finished: [Group] Show (01-03)"])
    })

    it("sharing a stopped, complete torrent again is no finished download", async () => {
        current = withNotices(deviceRun())
        await download()
        await tick({ state: "paused", progress: 1 })
        await tick({ state: "seeding", progress: 1 })
        expect(ends).toEqual([])
    })

    it("tells a failed torrent and asks for the notices' permission only with the first torrent", async () => {
        current = withNotices(deviceRun())
        await download()
        await download({ torrents: [{ name: "Single", infoHash: SINGLE }] })
        expect(asks).toBe(1)
        await tick()
        await tick({ error: "disk full" })
        expect(ends).toEqual(["Download failed: [Group] Show (01-03)"])
    })

    it("no file list after 60 s: the torrent stays in the list as loading, its files are chosen once the list is there", async () => {
        metadata = false
        current = withNotices(deviceRun())
        expect(await download()).toBe(true)
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show"])
        expect((await list())!.map(torrent => [torrent.status, torrent.error])).toEqual([["other", ""]])
        await tick({ state: "metadata", hasMetadata: false, progress: 0, bytesDone: 0, bytesWanted: 0 })
        expect(updates.at(-1)).toEqual({ title: "[Group] Show (01-03)", text: "Getting file list…", done: 0, total: 0 })
        metadata = true
        await tick()
        await settled()
        // queued only now, after the files are chosen (not before: a queued torrent without a file list gets none)
        expect(calls).toEqual(["add ab /storage/emulated/0/Anime/Show", "priority 0=0", "priority 3=0", "queue ab"])
    })

    it("the app ends before the file list came: the chosen files are still chosen after the restart", async () => {
        metadata = false
        current = withNotices(deviceRun())
        await download()
        const restart = async () => {
            forgetTorrentClient()
            forgetTorrentStream()
            current = withNotices(deviceRun())
            calls.length = 0
            resumeClientAtStart(environment)
            for (let i = 0; i < 4; i++) await settled()
        }
        const chosen = () => calls.filter(call => /^(priority|queue)/.test(call))
        await restart()
        expect(chosen()).toEqual([])
        metadata = true
        await tick()
        for (let i = 0; i < 4; i++) await settled()
        expect(chosen()).toEqual(["priority 0=0", "priority 3=0", "queue ab"])
        // done once: the next start only queues it
        await restart()
        expect(chosen()).toEqual(["queue ab"])
    })

    it("refuses what does not fit into the free storage with the numbers, before it loads", async () => {
        // the whole torrent: before it starts
        free = 1_000_000_000
        await expect(download({ smartSelect: { enabled: false }, torrents: [{ name: "Single", infoHash: SINGLE, size: 5_000_000_000 }] }))
            .rejects.toMatchObject({ status: 507, message: "Not enough free space: the download needs 5.0 GB, 1.0 GB are free." })
        expect(calls).toEqual([])
        // the chosen episodes 2 and 3 (1850 bytes): once their sizes are known, the new torrent goes again
        free = 1000
        await expect(download()).rejects.toMatchObject({ status: 507, message: "Not enough free space: the download needs 1.9 KB, 1.0 KB are free." })
        expect(calls.at(-1)).toBe("remove ab true")
        expect(await list()).toBeNull()
        // it fits
        free = 2000
        expect(await download()).toBe(true)
        expect((await list())!.map(torrent => torrent.hash)).toEqual([BATCH])
    })
})

describe("the torrent client's downloads end to end", () => {
    const FOLDER = "/storage/emulated/0/Anime/Show"
    const LINKED = { name: "[Group] Show (01-03)", infoHash: BATCH, magnetLink: `magnet:?xt=urn:btih:${BATCH}` }
    const status = (fields: Partial<TorrentDeviceStatus> = {}): TorrentDeviceStatus => ({
        infoHash: BATCH, name: "[Group] Show (01-03)", state: "downloading", error: "", hasMetadata: true, progress: 0.45, downRate: 1000,
        upRate: 0, peers: 1, seeds: 1, bytesDone: 1, bytesWanted: 2, ...fields,
    })
    const rest = async () => {
        for (let i = 0; i < 6; i++) await settled()
    }
    const tick = async (fields: Partial<TorrentDeviceStatus> = {}) => {
        listeners.forEach(listener => listener([status(fields)]))
        await rest()
    }
    const only = (...episodes: number[]) => ({ smartSelect: { enabled: true, missingEpisodeNumbers: episodes } })
    const restart = async () => {
        forgetTorrentClient()
        forgetTorrentStream()
        current = deviceRun()
        calls = []
        resumeClientAtStart(environment)
        await rest()
    }

    it("two choices before the file list came: both are loaded, not only the second", async () => {
        metadata = false
        await download(only(2))
        await download(only(3))
        metadata = true
        await tick()
        // 1 and the opening are left out, 2 and 3 are not
        expect(disk.get(BATCH)!.priorities).toEqual({ 0: 0, 1: 4, 2: 4, 3: 0 })
    })

    it("two choices before the file list came, then a restart: both are loaded", async () => {
        metadata = false
        await download(only(2))
        await download(only(3))
        await restart()
        metadata = true
        await tick()
        expect(disk.get(BATCH)!.priorities).toEqual({ 0: 0, 1: 4, 2: 4, 3: 0 })
    })

    it("a second choice while the first still waits for the file list: neither switches the other's file off", async () => {
        metadata = false
        const device = deviceRun()
        // the first request waits here until the second one is in
        let go: () => void = () => undefined
        const gate = new Promise<void>(resolve => go = resolve)
        current = { ...device, wait: () => gate }
        const first = download(only(2))
        await rest()
        const second = download(only(3))
        await rest()
        metadata = true
        go()
        await Promise.all([first, second])
        const { 1: two, 2: three, ...others } = disk.get(BATCH)!.priorities
        expect(others).toEqual({ 0: 0, 3: 0 })
        expect([two, three]).not.toContain(0)
    })

    it("a torrent in the list keeps the folder its files are in", async () => {
        await download(only(2))
        await download({ ...only(3), destination: "/storage/emulated/0/Other" })
        expect((await list())![0].contentPath).toBe(`${FOLDER}/[Group] Show (01-03)`)
        expect(disk.get(BATCH)!.folder).toBe(FOLDER)
    })

    it("a torrent the session lost is added again at the next start, with its files", async () => {
        await download({ torrents: [LINKED], smartSelect: { enabled: false } })
        disk.clear()
        await restart()
        expect(disk.get(BATCH)?.folder).toBe(FOLDER)
        expect((await list())![0].status).toBe("downloading")
        // the same by hand
        disk.clear()
        current = deviceRun()
        expect((await list())![0].status).toBe("error")
        await act(BATCH, "resume")
        expect((await list())![0].status).toBe("downloading")
    })

    it("a lost torrent downloaded again goes into the folder chosen now, only with the files chosen now", async () => {
        await download({ torrents: [LINKED], ...only(2) })
        disk.clear()
        forgetTorrentClient()
        current = deviceRun()
        await download({ torrents: [LINKED], ...only(3), destination: "/storage/emulated/0/Other" })
        expect(disk.get(BATCH)).toMatchObject({ folder: "/storage/emulated/0/Other", priorities: { 0: 0, 1: 0, 3: 0 } })
        expect((await list())![0].contentPath).toBe("/storage/emulated/0/Other/[Group] Show (01-03)")
    })

    it("one of several torrents cannot be added: the others are, and the error is told", async () => {
        const device = deviceRun()
        current = {
            ...device,
            addMagnet: async (uri, folder) => {
                if (uri.includes(BATCH)) throw new Error("ERR_TORRENT: broken")
                return device.addMagnet(uri, folder)
            },
        }
        await expect(download({ torrents: [LINKED, { name: "Single", infoHash: SINGLE }], smartSelect: { enabled: false } })).rejects.toThrow(/broken/)
        expect((await list())!.map(torrent => torrent.hash)).toEqual([SINGLE])
    })

    it("a finished torrent that is checked at the app's start is no download that just ended", async () => {
        await download({ smartSelect: { enabled: false } })
        disk.get(BATCH)!.state = "seeding"
        await restart()
        current = withNotices(current)
        await tick({ state: "checking", progress: 0.2 })
        await tick({ state: "seeding", progress: 1 })
        expect(ends).toEqual([])
    })

    it("a torrent whose files are all there already is told as finished once they are checked", async () => {
        current = withNotices(deviceRun())
        await download({ smartSelect: { enabled: false } })
        await tick({ state: "checking", progress: 0.2 })
        await tick({ state: "seeding", progress: 1 })
        expect(ends).toEqual(["Download finished: [Group] Show (01-03)"])
    })

    it("the service that holds the app went away while a torrent loads: it is started again", async () => {
        const device = withNotices(deviceRun()) as TorrentDevice & { notices: TorrentNotices }
        device.notices.update = async () => false
        current = device
        await download()
        await tick()
        // it may take a moment to start
        clock += 10_000
        await tick()
        expect(held).toEqual([true])
        clock += 25_000
        await tick()
        await tick()
        expect(held).toEqual([true, true])
    })
})

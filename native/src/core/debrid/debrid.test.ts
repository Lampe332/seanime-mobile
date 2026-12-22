// geschrieben nach: Antwort-Formen der öffentlichen API-Doku der Anbieter (TorBox https://api.torbox.app/openapi.json, Real-Debrid https://api.real-debrid.com/, AllDebrid https://docs.alldebrid.com/, Premiumize https://www.premiumize.me/api, Offcloud https://github.com/Offcloud/offcloud-api sowie für /cloud/history und explore format=detailed die Clients stremthru store/offcloud und node-offcloud; nur Feldnamen und Arten, alle Werte erfunden), Form der Aufzeichnung DEBRID.DebridGetTorrents vom 13.11.2026 (Fehler ohne Anbieter) und den App-Typen Models_DebridSettings, Debrid_TorrentItem, DebridClient_FilePreview; kein Netz, kein Konto

import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { type CoreEvent, onCoreEvent } from "../events"
import { coreAnswerFor } from "../index"
import type { CoreEnvironment } from "../registry"
import { torrentKept } from "../database/schema"
import { DEBRID_KEY_SECRET, chooseDebridFile, debridTiming, forgetDebridStream, withDebridSettings } from "./debrid"
import { type DebridFile, offcloud } from "./providers"

type Json = Record<string, unknown>
type Answer = { status: number, body: unknown }
type Sent = { url: string, method: string, headers: Record<string, string>, body: string }

const KEY = "synthetic-key-0123456789"
const HASH = "ab".repeat(20)
const MAGNET = `magnet:?xt=urn:btih:${HASH}`
const FILE_01 = "Show/[Group] Show - 01 [1080p].mkv"
const FILE_03 = "Show/[Group] Show - 03 [1080p].mkv"
/** The recorded settings answer of the screens' type Models_DebridSettings: field names and kinds */
const SETTINGS_KINDS: Record<string, string> = {
    id: "number", createdAt: "string", updatedAt: "string", enabled: "boolean", provider: "string", apiKey: "string",
    includeDebridStreamInLibrary: "boolean", streamAutoSelect: "boolean", streamPreferredResolution: "string",
}

let clock = 0
let database: Promise<CoreDatabase> | null = null
let secrets: Record<string, string> = {}
let sent: Sent[] = []
let events: CoreEvent[] = []
let stopListening: () => void = () => undefined
let serverCalls: unknown[] = []
/** Questions until the service has the files, and until the torrent is ready */
let polls = 0
let readyAfter = 1
let service: (request: Sent) => Answer = () => ({ status: 404, body: null })

const json = (body: unknown, status = 200): Answer => ({ status, body })
const formOf = (body: string) => Object.fromEntries(new URLSearchParams(body))

const environment = {
    fetch: async (url: string, init: { method?: string, headers?: Record<string, string>, body?: string }) => {
        const request = { url, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ?? "" }
        sent.push(request)
        const answer = service(request)
        return { status: answer.status, headers: { get: () => "application/json" }, text: async () => (answer.body === null ? "" : JSON.stringify(answer.body)) }
    },
    secret: async (name: string) => secrets[name] ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) delete secrets[name]
        else secrets[name] = value
    },
    server: async (...call: unknown[]) => {
        serverCalls.push(call)
        return true
    },
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    pause: async () => undefined,
} as unknown as CoreEnvironment

const ask = (method: string, endpoint: string, body?: unknown) => {
    const answer = coreAnswerFor(method, endpoint)
    if (!answer) throw new Error(`not answered by the core: ${method} ${endpoint}`)
    return answer({ query: undefined, body }, environment)
}
const saveSettings = (settings: Json) => ask("PATCH", "/api/v1/debrid/settings", { settings })
const useProvider = (provider: string) => saveSettings({ enabled: true, provider, apiKey: KEY, includeDebridStreamInLibrary: false, streamAutoSelect: false, streamPreferredResolution: "1080p" })
const start = (more: Json = {}) => ask("POST", "/api/v1/debrid/stream/start", {
    mediaId: 4242, episodeNumber: 3, aniDBEpisode: "3", autoSelect: false, torrent: { name: "[Group] Show (01-12) [1080p]", infoHash: HASH }, fileId: "", playbackType: "nativeplayer", clientId: "", ...more,
})
const settled = () => new Promise(resolve => setTimeout(resolve, 0))
const player = () => events.filter(event => event.type === "native-player").map(event => event.payload as { type: string, payload: Json })
const states = () => events.filter(event => event.type === "debrid-stream-state").map(event => (event.payload as Json).status)

/* ---- Synthetic services in the form of their documentation ---- */

function torboxService(request: Sent): Answer {
    const url = new URL(request.url)
    if (url.pathname === "/v1/api/torrents/createtorrent") return json({ success: true, error: null, detail: "Found Cached Torrent.", data: { torrent_id: 77, name: "Show", hash: HASH, auth_id: "x" } })
    if (url.pathname === "/v1/api/torrents/mylist") {
        const ready = polls++ >= readyAfter
        const row = {
            id: 77, hash: HASH, name: "[Group] Show (01-12) [1080p]", size: 2_000_000_000, created_at: "2026-11-14T10:00:00Z", download_state: ready ? "cached" : "downloading",
            download_speed: ready ? 0 : 5_000_000, seeds: 12, progress: ready ? 1 : 0.4, eta: ready ? 0 : 120, download_finished: ready, download_present: ready,
            files: [{ id: 0, name: FILE_01, short_name: "[Group] Show - 01 [1080p].mkv", size: 900 }, { id: 2, name: FILE_03, short_name: "[Group] Show - 03 [1080p].mkv", size: 950 }],
        }
        return json({ success: true, error: null, detail: "", data: url.searchParams.get("id") ? row : [row] })
    }
    if (url.pathname === "/v1/api/torrents/requestdl") return json({ success: true, error: null, detail: "", data: `https://store.example/dl/${url.searchParams.get("file_id")}.mkv` })
    if (url.pathname === "/v1/api/torrents/controltorrent") return json({ success: true, error: null, detail: "Torrent deleted.", data: null })
    return json({ success: false, error: "NOT_FOUND", detail: "no such path" }, 404)
}

let realDebridChosen = ""
function realDebridService(request: Sent): Answer {
    const path = new URL(request.url).pathname.replace("/rest/1.0", "")
    if (path === "/torrents/addMagnet") return json({ id: "RDX1", uri: "https://real-debrid.example/torrents/info/RDX1" }, 201)
    if (path === "/torrents/selectFiles/RDX1") {
        realDebridChosen = formOf(request.body).files
        return json(null, 204)
    }
    const info = () => {
        const ready = realDebridChosen !== "" && polls++ >= readyAfter
        return {
            id: "RDX1", filename: "[Group] Show (01-12) [1080p]", original_filename: "x", hash: HASH, bytes: 950, original_bytes: 1850, host: "real-debrid.com", split: 2000,
            progress: ready ? 100 : realDebridChosen ? 40 : 0, status: ready ? "downloaded" : realDebridChosen ? "downloading" : "waiting_files_selection", added: "2026-11-14T10:00:00.000Z",
            files: [{ id: 1, path: `/${FILE_01}`, bytes: 900, selected: 0 }, { id: 2, path: `/${FILE_03}`, bytes: 950, selected: realDebridChosen === "2" ? 1 : 0 }],
            links: ready ? ["https://real-debrid.example/d/HOSTED2"] : [], ended: ready ? "2026-11-14T10:01:00.000Z" : undefined, speed: ready ? undefined : 4_000_000, seeders: 9,
        }
    }
    if (path === "/torrents/info/RDX1") return json(info())
    if (path === "/torrents") return json([{ ...info(), files: undefined }])
    if (path === "/unrestrict/link") return json({ id: "U1", filename: "x.mkv", mimeType: "video/x-matroska", filesize: 950, link: formOf(request.body).link, host: "real-debrid.com", chunks: 32, crc: 1, download: "https://dl.real-debrid.example/abc/Show-03.mkv", streamable: 1 })
    if (path === "/torrents/delete/RDX1") return json(null, 204)
    return json({ error: "unknown_ressource", error_code: 7 }, 404)
}

function allDebridService(request: Sent): Answer {
    const url = new URL(request.url)
    const ready = () => polls++ >= readyAfter
    if (url.pathname === "/v4/magnet/upload") return json({ status: "success", data: { magnets: [{ magnet: MAGNET, hash: HASH, name: "Show", size: 1850, ready: false, id: 555 }] } })
    if (url.pathname === "/v4.1/magnet/status") {
        const done = ready()
        const magnet = { id: 555, filename: "[Group] Show (01-12) [1080p]", size: 1850, status: done ? "Ready" : "Downloading", statusCode: done ? 4 : 1, downloaded: done ? 1850 : 740, uploaded: 0, seeders: 7, downloadSpeed: done ? 0 : 1_000_000, uploadSpeed: 0, uploadDate: 1_763_114_400, completionDate: done ? 1_763_114_460 : 0 }
        return json({ status: "success", data: { magnets: formOf(request.body).id ? magnet : [magnet] } })
    }
    if (url.pathname === "/v4/magnet/files") return json({ status: "success", data: { magnets: [{ id: "555", files: [{ n: "Show", e: [{ n: "[Group] Show - 01 [1080p].mkv", s: 900, l: "https://alldebrid.example/f/1" }, { n: "[Group] Show - 03 [1080p].mkv", s: 950, l: "https://alldebrid.example/f/3" }] }] }] } })
    if (url.pathname === "/v4/link/unlock") return json({ status: "success", data: { link: "https://debrid.example/dl/abc/Show-03.mkv", host: "alldebrid", filename: "x.mkv", paws: false, filesize: 950, streams: [], id: "abc", hostDomain: "alldebrid.com" } })
    if (url.pathname === "/v4/magnet/delete") return json({ status: "success", data: { message: "Magnet was successfully deleted" } })
    return json({ status: "error", error: { code: "GENERIC", message: "unknown" } }, 404)
}

function premiumizeService(request: Sent): Answer {
    const url = new URL(request.url)
    if (url.pathname === "/api/transfer/create") return json({ status: "success", id: "PMT1", name: "Show" })
    if (url.pathname === "/api/transfer/list") {
        const done = polls++ >= readyAfter
        return json({ status: "success", transfers: [{ id: "PMT1", name: "[Group] Show (01-12) [1080p]", status: done ? "finished" : "running", progress: done ? 1 : 0.42, message: "", folder_id: done ? "F1" : null, file_id: null, created_at: 1_763_114_400 }] })
    }
    if (url.pathname === "/api/folder/list" && url.searchParams.get("id") === "F1") {
        return json({ status: "success", name: "Show", parent_id: "R", folder_id: "F1", content: [{ id: "S1", name: "Show", type: "folder", created_at: 1 }, { id: "N1", name: "notes.txt", type: "file", created_at: 1, size: 3, mime_type: "text/plain", link: "https://pm.example/n" }] })
    }
    if (url.pathname === "/api/folder/list" && url.searchParams.get("id") === "S1") {
        return json({ status: "success", name: "Show", parent_id: "F1", folder_id: "S1", content: [
            { id: "V1", name: "[Group] Show - 01 [1080p].mkv", type: "file", created_at: 1, size: 900, mime_type: "video/x-matroska", link: "https://pm.example/v1.mkv" },
            { id: "V3", name: "[Group] Show - 03 [1080p].mkv", type: "file", created_at: 1, size: 950, mime_type: "video/x-matroska", link: "https://pm.example/v3.mkv" },
        ] })
    }
    if (url.pathname === "/api/transfer/delete") return json({ status: "success" })
    return json({ status: "error", message: "unknown" }, 404)
}

let offcloudState = "downloading"
function offcloudService(request: Sent): Answer {
    const url = new URL(request.url)
    if (url.searchParams.get("key") !== KEY) return json({ error: "Please log in" }, 401)
    if (url.pathname === "/api/cloud" && request.method === "POST") return json({ requestId: "OC1", fileName: "[Group] Show (01-12) [1080p]", url: "https://oc.example/cloud/OC1", site: "BitTorrent", status: "created", originalLink: MAGNET, createdOn: "2026-11-14T10:00:00.000Z" })
    if (url.pathname === "/api/cloud/history") {
        const status = offcloudState === "downloading" && polls++ >= readyAfter ? "downloaded" : offcloudState
        return json([{ requestId: "OC1", fileName: "[Group] Show (01-12) [1080p]", status, originalLink: MAGNET, createdOn: "2026-11-14T10:00:00.000Z" }])
    }
    if (url.pathname === "/api/cloud/explore/OC1" && url.searchParams.get("format") === "detailed") {
        return json({ files: [
            { id: "f1", name: "[Group] Show - 01 [1080p].mkv", size: 900, path: FILE_01, url: "https://oc.example/dl/OC1/01.mkv" },
            { id: "f3", name: "[Group] Show - 03 [1080p].mkv", size: 950, path: FILE_03, url: "https://oc.example/dl/OC1/03.mkv" },
        ] })
    }
    return json({ error: "unknown" }, 404)
}

const SERVICES: Record<string, { handle: (request: Sent) => Answer, address: string, chosen: string, removes?: false }> = {
    torbox: { handle: torboxService, address: "https://store.example/dl/2.mkv", chosen: "2" },
    realdebrid: { handle: realDebridService, address: "https://dl.real-debrid.example/abc/Show-03.mkv", chosen: "2" },
    alldebrid: { handle: allDebridService, address: "https://debrid.example/dl/abc/Show-03.mkv", chosen: "1" },
    premiumize: { handle: premiumizeService, address: "https://pm.example/v3.mkv", chosen: "V3" },
    offcloud: { handle: offcloudService, address: "https://oc.example/dl/OC1/03.mkv", chosen: "f3", removes: false },
}

beforeEach(() => {
    forgetDatabases()
    database = null
    clock = 1_700_000_000_000
    secrets = {}
    sent = []
    events = []
    serverCalls = []
    polls = 0
    readyAfter = 1
    realDebridChosen = ""
    offcloudState = "downloading"
    service =() => json(null, 404)
    debridTiming.wait = async () => undefined
    debridTiming.stepMs = 1000
    debridTiming.filesPatienceMs = 5000
    debridTiming.readyPatienceMs = 10_000
    forgetDebridStream()
    stopListening = onCoreEvent(event => void events.push(event))
})

afterEach(() => {
    stopListening()
})

describe("debrid settings", () => {
    it("keeps the row in core.db and the key only in the secured storage; the answer has the recorded form", async () => {
        const saved = await useProvider("torbox") as Json
        for (const [name, kind] of Object.entries(SETTINGS_KINDS)) expect(typeof saved[name], name).toBe(kind)
        expect(saved.apiKey).toBe(KEY)
        expect(secrets[DEBRID_KEY_SECRET]).toBe(KEY)
        const database = await environment.database()
        const rows = await database.select().from(torrentKept)
        expect(rows.map(row => row.key)).toContain("debrid-settings")
        expect(JSON.stringify(rows)).not.toContain(KEY)
        const status = await withDebridSettings({ debridSettings: { provider: "", apiKey: "" } }, environment) as Json
        expect((status.debridSettings as Json).provider).toBe("torbox")
        expect((status.debridSettings as Json).apiKey).toBe(KEY)
    })

    it("forgets the key for an empty one, keeps it when the field is left out, reads '-' as no service", async () => {
        await useProvider("realdebrid")
        await saveSettings({ enabled: true, provider: "realdebrid" })
        expect(secrets[DEBRID_KEY_SECRET]).toBe(KEY)
        const none = await saveSettings({ enabled: false, provider: "-", apiKey: "" }) as Json
        expect(none.provider).toBe("")
        expect(none.apiKey).toBe("")
        expect(secrets[DEBRID_KEY_SECRET]).toBeUndefined()
    })

    it("a key the service refuses is not saved: the old key and row stay (C-F5)", async () => {
        service = offcloudService
        await useProvider("offcloud")
        expect(secrets[DEBRID_KEY_SECRET]).toBe(KEY)
        service = () => json({ error: "NOAUTH" }, 401)
        await expect(saveSettings({ enabled: true, provider: "offcloud", apiKey: "wrong-key", streamAutoSelect: true }))
            .rejects.toMatchObject({ status: 401, message: "debrid: Offcloud refused the API key (NOAUTH)" })
        expect(secrets[DEBRID_KEY_SECRET]).toBe(KEY)
        const status = await withDebridSettings({}, environment) as Json
        expect((status.debridSettings as Json).streamAutoSelect).toBe(false)
    })

    it("a key is still saved when the service cannot be reached to try it", async () => {
        await saveSettings({ enabled: true, provider: "torbox", apiKey: "new-key" })
        expect(secrets[DEBRID_KEY_SECRET]).toBe("new-key")
    })

})

describe("no service or no key", () => {
    it("answers at once with the recorded error, without asking any service", async () => {
        await expect(ask("GET", "/api/v1/debrid/torrents")).rejects.toMatchObject({ status: 500, message: "debrid: Provider not set" })
        await expect(start()).rejects.toMatchObject({ message: "debrid: Provider not set" })
        await saveSettings({ enabled: true, provider: "torbox", apiKey: "" })
        await expect(ask("GET", "/api/v1/debrid/torrents")).rejects.toMatchObject({ message: "debrid: no API key saved for the provider" })
        await saveSettings({ enabled: false, provider: "torbox", apiKey: KEY })
        await expect(ask("GET", "/api/v1/debrid/torrents")).rejects.toMatchObject({ message: "debrid: Provider not set" })
        expect(sent).toHaveLength(0)
    })

    it("a refused key is said without the key", async () => {
        await useProvider("realdebrid")
        service = () => json({ error: "bad_token", error_code: 8 }, 401)
        const error = await (ask("GET", "/api/v1/debrid/torrents") as Promise<unknown>).catch(caught => caught as Error)
        expect((error as Error).message).toBe("debrid: Real-Debrid refused the API key (bad_token)")
        expect((error as Error).message).not.toContain(KEY)
    })

    it("a service that does not answer is said in time, without the key", async () => {
        await useProvider("torbox")
        const failing = { ...environment, fetch: async () => {
            throw new TypeError(`failed ${KEY}`)
        } } as unknown as CoreEnvironment
        const answer = coreAnswerFor("GET", "/api/v1/debrid/torrents")!
        const error = await (answer({ query: undefined, body: undefined }, failing) as Promise<unknown>).catch(caught => caught as Error)
        expect((error as Error).message).toBe("debrid: TorBox could not be reached (TypeError)")
    })
})

describe.each(Object.keys(SERVICES))("service %s", provider => {
    beforeEach(async () => {
        await useProvider(provider)
        service = SERVICES[provider].handle
        sent = []
    })

    it("lists the torrents in the app's form", async () => {
        const items = await ask("GET", "/api/v1/debrid/torrents") as Json[]
        expect(items).toHaveLength(1)
        const item = items[0]
        for (const [name, kind] of Object.entries({ id: "string", name: "string", hash: "string", size: "number", formattedSize: "string", completionPercentage: "number", eta: "string", status: "string", added: "string", isReady: "boolean" })) {
            expect(typeof item[name], name).toBe(kind)
        }
        expect(["downloading", "completed", "seeding", "error", "stalled", "paused", "other"]).toContain(item.status)
        expect(item.name).toBe("[Group] Show (01-12) [1080p]")
        // every request carries the key only as Bearer (TorBox's download address aside)
        for (const request of sent) expect(request.headers.Authorization).toBe(`Bearer ${KEY}`)
    })

    it("streams episode 3: waits until ready, plays the direct address", async () => {
        await expect(start()).resolves.toBe(true)
        await settled()
        const watch = player().find(message => message.type === "watch")!.payload
        expect(watch.streamType).toBe("debrid")
        expect(watch.streamUrl).toBe(SERVICES[provider].address)
        expect(String(watch.streamPath)).toMatch(/Show - 03 \[1080p\]\.mkv$/)
        expect(watch.mimeType).toBe("video/x-matroska")
        expect(watch.contentLength).toBe(950)
        expect(states()[0]).toBe("started")
        expect(states()).toContain("downloading")
        expect(states().at(-1)).toBe("ready")
        expect(sent.some(request => request.body.includes(encodeURIComponent(HASH)) || request.body.includes(HASH))).toBe(true)
    })

    it("plays the file the user chose by its id", async () => {
        await expect(start({ fileId: SERVICES[provider].chosen })).resolves.toBe(true)
        await settled()
        expect(player().find(message => message.type === "watch")!.payload.streamUrl).toBe(SERVICES[provider].address)
    })

    it("the next episode of a pack: the app's file is an index of its list, the episode's name decides", async () => {
        const batch = { current: 0, currentEpisodeNumber: 3, currentAniDBEpisode: "3", files: [{ index: 0, episodeNumber: 1, path: "x", name: "x" }] }
        for (const fileId of ["0", "1", "2"]) {
            await expect(start({ fileId, batchEpisodeFiles: batch })).resolves.toBe(true)
            await settled()
            expect(String(player().filter(message => message.type === "watch").at(-1)!.payload.streamPath)).toMatch(/Show - 03 \[1080p\]\.mkv$/)
        }
    })

    it("a torrent the service still has to load plays later, also where the files come only once it is ready", async () => {
        readyAfter = 8
        await expect(start()).resolves.toBe(true)
        await settled()
        expect(player().find(message => message.type === "watch")!.payload.streamUrl).toBe(SERVICES[provider].address)
        expect(events.some(event => event.type === "debrid-stream-state" && /^\d+%$/.test(String((event.payload as { message?: string }).message)))).toBe(true)
    })

    it("gives up when the service is not ready in time, and says so to the player", async () => {
        readyAfter = 1000
        await expect(start()).rejects.toMatchObject({ status: 504 })
        await settled()
        expect(player().at(-1)!.type).toBe("abort-open")
        expect(states().at(-1)).toBe("failed")
    })

    it("a second stream ends the one that waits, and only the second plays", async () => {
        readyAfter = 3
        let second: Promise<unknown> | null = null
        debridTiming.wait = async () => {
            second ??= start()
            await new Promise(resolve => setTimeout(resolve, 5))
        }
        expect(await start()).toBe(true)
        expect(await second).toBe(true)
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(player().filter(one => one.type !== "open-and-await").map(one => one.type)).toEqual(["watch"])
    })

    it("cancel stops the waiting stream and removes the torrent when asked (or says the service cannot)", async () => {
        readyAfter = 1000
        let refused: unknown = null
        debridTiming.wait = async () => {
            await (ask("POST", "/api/v1/debrid/stream/cancel", { options: { removeTorrent: true } }) as Promise<unknown>).catch(error => void (refused = error))
        }
        await expect(start()).rejects.toMatchObject({ message: "debrid: the stream was cancelled" })
        await settled()
        const removed = sent.filter(request => /delete|controltorrent/.test(request.url) || request.method === "DELETE")
        if (SERVICES[provider].removes === false) {
            expect(removed).toHaveLength(0)
            expect(refused).toMatchObject({ status: 501, message: "debrid: Offcloud cannot delete downloads through its API; remove it on offcloud.com" })
        }
        else {
            expect(refused).toBeNull()
            expect(removed).toHaveLength(1)
        }
        expect(player().some(message => message.type === "watch")).toBe(false)
    })
})

describe("a waiting stream", () => {
    /** The status questions from the `from`th on that fail, and with what */
    let broken: (question: number) => Answer | null
    let questions = 0
    beforeEach(async () => {
        broken = () => null
        service = request => (request.url.includes("/torrents/mylist") ? broken(++questions) : null) ?? torboxService(request)
        await useProvider("torbox")
        questions = 0
        readyAfter = 3
        debridTiming.wait = async () => undefined
    })

    it("goes on after a few failed questions, also when asked too often", async () => {
        broken = question => (question === 2 || question === 3 ? json(null, 502) : question === 5 ? json(null, 429) : null)
        expect(await start()).toBe(true)
        await settled()
        expect(player().at(-1)!.type).toBe("watch")
    })

    it("ends when the service keeps failing, and at once when it refuses the key", async () => {
        broken = () => json(null, 502)
        await expect(start()).rejects.toMatchObject({ status: 502 })
        expect(questions).toBe(5)
        questions = 0
        broken = () => json(null, 401)
        await expect(start()).rejects.toMatchObject({ status: 401 })
        expect(questions).toBe(1)
        await settled()
    })

    it("cancelled: asks no more and tells no player, which may already wait for the next stream", async () => {
        broken = () => null
        readyAfter = 1000
        debridTiming.wait = async () => void await ask("POST", "/api/v1/debrid/stream/cancel", { options: { removeTorrent: false } })
        await expect(start()).rejects.toMatchObject({ message: "debrid: the stream was cancelled" })
        await settled()
        expect(questions).toBeLessThanOrEqual(2)
        expect(player().some(message => message.type === "abort-open")).toBe(false)
    })
})

describe("Offcloud", () => {
    beforeEach(async () => {
        await useProvider("offcloud")
        service = offcloudService
        sent = []
    })

    it("adds the magnet as the form field url, with the key as ?key=", async () => {
        const provider = offcloud(environment, KEY)
        await expect(provider.add(MAGNET)).resolves.toBe("OC1")
        expect(sent[0].method).toBe("POST")
        expect(new URL(sent[0].url).pathname).toBe("/api/cloud")
        expect(new URL(sent[0].url).searchParams.get("key")).toBe(KEY)
        expect(formOf(sent[0].body)).toEqual({ url: MAGNET })
    })

    it("maps the cloud status; files and size only once downloaded", async () => {
        const provider = offcloud(environment, KEY)
        readyAfter = 1000
        const waiting = await provider.item("OC1")
        expect(waiting).toMatchObject({ status: "downloading", isReady: false, completionPercentage: 0, hash: HASH })
        expect(waiting.files).toBeUndefined()
        for (const [state, status] of [["created", "downloading"], ["queued", "downloading"], ["error", "error"], ["canceled", "error"], ["something", "other"]]) {
            offcloudState = state
            expect((await provider.items())[0].status).toBe(status)
        }
        offcloudState = "downloaded"
        const ready = await provider.item("OC1")
        expect(ready).toMatchObject({ status: "completed", isReady: true, completionPercentage: 100, size: 1850, added: "2026-11-14T10:00:00.000Z" })
        expect(ready.files).toEqual([
            { id: "f1", index: 0, name: "[Group] Show - 01 [1080p].mkv", path: FILE_01, size: 900 },
            { id: "f3", index: 1, name: "[Group] Show - 03 [1080p].mkv", path: FILE_03, size: 950 },
        ])
        await expect(provider.link("OC1", ready.files![1])).resolves.toBe("https://oc.example/dl/OC1/03.mkv")
        await expect(provider.item("OC9")).rejects.toMatchObject({ status: 404, message: "debrid: Offcloud has no such cloud download" })
    })

    it("reads the plain list of links of the explore call", async () => {
        service = request => new URL(request.url).pathname === "/api/cloud/explore/OC1" ? json(["https://oc.example/dl/OC1/Show%20-%2003.mkv"]) : offcloudService(request)
        const provider = offcloud(environment, KEY)
        const file = { id: "0", index: 0, name: "Show - 03.mkv", path: "Show - 03.mkv", size: 0 }
        await expect(provider.link("OC1", file)).resolves.toBe("https://oc.example/dl/OC1/Show%20-%2003.mkv")
    })

    it("says a missing addon, a refused key, too many requests and a broken service, never with the key", async () => {
        const provider = offcloud(environment, KEY)
        service = () => json({ not_available: "cloud" })
        await expect(provider.add(MAGNET)).rejects.toMatchObject({ status: 402, message: "debrid: Offcloud: your plan lacks the \"cloud\" addon for this download" })
        const cases: [Answer, Json][] = [
            [json({ error: "Please log in" }, 401), { status: 401, message: "debrid: Offcloud refused the API key (Please log in)" }],
            [json({ error: "Too many requests" }, 429), { status: 400, message: "debrid: Offcloud: Too many requests" }],
            [json(null, 503), { status: 502, message: "debrid: Offcloud: HTTP 503" }],
            [json({ error: "Bad archive" }), { status: 502, message: "debrid: Offcloud: Bad archive" }],
        ]
        for (const [answer, expected] of cases) {
            service = () => answer
            const error = await provider.items().catch(caught => caught as Error)
            expect(error).toMatchObject(expected)
            expect((error as Error).message).not.toContain(KEY)
        }
        await expect(provider.remove("OC1")).rejects.toMatchObject({ status: 501 })
    })
})

describe("file previews", () => {
    it("lists the video files with the service's file ids (TorBox lists them before ready)", async () => {
        await useProvider("torbox")
        service = torboxService
        readyAfter = 1000
        const previews = await ask("POST", "/api/v1/debrid/torrents/file-previews", { torrent: { name: "Show", magnetLink: MAGNET }, episodeNumber: 3 }) as Json[]
        expect(previews.map(preview => [preview.fileId, preview.episodeNumber, preview.isLikely])).toEqual([["0", 1, false], ["2", 3, true]])
        expect(Object.keys(previews[0]).sort()).toEqual(["displayPath", "displayTitle", "episodeNumber", "fileId", "index", "isLikely", "path", "relativeEpisodeNumber"])
    })

    it("a torrent without magnet and info hash is refused", async () => {
        await useProvider("premiumize")
        await expect(ask("POST", "/api/v1/debrid/torrents/file-previews", { torrent: { name: "x" }, episodeNumber: 1 })).rejects.toMatchObject({ status: 400 })
    })
})

describe("choosing the file", () => {
    const files: DebridFile[] = [
        { id: "a", index: 0, name: "", path: FILE_01, size: 900 },
        { id: "b", index: 1, name: "", path: FILE_03, size: 950 },
        { id: "c", index: 2, name: "", path: "Show/[Group] Show - 03 [480p].mkv", size: 300 },
    ]
    it("by id, by index, by the episode in the name (larger first)", () => {
        expect(chooseDebridFile(files, { fileId: "c", episodeNumber: 3 })?.id).toBe("c")
        expect(chooseDebridFile(files, { fileIndex: 0, episodeNumber: 3 })?.id).toBe("a")
        expect(chooseDebridFile(files, { episodeNumber: 3 })?.id).toBe("b")
        expect(chooseDebridFile(files, { episodeNumber: 7 })).toBeNull()
    })
    it("the next one of a pack: by the episode's number, else the file the app means by its name", () => {
        const batch = (current: number, name: string) => ({ current, files: [{ index: current, name, path: `Pack/${name}` }] })
        expect(chooseDebridFile(files, { fileId: "a", episodeNumber: 3, batch: batch(0, "[Group] Show - 01.mkv") })?.id).toBe("b")
        expect(chooseDebridFile(files, { fileId: "a", episodeNumber: 15, batch: batch(1, FILE_03.split("/").at(-1)!) })?.id).toBe("b")
        expect(chooseDebridFile(files, { fileId: "a", episodeNumber: 15, batch: batch(1, "unknown.mkv") })).toBeNull()
    })
})

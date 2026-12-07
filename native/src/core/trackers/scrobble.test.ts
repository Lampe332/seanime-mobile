import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { anilistMedia, episodeMetadata, settingsSections, trackerAccounts } from "../database/schema"
import { updateProgressOf } from "../anilist/changes"
import { forgetPlaying, hearPlayer, trackersHeard } from "../playback/playback"
import type { CoreEnvironment } from "../registry"
import { patchAppSwitches } from "../settings/incognito"

import { forgetTrackerAdapters } from "./config"
import { forgetTrackerSenders } from "./queue"
import { forgetScrobbles, scrobbleMarked, sendHeldScrobble } from "./scrobble"
import { registerSimkl } from "./simkl"
import invented from "./simkl.invented.json"
import { keepSession, saveAccount, trackerStatus } from "./store"
import { registerTrakt } from "./trakt"

/* The player's messages (hearPlayer) reaching SIMKL: live scrobbles, the queue only for a stop that did not get through. */

type Call = { path: string, body: Record<string, unknown> }
type Reply = { status: number, body?: unknown } | "offline"

let clock = 1_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
let calls: Call[] = []
let replies: Reply[] = []
let logs: string[] = []

const environment = {
    fetch: async (url: string, init: { body?: string }) => {
        const reply = replies.shift() ?? { status: 201, body: {} }
        calls.push({ path: new URL(url).pathname, body: init.body ? JSON.parse(init.body) as Record<string, unknown> : {} })
        if (reply === "offline") throw new Error("network down")
        return { status: reply.status, headers: { get: () => null }, text: async () => JSON.stringify(reply.body ?? {}) }
    },
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) secrets.delete(name)
        else secrets.set(name, value)
    },
    appBuild: () => "3.1.0",
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    pause: async () => {},
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
} as unknown as CoreEnvironment

const SESSION = { access: invented.tokenDone.access_token, refresh: invented.tokenDone.refresh_token, expiresAt: null }

/** "Update progress automatically": other trackers hear a watched episode only with it on */
async function autoProgress(on: boolean) {
    const db = await environment.database()
    await db.insert(settingsSections).values({ section: "library", content: { autoUpdateProgress: on }, changedAt: clock })
        .onConflictDoUpdate({ target: settingsSections.section, set: { content: { autoUpdateProgress: on }, changedAt: clock } })
}

async function connect(switches: { sendAuto?: boolean, sendManual?: boolean } = { sendAuto: true }) {
    await saveAccount("simkl", "tester", environment)
    await keepSession("simkl", SESSION, environment)
    const db = await environment.database()
    await db.update(trackerAccounts).set({ sendAuto: switches.sendAuto ?? false, sendManual: switches.sendManual ?? false })
    await autoProgress(true)
    await db.insert(anilistMedia).values({ anilistId: 154587, kind: "ANIME", content: { id: 154587, idMal: 52991, format: "TV" }, changedAt: clock })
}

/** every message comes `step` ms after the one before (SIMKL's lock is 20 s) */
async function tell(type: string, payload: Record<string, unknown>, step = 30_000) {
    clock += step
    await hearPlayer({ clientId: "phone", type, payload }, environment)
    await trackersHeard()
}

async function play(currentTime: number, type = "video-status", step = 30_000) {
    await tell(type, { id: "p1", currentTime, duration: 1000 }, step)
}

async function load() {
    await tell("video-loaded", { state: { playbackInfo: { id: "p1", playbackType: "onlinestream", media: { id: 154587, episodes: 28 }, episode: { episodeNumber: 4 } } } })
}

describe("scrobble", () => {
    beforeEach(() => {
        forgetDatabases()
        database = null
        secrets.clear()
        calls = []
        replies = []
        logs = []
        clock = 1_000_000
        forgetPlaying()
        forgetScrobbles()
        forgetTrackerAdapters()
        forgetTrackerSenders()
        vi.stubEnv("EXPO_PUBLIC_SIMKL_CLIENT_ID", "test-client")
        registerSimkl()
        vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
            logs.push(parts.map(String).join(" "))
        })
    })

    afterEach(() => {
        expect(logs.join("\n")).not.toContain(SESSION.access)
        vi.restoreAllMocks()
        vi.unstubAllEnvs()
    })

    it("sends start, pause, start again and stop with 80 or more as the player tells, no heartbeats in between", async () => {
        await connect()
        await load()
        await play(10)
        await play(300, "video-paused")
        await play(301)
        await play(302)
        await play(800, "video-completed")
        await tell("video-terminated", { id: "p1", currentTime: 900, duration: 1000 })
        expect(calls.map(call => call.path)).toEqual(["/scrobble/start", "/scrobble/pause", "/scrobble/start", "/scrobble/stop"])
        expect(calls[0].body).toEqual({ progress: 0, anime: { ids: { anilist: "154587", mal: "52991" } }, episode: { number: 4 } })
        expect(calls[1].body.progress).toBe(30)
        expect(calls[3].body.progress).toBeGreaterThanOrEqual(80)
        expect((await trackerStatus("simkl", environment)).waiting).toBe(0)
    })

    it("sends no stop for a watched episode with \"update progress automatically\" off, read when the episode is watched", async () => {
        await connect()
        await load()
        await play(10)
        await autoProgress(false)
        await play(800, "video-completed")
        await tell("video-terminated", { id: "p1", currentTime: 900, duration: 1000 })
        expect(calls.map(call => call.path)).not.toContain("/scrobble/stop")
        expect(calls.map(call => call.path)).not.toContain("/sync/history")
    })

    it("pauses on closing before the end", async () => {
        await connect()
        await load()
        await play(100)
        await tell("video-terminated", { id: "p1", currentTime: 200, duration: 1000 })
        expect(calls.map(call => call.path)).toEqual(["/scrobble/start", "/scrobble/pause"])
        expect(calls[1].body.progress).toBe(20)
    })

    it("queues the watched episode as history when the stop finds no network, and sends it in one batch", async () => {
        await connect()
        await load()
        replies = ["offline", { status: 201, body: invented.syncHistory }]
        await play(850, "video-completed")
        const stoppedAt = clock
        await vi.waitFor(() => expect(calls.map(call => call.path)).toEqual(["/scrobble/start", "/scrobble/stop", "/sync/history"]))
        expect(calls[2].body).toEqual({ anime: [{ ids: { anilist: "154587", mal: "52991" }, episodes: [{ number: 4, watched_at: new Date(stoppedAt).toISOString() }] }] })
    })

    it("holds a pause or start inside SIMKL's 20 s lock and sends only the latest one after it", async () => {
        await connect()
        await load()
        await play(300, "video-paused", 5_000)
        await play(305, "video-status", 5_000)
        expect(calls.map(call => call.path)).toEqual(["/scrobble/start"])
        clock += 10_000
        await sendHeldScrobble()
        expect(calls.map(call => call.path)).toEqual(["/scrobble/start", "/scrobble/start"])
        expect(calls[1].body.progress).toBe(30.5)
    })

    it("puts a stop inside the 20 s lock into the queue as history instead of scrobbling it", async () => {
        await connect()
        await load()
        replies = [{ status: 201 }, { status: 201, body: invented.syncHistory }]
        await play(850, "video-completed", 5_000)
        await vi.waitFor(() => expect(calls.map(call => call.path)).toEqual(["/scrobble/start", "/sync/history"]))
        await sendHeldScrobble()
        expect(calls).toHaveLength(2)
    })

    it("sends nothing in incognito mode", async () => {
        await connect()
        await patchAppSwitches({ path: {}, query: undefined, body: { incognitoMode: true } } as never, environment)
        await load()
        await play(850, "video-completed")
        expect(calls).toEqual([])
    })

    it("sends nothing with the switch off, without an account or without a client id", async () => {
        await connect({ sendAuto: false })
        await load()
        await play(850, "video-completed")
        expect(calls).toEqual([])

        forgetPlaying()
        forgetScrobbles()
        await environment.database().then(db => db.update(trackerAccounts).set({ sendAuto: true }))
        vi.stubEnv("EXPO_PUBLIC_SIMKL_CLIENT_ID", "")
        await load()
        await play(850, "video-completed")
        expect(calls).toEqual([])
    })

    it("queues an episode marked by hand only with its switch on", async () => {
        await connect({ sendAuto: true, sendManual: false })
        expect(await scrobbleMarked(154587, 5, environment)).toBe(false)
        await environment.database().then(db => db.update(trackerAccounts).set({ sendManual: true }))
        replies = [{ status: 201, body: invented.syncHistory }]
        expect(await scrobbleMarked(154587, 5, environment)).toBe(true)
        await vi.waitFor(() => expect(calls.map(call => call.path)).toEqual(["/sync/history"]))
    })

    it("queues an episode marked by hand in the list (update-progress), not the player's own progress", async () => {
        await connect({ sendAuto: false, sendManual: true })
        const mark = updateProgressOf("ANIME")
        await mark({ path: {}, query: undefined, body: { mediaId: 154587, episodeNumber: 5, totalEpisodes: 28, auto: true } }, environment).catch(() => false)
        await mark({ path: {}, query: undefined, body: { mediaId: 154587, episodeNumber: 6, totalEpisodes: 28 } }, environment).catch(() => false)
        await vi.waitFor(() => expect(calls.filter(call => call.path === "/sync/history")).toHaveLength(1))
        const sent = calls.find(call => call.path === "/sync/history")?.body as { anime: { episodes: { number: number }[] }[] }
        expect(sent.anime[0].episodes.map(episode => episode.number)).toEqual([6])
    })
})

describe("scrobble to Trakt", () => {
    const aniZip = (episode: Record<string, unknown>) => ({ episodes: { 4: episode }, mappings: { thetvdbId: 424536, anilistId: 154587 } })

    async function connectTrakt(content: Record<string, unknown>) {
        await saveAccount("trakt", "tester", environment)
        await keepSession("trakt", SESSION, environment)
        const db = await environment.database()
        await db.update(trackerAccounts).set({ sendAuto: true, sendManual: false })
        await autoProgress(true)
        await db.insert(anilistMedia).values({ anilistId: 154587, kind: "ANIME", content: { id: 154587, idMal: 52991, format: "TV" }, changedAt: clock })
        await db.insert(episodeMetadata).values({ anilistId: 154587, content, fetchedAt: clock })
    }

    beforeEach(() => {
        forgetDatabases()
        database = null
        secrets.clear()
        calls = []
        replies = []
        logs = []
        clock = 1_000_000
        forgetPlaying()
        forgetScrobbles()
        forgetTrackerAdapters()
        forgetTrackerSenders()
        vi.stubEnv("EXPO_PUBLIC_TRAKT_CLIENT_ID", "test-client")
        registerTrakt()
        vi.spyOn(console, "log").mockImplementation((...parts: unknown[]) => {
            logs.push(parts.map(String).join(" "))
        })
    })

    afterEach(() => {
        expect(logs.join("\n")).not.toContain(SESSION.access)
        vi.restoreAllMocks()
        vi.unstubAllEnvs()
    })

    it("sends start, pause and stop by the episode's TVDB id at once, with no 20 s lock", async () => {
        await connectTrakt(aniZip({ tvdbId: 9350138, seasonNumber: 1, episodeNumber: 4 }))
        await load()
        await play(100, "video-paused", 1000)
        await play(850, "video-completed", 1000)
        expect(calls.map(call => call.path)).toEqual(["/scrobble/start", "/scrobble/pause", "/scrobble/stop"])
        expect(calls[0].body).toEqual({ progress: 0, episode: { ids: { tvdb: 9350138 } } })
        expect(calls[1].body.progress).toBe(10)
        expect(calls[2].body.progress).toBe(85)
        expect((await trackerStatus("trakt", environment)).waiting).toBe(0)
    })

    it("falls back to the show's TVDB id with season and number and queues a stop that found no network as history", async () => {
        await connectTrakt(aniZip({ tvdbId: 0, seasonNumber: 1, episodeNumber: 4 }))
        await load()
        replies = ["offline", { status: 201, body: {} }]
        await play(900, "video-completed", 1000)
        const stoppedAt = clock
        await vi.waitFor(() => expect(calls.map(call => call.path)).toEqual(["/scrobble/start", "/scrobble/stop", "/sync/history"]))
        expect(calls[1].body).toEqual({ progress: 90, show: { ids: { tvdb: 424536 } }, episode: { season: 1, number: 4 } })
        expect(calls[2].body).toEqual({ shows: [{ ids: { tvdb: 424536 }, seasons: [{ number: 1, episodes: [{ number: 4, watched_at: new Date(stoppedAt).toISOString() }] }] }] })
    })

    it("sends nothing for an episode ani.zip does not place, and says so", async () => {
        await connectTrakt(aniZip({ tvdbId: 0, seasonNumber: 0, episodeNumber: 0 }))
        await load()
        await play(900, "video-completed", 1000)
        expect(calls).toEqual([])
        expect(logs.some(line => line.includes("tracker: not mapped 154587 ep 4"))).toBe(true)
    })
})

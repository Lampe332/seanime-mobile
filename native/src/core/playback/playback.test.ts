// geschrieben nach: playback.recorded.json (Form der Aufzeichnung CONTINUITY.* vom 13.11.2026, Werte erfunden) und App-Code use-player-server.ts / player-logic.ts; Server und AniList sind hier Test-Doubles, keine Anfrage verlässt den Test

import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { forgetChanges } from "../anilist/send-changes"
import { LONGEST_PIECE_MS, createBlockingWatch } from "../blocking"
import { type CoreDatabase, type LineWait, openCoreDatabase } from "../database/database"
import { account, anilistChanges, watchPositions } from "../database/schema"
import { coreAnswerFor } from "../index"
import type { CoreEnvironment } from "../registry"
import { type PlayerMessage, SAVE_EVERY_MS, continuityHistory, forgetPlaying, hearPlayer, playingOf } from "./playback"
import recorded from "./playback.recorded.json"

let clock = 0
let database: Promise<CoreDatabase> | null = null
let library = { enableWatchContinuity: true, autoUpdateProgress: true }
let anilistDown = false
let keystoreDown = false

const environment: CoreEnvironment = {
    fetch: async () => {
        if (anilistDown) throw new TypeError("Network request failed")
        throw new Error("no AniList in this test")
    },
    secret: async () => {
        if (keystoreDown) throw new Error("keystore locked")
        return "token"
    },
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    pause: async () => undefined,
}

const ask = (method: string, endpoint: string, body?: unknown) => coreAnswerFor(method, endpoint)!({ body, query: undefined }, environment)

const MEDIA = 1
const loaded = (id: string, playbackType = "onlinestream"): PlayerMessage => ({
    clientId: "c",
    type: "video-loaded",
    payload: { state: { clientId: "c", playerType: "native", playbackInfo: { id, playbackType, media: { id: MEDIA, episodes: 12 }, episode: { episodeNumber: 3, progressNumber: 3 } } } },
})
/** An online episode the provider lists without metadata: only the stream's own parameters say its number */
const bare = (id: string, episodeNumber: number, playbackType = "onlinestream"): PlayerMessage => ({
    clientId: "c",
    type: "video-loaded",
    payload: { state: { clientId: "c", playerType: "native", playbackInfo: { id, playbackType, media: { id: MEDIA, episodes: 12 }, onlinestreamParams: { mediaId: MEDIA, episodeNumber } } } },
})
const at = (id: string, type: string, currentTime: number, duration = 1440): PlayerMessage => ({ clientId: "c", type, payload: { id, clientId: "c", currentTime, duration, paused: false } })
const rows = async () => (await environment.database()).select().from(watchPositions)
// an AniList account on this device: the progress goes into the changes' queue (AniList itself is down in these tests)
const signIn = async () => (await environment.database()).insert(account).values({ id: 1, username: "someone", createdAt: clock, changedAt: clock })

beforeEach(async () => {
    forgetDatabases()
    forgetChanges()
    forgetPlaying()
    database = null
    clock = 1_000_000
    library = { enableWatchContinuity: true, autoUpdateProgress: true }
    await ask("POST", "/api/v1/start", { library })
    anilistDown = false
    keystoreDown = false
})

describe("watch history interfaces (recorded form)", () => {
    it("answers history, item and update like the recording", async () => {
        expect(await ask("GET", "/api/v1/continuity/history")).toEqual({})
        expect(await ask("GET", `/api/v1/continuity/item/${MEDIA}`)).toEqual(recorded.itemBefore)
        expect(await ask("PATCH", "/api/v1/continuity/item", recorded.update.request)).toBe(recorded.update.response)

        const history = await ask("GET", "/api/v1/continuity/history") as Record<string, Record<string, unknown>>
        expect(Object.keys(history)).toEqual(Object.keys(recorded.history))
        const item = history[String(MEDIA)]
        const want = recorded.history["1"] as Record<string, unknown>
        expect(Object.keys(item)).toEqual(Object.keys(want))
        for (const key of Object.keys(want)) expect(typeof item[key]).toBe(typeof want[key])
        expect(item.timeAdded).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d+Z$/)
        const { timeAdded: _a, timeUpdated: _u, ...rest } = want
        expect(item).toMatchObject(rest)

        const found = await ask("GET", `/api/v1/continuity/item/${MEDIA}`) as Record<string, unknown>
        expect(Object.keys(found)).toEqual(Object.keys(recorded.itemAfter))
        expect(found).toMatchObject({ found: true, item: rest })
    })

    it("keeps one row per anime: a later episode replaces it, the time added stays", async () => {
        await ask("PATCH", "/api/v1/continuity/item", recorded.update.request)
        clock += 60_000
        await ask("PATCH", "/api/v1/continuity/item", { options: { ...recorded.update.request.options, episodeNumber: 2, currentTime: 5 } })
        const [row] = await rows()
        expect(row).toMatchObject({ mediaId: MEDIA, episodeNumber: 2, positionSeconds: 5, addedAt: 1_000_000, changedAt: 1_060_000 })
        await expect(ask("PATCH", "/api/v1/continuity/item", { options: { mediaId: MEDIA, kind: "x", episodeNumber: 1, currentTime: 1, duration: 2 } })).rejects.toThrow("invalid kind")
    })

    it("leaves an expired row out (moved from the server's cache with its expiry)", async () => {
        const opened = await environment.database()
        await opened.insert(watchPositions).values({ mediaId: 7, kind: "onlinestream", episodeNumber: 1, positionSeconds: 1, durationSeconds: 2, filepath: "", addedAt: 1, changedAt: 1, expiresAt: clock - 1 })
        expect(await ask("GET", "/api/v1/continuity/history")).toEqual({})
        expect(await ask("GET", "/api/v1/continuity/item/7")).toEqual({ item: null, found: false })
    })

})

describe("the player's videocore messages", () => {
    it("keep the position: status at most every 5 s, seek and close at once", async () => {
        await hearPlayer(loaded("p"), environment)
        await hearPlayer(at("p", "video-status", 10), environment)
        expect((await rows())[0]).toMatchObject({ mediaId: MEDIA, episodeNumber: 3, positionSeconds: 10, kind: "onlinestream" })
        clock += SAVE_EVERY_MS - 1
        await hearPlayer(at("p", "video-status", 14), environment)
        expect((await rows())[0].positionSeconds).toBe(10)
        clock += 1
        await hearPlayer(at("p", "video-status", 15), environment)
        expect((await rows())[0].positionSeconds).toBe(15)
        await hearPlayer(at("p", "video-seeked", 1200), environment)
        expect((await rows())[0].positionSeconds).toBe(1200)
        await hearPlayer(at("p", "video-status", 1203), environment)
        expect(await hearPlayer({ clientId: "c", type: "video-terminated", payload: { id: "p" } }, environment)).toContain("closed")
        expect((await rows())[0].positionSeconds).toBe(1203)
        // the playback is gone: a late status changes nothing
        await hearPlayer(at("p", "video-status", 5), environment)
        expect((await rows())[0].positionSeconds).toBe(1203)
        const item = await ask("GET", `/api/v1/continuity/item/${MEDIA}`) as { item: { currentTime: number, episodeNumber: number } }
        expect(item.item).toMatchObject({ currentTime: 1203, episodeNumber: 3 })
    })

    it("send the 80 % progress once it is taken; a failed one is tried again with a later message", async () => {
        anilistDown = true
        await signIn()
        await hearPlayer(loaded("p"), environment)
        // the first try fails (the account's key cannot be read): not counted as sent
        keystoreDown = true
        await expect(hearPlayer(at("p", "video-completed", 1160), environment)).rejects.toThrow("keystore locked")
        keystoreDown = false
        // a status right after waits for the save pace, then the progress goes out again and is taken
        clock += 1
        expect(await hearPlayer(at("p", "video-status", 1161), environment)).toBe("")
        clock += SAVE_EVERY_MS
        expect(await hearPlayer(at("p", "video-status", 1166), environment)).toContain("progress 3")
        // taken: never a second time
        clock += SAVE_EVERY_MS
        expect(await hearPlayer(at("p", "video-paused", 1170), environment)).toBe("")
    })

    it("try a failed progress a last time when the player closes", async () => {
        anilistDown = true
        await signIn()
        await hearPlayer(loaded("p"), environment)
        keystoreDown = true
        await expect(hearPlayer(at("p", "video-completed", 1160), environment)).rejects.toThrow("keystore locked")
        keystoreDown = false
        const closed = await hearPlayer({ clientId: "c", type: "video-terminated", payload: { id: "p" } }, environment)
        expect(closed).toContain("closed")
        expect(closed).toContain("progress 3")
    })

    it("send the progress of an online episode without metadata, up to the last known episode", async () => {
        anilistDown = true
        await signIn()
        await hearPlayer(bare("p", 3), environment)
        expect(await hearPlayer(at("p", "video-completed", 1160), environment)).toContain("progress 3")
        // the provider counts on from the season before, or gives a special half a number
        for (const number of [13, 3.5, 0]) expect(await hearPlayer(bare("q", number), environment)).toBe("")
        expect(await hearPlayer(bare("r", 3, "torrent"), environment)).toBe("")
    })

    it("send no progress for a number beyond the next episode to air: the provider counts on from the season before", async () => {
        await signIn()
        const running = (id: string, episodeNumber: number): PlayerMessage => ({ clientId: "c", type: "video-loaded", payload: { state: { clientId: "c", playerType: "native", playbackInfo: {
            id, playbackType: "onlinestream", media: { id: MEDIA, episodes: 24, nextAiringEpisode: { episode: 6 } }, onlinestreamParams: { mediaId: MEDIA, episodeNumber } } } } })
        expect(await hearPlayer(running("p", 13), environment)).toBe("")
        // the provider may have the next one before AniList counts it as out
        expect(await hearPlayer(running("q", 6), environment)).toContain("episode 6")
    })

    it("a special (number 0) leaves the kept position of the main episode as it is (DC2)", async () => {
        await hearPlayer(loaded("p"), environment)
        await hearPlayer(at("p", "video-seeked", 700), environment)
        await hearPlayer({ clientId: "c", type: "video-loaded", payload: { state: { clientId: "c", playerType: "native", playbackInfo: {
            id: "s", playbackType: "localfile", media: { id: MEDIA, episodes: 12 }, episode: { type: "special", episodeNumber: 1, progressNumber: 0 }, localFile: { path: "/s1.mkv" } } } } }, environment)
        await hearPlayer(at("s", "video-seeked", 60), environment)
        await ask("PATCH", "/api/v1/continuity/item", { options: { ...recorded.update.request.options, mediaId: MEDIA, episodeNumber: 0, currentTime: 60 } })
        expect(await rows()).toEqual([expect.objectContaining({ episodeNumber: 3, positionSeconds: 700 })])
    })

    it("a paused player writes its place once, not with every status; pause and close keep the last place", async () => {
        await hearPlayer(loaded("p"), environment)
        await hearPlayer(at("p", "video-status", 10), environment)
        await hearPlayer(at("p", "video-paused", 12), environment)
        const paused = clock
        for (let i = 0; i < 3; i++) {
            clock += SAVE_EVERY_MS
            await hearPlayer(at("p", "video-status", 12), environment)
        }
        expect((await rows())[0]).toMatchObject({ positionSeconds: 12, changedAt: paused })
        // plays on: saved again at once
        await hearPlayer(at("p", "video-status", 13), environment)
        expect((await rows())[0]).toMatchObject({ positionSeconds: 13, changedAt: clock })
        await hearPlayer(at("p", "video-status", 14), environment)
        await hearPlayer({ clientId: "c", type: "video-terminated", payload: { id: "p" } }, environment)
        expect((await rows())[0].positionSeconds).toBe(14)
    })

    it("a special (number 0) watched to its end puts no anime on the lists", async () => {
        anilistDown = true
        await signIn()
        await hearPlayer({ clientId: "c", type: "video-loaded", payload: { state: { clientId: "c", playerType: "native", playbackInfo: {
            id: "s", playbackType: "localfile", media: { id: MEDIA, episodes: 12 }, episode: { type: "special", episodeNumber: 1, progressNumber: 0 }, localFile: { path: "/s1.mkv" } } } } }, environment)
        await hearPlayer(at("s", "video-completed", 1160), environment)
        expect(await (await environment.database()).select().from(anilistChanges)).toEqual([])
    })

    it("send no progress before 80 %", async () => {
        anilistDown = true
        await hearPlayer(loaded("p"), environment)
        clock += SAVE_EVERY_MS
        expect(await hearPlayer(at("p", "video-paused", 600), environment)).toBe("")
    })

    it("forget the episode before when the same player loads the next one (no video-terminated in between)", async () => {
        await hearPlayer(loaded("ep3"), environment)
        expect(playingOf("ep3")).toBeDefined()
        await hearPlayer(loaded("ep4"), environment)
        expect(playingOf("ep3")).toBeUndefined()
        expect(playingOf("ep4")).toBeDefined()
        // another player's playback stays
        await hearPlayer({ ...loaded("tv"), clientId: "other" }, environment)
        await hearPlayer(loaded("ep5"), environment)
        expect(playingOf("tv")).toBeDefined()
        expect(playingOf("ep4")).toBeUndefined()
    })

    it("read \"update progress automatically\" again before every write: switched off during the episode, nothing is sent", async () => {
        anilistDown = true
        await signIn()
        await hearPlayer(loaded("p"), environment)
        library = { enableWatchContinuity: true, autoUpdateProgress: false }
        await ask("POST", "/api/v1/start", { library })
        expect(await hearPlayer(at("p", "video-completed", 1160), environment)).toBe("")
        clock += SAVE_EVERY_MS
        expect(await hearPlayer(at("p", "video-status", 1170), environment)).toBe("")
        expect(await hearPlayer({ clientId: "c", type: "video-terminated", payload: { id: "p" } }, environment)).not.toContain("progress")
    })

    it("send the progress when the switch is turned on after the episode started", async () => {
        anilistDown = true
        await signIn()
        library = { enableWatchContinuity: true, autoUpdateProgress: false }
        await ask("POST", "/api/v1/start", { library })
        await hearPlayer(loaded("p"), environment)
        library = { enableWatchContinuity: true, autoUpdateProgress: true }
        await ask("POST", "/api/v1/start", { library })
        expect(await hearPlayer(at("p", "video-completed", 1160), environment)).toContain("progress 3")
    })

    it("keep nothing with the watch history off", async () => {
        library = { enableWatchContinuity: false, autoUpdateProgress: true }
        await ask("POST", "/api/v1/start", { library })
        await hearPlayer(loaded("p"), environment)
        await hearPlayer(at("p", "video-seeked", 100), environment)
        expect(await rows()).toEqual([])
    })
})


describe("the screens' thread (8 ms watch, phase 5a-2b)", () => {
    // On the tablet the writing messages held the thread 15-101 ms "after start, until sql": a message whose statement
    // waited in the database's line behind another request's statement kept its piece open over that wait, and the
    // player's drawing in that time counted as the core's.
    it.each(["video-status", "video-seeked"])("%s waiting in the database's line for another statement is a wait, not the core's piece", async type => {
        let thread = 0
        const pieces: { milliseconds: number, what: string, until: string }[] = []
        const watch = createBlockingWatch({
            now: () => thread,
            onPiece: (milliseconds, what, where) => void pieces.push({ milliseconds, what, until: where.until }),
            free: () => new Promise<void>(resolve => setTimeout(resolve, 0)),
        })
        const driver = sqlDriverFor(openDatabaseSync("core.db") as never)
        // a statement runs on the database's own thread; meanwhile the player draws on the screens' thread for 12 ms
        const statement: typeof driver = async (sql, params, method) => {
            await new Promise<void>(resolve => setTimeout(resolve, 5))
            thread += 12
            return driver(sql, params, method)
        }
        const opened = openCoreDatabase(watch.waiting(statement, "sql"), () => clock, watch.waiting(<T>(pending: Promise<T>) => pending, "database line") as LineWait)
        const measured: CoreEnvironment = { ...environment, database: () => opened, mark: watch.mark }
        const call = async (what: string, work: () => Promise<unknown>) => {
            await Promise.resolve()
            watch.enter(what)
            try {
                await work()
            }
            finally {
                watch.leave()
            }
        }
        await opened
        await call("videocore video-loaded", () => hearPlayer(loaded("p"), measured))
        pieces.length = 0

        // another request's statement is on the database's thread when the player's message comes
        const other = call("GET /api/v1/continuity/history", () => continuityHistory({ path: {}, query: undefined, body: undefined }, measured))
        await new Promise<void>(resolve => setTimeout(resolve, 0))
        await Promise.all([other, call(`videocore ${type}`, () => hearPlayer(at("p", type, 1200), measured))])

        const longest = Math.max(...pieces.map(piece => piece.milliseconds))
        expect(pieces.filter(piece => piece.milliseconds > LONGEST_PIECE_MS)).toEqual([])
        expect(longest).toBeLessThanOrEqual(LONGEST_PIECE_MS)
        const [row] = await (await opened).select().from(watchPositions)
        expect(row.positionSeconds).toBe(1200)
    })
})

describe("default of \"update progress automatically\"", () => {
    it("is on in the core's shape and in the first-start settings", async () => {
        const { SETTINGS_SHAPE } = await import("../settings/shape")
        const { buildGettingStartedPayload, DEFAULT_GETTING_STARTED_FEATURES } = await import("@/features/getting-started/logic/getting-started-payload")
        expect(SETTINGS_SHAPE.library.autoUpdateProgress).toBe(true)
        expect(buildGettingStartedPayload(DEFAULT_GETTING_STARTED_FEATURES).library?.autoUpdateProgress).toBe(true)
    })
})

describe("the question about \"update progress automatically\" while it is off", () => {
    let asked: { mediaId: number, episodeNumber: number, totalEpisodes: number, service: string }[] = []
    let stop = () => undefined as void
    const close = (id: string) => hearPlayer({ clientId: "c", type: "video-terminated", payload: { id } }, environment)
    const queue = async () => (await environment.database()).select().from(anilistChanges)
    const start = async (autoUpdateProgress: boolean, signedIn = true) => {
        anilistDown = true
        const { localStore } = await import("@/lib/storage")
        localStore.removeItem("seanime-mobile-auto-progress-decided")
        const { watchUnsavedEpisodes } = await import("@/lib/anilist/auto-progress-question")
        stop()
        asked = []
        stop = watchUnsavedEpisodes(episode => void asked.push(episode))
        if (signedIn) await signIn()
        library = { enableWatchContinuity: true, autoUpdateProgress }
        await ask("POST", "/api/v1/start", { library })
    }
    const watch = async (id: string) => {
        await hearPlayer(loaded(id), environment)
        await hearPlayer(at(id, "video-completed", 1160), environment)
    }

    it("switch on: never asked, the episode goes to the queue", async () => {
        await start(true)
        await watch("p")
        await close("p")
        expect(asked).toEqual([])
        expect((await queue()).length).toBe(1)
    })

    it("switch off: asked once the player closes, not while it plays, and nothing is sent", async () => {
        await start(false)
        await watch("p")
        expect(asked).toEqual([])
        await close("p")
        expect(asked).toEqual([{ mediaId: MEDIA, episodeNumber: 3, totalEpisodes: 12, service: "anilist" }])
        expect(await queue()).toEqual([])
    })

    it("switch off: asked for every way to watch in the player, online also without the episode's metadata", async () => {
        for (const way of ["onlinestream", "torrent", "debrid", "localfile", "transcode", "mediaserver"]) {
            await start(false, way === "onlinestream")
            await hearPlayer(loaded(way, way), environment)
            await hearPlayer(at(way, "video-completed", 1160), environment)
            await close(way)
            expect(asked.map(episode => episode.episodeNumber), way).toEqual([3])
        }
        await start(false, false)
        await hearPlayer(bare("bare", 3), environment)
        await hearPlayer(at("bare", "video-completed", 1160), environment)
        await close("bare")
        expect(asked.map(episode => episode.episodeNumber)).toEqual([3])
        expect(await queue()).toEqual([])
    })

    it("an episode finished before the player went on to the next one is asked about when it closes", async () => {
        await start(false)
        await watch("p")
        await hearPlayer(loaded("next"), environment)
        expect(asked).toEqual([])
        await close("next")
        expect(asked.length).toBe(1)
    })

    it("an episode left before 80 % asks nothing", async () => {
        await start(false)
        await hearPlayer(loaded("p"), environment)
        await close("p")
        expect(asked).toEqual([])
    })

    it("no: the second episode asks nothing and nothing is sent", async () => {
        await start(false)
        await watch("p")
        await close("p")
        const { noteAutoProgressDecided } = await import("@/lib/anilist/auto-progress-question")
        noteAutoProgressDecided()
        await watch("q")
        await close("q")
        expect(asked.length).toBe(1)
        expect(await queue()).toEqual([])
    })

    it("yes (the switch is set): the second episode goes out on its own, without a question", async () => {
        await start(false)
        await watch("p")
        await close("p")
        await ask("PATCH", "/api/v1/settings/path", { path: "library.autoUpdateProgress", value: true })
        await watch("q")
        await close("q")
        expect(asked.length).toBe(1)
        expect((await queue()).length).toBe(1)
    })

    it("a user who set the switch by hand is never asked", async () => {
        await start(true)
        await ask("PATCH", "/api/v1/settings/path", { path: "library.autoUpdateProgress", value: false })
        await watch("p")
        await close("p")
        expect(asked).toEqual([])
    })

    it("without an AniList or MAL account nothing is asked", async () => {
        const token = environment.secret
        environment.secret = async () => null
        try {
            await start(false, false)
            await watch("p")
            await close("p")
            expect(asked).toEqual([])
        }
        finally {
            environment.secret = token
        }
    })

    it("a downloaded episode: with the switch on it goes to the queue, with it off it is asked about", async () => {
        const { offlineWatched } = await import("./playback")
        await start(true)
        await offlineWatched(environment, { mediaId: MEDIA, episodeNumber: 4, totalEpisodes: 12 })
        expect(asked).toEqual([])
        expect((await queue()).length).toBe(1)
        await ask("POST", "/api/v1/start", { library: { enableWatchContinuity: true, autoUpdateProgress: false } })
        await offlineWatched(environment, { mediaId: MEDIA, episodeNumber: 5, totalEpisodes: 12 })
        expect(asked.map(episode => episode.episodeNumber)).toEqual([5])
    })

    it("the note stays on this device: neither a backup nor the account's sync carries it", async () => {
        const { isDeviceKey, isSyncDeviceKey } = await import("@/lib/backup/app-backup-keys")
        expect(isDeviceKey("seanime-mobile-auto-progress-decided")).toBe(true)
        expect(isSyncDeviceKey("seanime-mobile-auto-progress-decided")).toBe(true)
    })
})

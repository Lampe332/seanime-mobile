// geschrieben nach: Bauplan MAL Teil A (Stück S4: Tests und Randfälle, §4 Abbildung, §5 Fehler), erfundene MAL-Antworten (send.invented.json, auth.invented.json); keine echte MAL-Antwort bis S6

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { MAL_KEPT_FOR_LATER, deleteListEntry, editListEntry, updateProgressOf, updateRepeat, saveImportedEntry } from "../anilist/changes"
import { forgetChanges, sendWaitingChanges } from "../anilist/send-changes"
import { waitingChanges } from "../anilist/change-queue"
import { ANILIST_URL } from "../anilist/client"
import { type ListCollection, type ListKind, keepCollection, storedAnswer, storedEntry } from "../anilist/store"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { account, anilistChanges, malIds } from "../database/schema"
import type { CoreError } from "../errors"
import { onCoreEvent } from "../events"
import { ACCOUNT_TOKEN_SECRET } from "../move/move"
import type { CoreEnvironment, CoreRequest } from "../registry"

import { chooseListService, finishMalLogin, startMalLogin } from "./auth"
import auth from "./auth.invented.json"
import { forgetMalClient, writeMalState } from "./client"
import { MAL_API_URL } from "./config"
import { NOT_ON_MAL } from "./mapping"
import { GONE_FROM_MAL } from "./send"
import invented from "./send.invented.json"
import { MAL_ASIDE_QUESTION } from "./service"

/* The queue of changes sending to MAL while it is the list service, against a fetch double for MAL and AniList. */

type Json = Record<string, unknown>
type Reply = { status: number, body: unknown }
type Call = { url: string, method: string, body: string | undefined }
let clock = 9_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
const sent: Call[] = []
const events: { type: string, payload: unknown }[] = []
let stopListening: (() => void) | null = null
let malReplies: Reply[] = []
let malOffline = false
/** AniList's MAL number of its titles; null: AniList knows the title, it is not on MAL */
const IDMAL: Record<number, number | null> = { 101: 1001, 102: 1002, 103: null, 104: 1004, 201: 2001 }

const environment = {
    fetch: async (url: string, init: { method?: string, body?: string }) => {
        sent.push({ url, method: init.method ?? "GET", body: init.body })
        if (url.startsWith(ANILIST_URL)) {
            const { variables } = JSON.parse(init.body ?? "{}") as { variables: { id?: number } }
            const id = variables.id ?? 0
            const media = { id, idMal: IDMAL[id] ?? null, type: id >= 200 ? "MANGA" : "ANIME", status: "RELEASING", episodes: 12, title: { userPreferred: `Title ${id}` } }
            return new Response(JSON.stringify({ data: { Media: media } }), { status: 200 })
        }
        if (malOffline) throw new TypeError("Network request failed")
        const reply = malReplies.shift() ?? { status: 500, body: {} }
        return new Response(typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body), { status: reply.status })
    },
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) secrets.delete(name)
        else secrets.set(name, value)
    },
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    pause: async () => undefined,
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
} as unknown as CoreEnvironment

const request = (body: unknown) => ({ body }) as unknown as CoreRequest
const failureOf = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error as CoreError)
const malCalls = () => sent.filter(call => call.url.startsWith(MAL_API_URL))
const changesSent = () => malCalls().filter(call => call.url.endsWith("/my_list_status"))
const formOf = (call: Call | undefined) => Object.fromEntries(new URLSearchParams(call?.body ?? ""))
const toasts = async (type: string) => { await new Promise(done => setTimeout(done, 0)); return events.filter(event => event.type === type).map(event => event.payload) }
const entryOf = async (kind: ListKind, id: number) => storedEntry(await environment.database(), kind, id)

const mediaOf = (id: number, type: ListKind) => ({ id, idMal: IDMAL[id] ?? null, type, status: "RELEASING", episodes: 12, chapters: null, title: { userPreferred: `Title ${id}` } })
const entry = (id: number, progress: number, type: ListKind) => ({
    id: 9000 + id, status: "CURRENT", score: 0, progress, repeat: 0, private: false, startedAt: {}, completedAt: {}, media: mediaOf(id, type),
})
const collection = (type: ListKind, entries: Json[]) => ({ MediaListCollection: { lists: [{ name: type === "ANIME" ? "Watching" : "Reading", status: "CURRENT", isCustomList: false, entries }] } }) as unknown as ListCollection
const ownLists = collection("ANIME", [entry(777, 3, "ANIME")])

async function signInToMal(me: Json = auth.me, after: Reply[] = []) {
    const { url } = await startMalLogin(request({ redirectUri: "seanime-native://auth/mal" }), environment)
    malReplies = [{ status: 200, body: auth.token }, { status: 200, body: me }, ...after]
    await finishMalLogin(request({ code: "invented-code", state: new URL(url).searchParams.get("state") }), environment)
}

/** The local account's lists, MAL made the list service (they are put aside), MAL's lists and numbers kept */
async function malIsTheListService() {
    const db = await environment.database()
    await keepCollection(db, "ANIME", ownLists, clock)
    await signInToMal()
    await chooseListService(request({ service: "mal" }), environment)
    await keepCollection(db, "ANIME", collection("ANIME", [entry(101, 1, "ANIME"), entry(102, 4, "ANIME"), entry(103, 1, "ANIME")]), clock)
    await keepCollection(db, "MANGA", collection("MANGA", [entry(201, 3, "MANGA")]), clock)
    await db.insert(malIds).values([
        { malId: 1001, kind: "ANIME", anilistId: 101, total: 12, checkedAt: clock },
        { malId: 1002, kind: "ANIME", anilistId: 102, total: 24, checkedAt: clock },
        { malId: 2001, kind: "MANGA", anilistId: 201, total: 50, totalVolumes: 5, checkedAt: clock },
    ])
    sent.length = 0
    events.length = 0
}

const progress = (kind: ListKind, mediaId: number, n: number, more: Json = {}) =>
    updateProgressOf(kind)(request({ mediaId, ...(kind === "ANIME" ? { episodeNumber: n, totalEpisodes: 12 } : { chapterNumber: n, totalChapters: 50 }), ...more }), environment)
const edit = (mediaId: number, fields: Json) => editListEntry(request({ mediaId, type: "anime", score: 0, progress: 0, ...fields }), environment)

describe("changes sent to MAL", () => {
    beforeEach(async () => {
        // the events of the test before, still on their way, go nowhere
        await new Promise(done => setTimeout(done, 0))
        forgetDatabases()
        forgetMalClient()
        forgetChanges()
        database = null
        secrets.clear()
        sent.length = 0
        events.length = 0
        malReplies = []
        malOffline = false
        clock += 60 * 60 * 1000
        vi.stubEnv("EXPO_PUBLIC_MAL_CLIENT_ID", "test-mal-client")
        vi.spyOn(console, "log").mockImplementation(() => undefined)
        stopListening = onCoreEvent(event => events.push(event))
    })
    afterEach(() => {
        // not one mutation goes to AniList in the whole MAL run
        expect(sent.filter(call => call.url.startsWith(ANILIST_URL) && /\bmutation\b/.test(call.body ?? ""))).toEqual([])
        stopListening?.()
        forgetChanges()
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
    })

    it("list-entry: PATCH of the title's my_list_status with MAL's form, the lists take MAL's answer", async () => {
        await malIsTheListService()
        malReplies = [{ status: 200, body: invented.patchedAnime }]
        expect(await edit(101, { status: "CURRENT", score: 80, progress: 5, startedAt: { year: 2026, month: 11, day: 1 } })).toBe(true)
        expect(changesSent().map(call => `${call.method} ${call.url}`)).toEqual([`PATCH ${MAL_API_URL}/anime/1001/my_list_status`])
        expect(formOf(changesSent()[0])).toEqual({ status: "watching", is_rewatching: "false", score: "8", num_watched_episodes: "5", start_date: "2026-11-01", finish_date: "" })
        expect(await entryOf("ANIME", 101)).toMatchObject({ status: "CURRENT", score: 80, progress: 5, startedAt: { year: 2026, month: 11, day: 1 } })
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("list-entry delete: DELETE on the same address; MAL's 404 counts as removed", async () => {
        await malIsTheListService()
        malReplies = [{ status: 200, body: "" }, { status: 404, body: invented.notFound }]
        expect(await deleteListEntry(request({ mediaId: 101, type: "anime" }), environment)).toBe(true)
        expect(await deleteListEntry(request({ mediaId: 102, type: "anime" }), environment)).toBe(true)
        expect(changesSent().map(call => `${call.method} ${call.url} ${call.body ?? ""}`)).toEqual([
            `DELETE ${MAL_API_URL}/anime/1001/my_list_status `,
            `DELETE ${MAL_API_URL}/anime/1002/my_list_status `,
        ])
        expect(await entryOf("ANIME", 101)).toBeNull()
        expect(await entryOf("ANIME", 102)).toBeNull()
        expect(await waitingChanges(environment)).toBe(0)
        expect(await toasts("error-toast")).toEqual([])
    })

    it("update-progress for anime and manga, update-repeat: the address, method and form of each", async () => {
        await malIsTheListService()
        malReplies = [{ status: 200, body: invented.patchedAnime }, { status: 200, body: invented.patchedManga }, { status: 200, body: invented.patchedAnime }]
        await progress("ANIME", 101, 3)
        await progress("MANGA", 201, 7)
        await updateRepeat(request({ mediaId: 101, repeat: 2 }), environment)
        const [anime, manga, repeat] = changesSent()
        expect([anime, manga, repeat].map(call => `${call?.method} ${call?.url}`)).toEqual([
            `PATCH ${MAL_API_URL}/anime/1001/my_list_status`, `PATCH ${MAL_API_URL}/manga/2001/my_list_status`, `PATCH ${MAL_API_URL}/anime/1001/my_list_status`,
        ])
        expect(formOf(anime)).toEqual({ status: "watching", is_rewatching: "false", num_watched_episodes: "3" })
        expect(formOf(manga)).toEqual({ status: "reading", is_rereading: "false", num_chapters_read: "7" })
        expect(formOf(repeat)).toEqual({ num_times_rewatched: "2" })
        expect(await entryOf("MANGA", 201)).toMatchObject({ status: "CURRENT", progress: 7 })
    })

    it("cuts the progress to MAL's total and dates a title's start the way it is done without AniList", async () => {
        await malIsTheListService()
        malReplies = [{ status: 200, body: invented.patchedAnime }, { status: 200, body: invented.patchedAnime }]
        await edit(101, { status: "CURRENT", progress: 30 })
        expect(formOf(changesSent()[0]).num_watched_episodes).toBe("12")
        // a title MAL's number of which AniList says once: it is kept, a new entry gets today as its start
        await progress("ANIME", 104, 1)
        expect(changesSent()[1]?.url).toBe(`${MAL_API_URL}/anime/1004/my_list_status`)
        expect(formOf(changesSent()[1]).start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        const kept = await (await environment.database()).select().from(malIds)
        expect(kept.find(row => row.anilistId === 104)?.malId).toBe(1004)
        expect(await entryOf("ANIME", 104)).toMatchObject({ progress: 5 })
    })

    it("sends three episodes marked while MAL could not be reached as one request", async () => {
        await malIsTheListService()
        malOffline = true
        for (const n of [2, 3, 4]) expect(await progress("ANIME", 101, n)).toBe(true)
        expect(await entryOf("ANIME", 101)).toMatchObject({ progress: 4 })
        expect(await waitingChanges(environment)).toBe(1)
        expect(await toasts("info-toast")).toEqual([MAL_KEPT_FOR_LATER, MAL_KEPT_FOR_LATER, MAL_KEPT_FOR_LATER])
        malOffline = false
        sent.length = 0
        malReplies = [{ status: 200, body: invented.titleBehind }, { status: 200, body: invented.patchedAnime }]
        await sendWaitingChanges(environment)
        expect(changesSent()).toHaveLength(1)
        expect(formOf(changesSent()[0]).num_watched_episodes).toBe("4")
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("keeps the row on 429, 5xx and no answer, says so, and sends it later", async () => {
        await malIsTheListService()
        const failures: (() => void)[] = [
            () => { malReplies = [1, 2, 3].map(() => ({ status: 429, body: {} })) },
            () => { malReplies = [{ status: 503, body: {} }] },
            () => { malOffline = true },
        ]
        for (const fail of failures) {
            fail()
            events.length = 0
            expect(await updateRepeat(request({ mediaId: 101, repeat: 3 }), environment)).toBe(true)
            expect(await toasts("info-toast")).toEqual([MAL_KEPT_FOR_LATER])
            expect(await waitingChanges(environment)).toBe(1)
            malOffline = false
        }
        malReplies = [{ status: 200, body: invented.patchedAnime }]
        expect([...(await sendWaitingChanges(environment)).values()]).toEqual(["sent"])
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("on 401 keeps the row for a new sign-in, which sends it", async () => {
        await malIsTheListService()
        malReplies = [{ status: 401, body: auth.invalidToken }, { status: 400, body: auth.invalidGrant }]
        expect(await progress("ANIME", 101, 2)).toBe(true)
        expect(await toasts("info-toast")).toEqual([])
        expect(await waitingChanges(environment)).toBe(1)
        // signed out: the queue asks MAL nothing until the sign-in
        sent.length = 0
        expect([...(await sendWaitingChanges(environment)).values()]).toEqual(["signin"])
        expect(malCalls()).toEqual([])
        await signInToMal(auth.me, [{ status: 200, body: invented.titleBehind }, { status: 200, body: invented.patchedAnime }])
        expect(changesSent().map(call => formOf(call).num_watched_episodes)).toEqual(["2"])
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("drops a change MAL refuses (400) and shows MAL's entry again", async () => {
        await malIsTheListService()
        malReplies = [{ status: 400, body: invented.badRequest }, { status: 200, body: invented.titleAhead }]
        const failure = await failureOf(edit(101, { status: "CURRENT", progress: 5 }))
        expect(failure?.message).toContain("400")
        expect(malCalls().map(call => call.method)).toEqual(["PATCH", "GET"])
        expect(malCalls()[1]?.url).toContain("/anime/1001?fields=my_list_status%2Cnum_episodes")
        expect(await entryOf("ANIME", 101)).toMatchObject({ progress: 8 })
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("forgets a title MAL no longer knows (404 on PATCH): number and entry go, the change is dropped", async () => {
        await malIsTheListService()
        malReplies = [{ status: 404, body: invented.notFound }]
        const failure = await failureOf(edit(102, { status: "CURRENT", progress: 5 }))
        expect(failure?.message).toBe(GONE_FROM_MAL)
        const kept = await (await environment.database()).select().from(malIds)
        expect(kept.map(row => row.anilistId)).not.toContain(102)
        expect(await entryOf("ANIME", 102)).toBeNull()
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("sends a removal alone after changes, and the removal first when a change follows it", async () => {
        await malIsTheListService()
        malOffline = true
        await edit(101, { status: "PAUSED", progress: 2 })
        await deleteListEntry(request({ mediaId: 101, type: "anime" }), environment)
        await deleteListEntry(request({ mediaId: 102, type: "anime" }), environment)
        await edit(102, { status: "PLANNING", progress: 0 })
        malOffline = false
        sent.length = 0
        malReplies = [{ status: 200, body: "" }, { status: 200, body: "" }, { status: 200, body: { ...invented.patchedAnime, status: "plan_to_watch" } }]
        await sendWaitingChanges(environment)
        expect(changesSent().map(call => `${call.method} ${call.url.slice(MAL_API_URL.length)}`)).toEqual([
            "DELETE /anime/1001/my_list_status", "DELETE /anime/1002/my_list_status", "PATCH /anime/1002/my_list_status",
        ])
        expect(formOf(changesSent()[2])).toMatchObject({ status: "plan_to_watch" })
        expect(await entryOf("ANIME", 101)).toBeNull()
        expect(await entryOf("ANIME", 102)).toMatchObject({ status: "PLANNING" })
    })

    it("does not lower a progress MAL moved on from meanwhile", async () => {
        await malIsTheListService()
        malOffline = true
        await progress("ANIME", 101, 3)
        malOffline = false
        sent.length = 0
        malReplies = [{ status: 200, body: invented.titleAhead }]
        await sendWaitingChanges(environment)
        expect(malCalls().map(call => call.method)).toEqual(["GET"])
        expect(await entryOf("ANIME", 101)).toMatchObject({ progress: 8 })
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("an import only adds to the entry MAL has", async () => {
        await malIsTheListService()
        sent.length = 0
        malReplies = [{ status: 200, body: { id: 1001, title: "Title", my_list_status: { status: "completed", score: 9, num_episodes_watched: 12, is_rewatching: false, num_times_rewatched: 0, updated_at: "2026-11-13T09:00:00+00:00" } } }]
        await saveImportedEntry(environment, "ANIME", 101, { status: "CURRENT", progress: 3, score: 40, repeat: 0 })
        expect(changesSent()).toEqual([])
        expect(await entryOf("ANIME", 101)).toMatchObject({ status: "COMPLETED", progress: 12, score: 90 })
    })

    it("refuses the user's change of a title without a MAL number (422); the app's own one says so once", async () => {
        await malIsTheListService()
        const failure = await failureOf(edit(103, { status: "CURRENT", progress: 2 }))
        expect([failure?.status, failure?.message]).toEqual([422, NOT_ON_MAL])
        expect(await progress("ANIME", 103, 2, { auto: true })).toBe(true)
        expect(await progress("ANIME", 103, 3, { auto: true })).toBe(true)
        expect(await toasts("info-toast")).toEqual([NOT_ON_MAL])
        expect(sent.filter(call => call.url.startsWith(ANILIST_URL))).toHaveLength(1)
        expect(malCalls()).toEqual([])
        expect(await waitingChanges(environment)).toBe(0)
    })

    it("leaves AniList's rows while MAL is the list service, and MAL's while AniList is", async () => {
        await malIsTheListService()
        const db = await environment.database()
        await db.insert(anilistChanges).values({ account: "anilist_user", mediaId: 101, kind: "ANIME", action: "save", change: { fields: { progress: 9 }, base: null }, createdAt: clock, changedAt: clock })
        malReplies = [{ status: 200, body: invented.patchedAnime }]
        await updateRepeat(request({ mediaId: 102, repeat: 1 }), environment)
        expect(changesSent().map(call => call.url)).toEqual([`${MAL_API_URL}/anime/1002/my_list_status`])
        expect((await db.select().from(anilistChanges)).map(row => row.account)).toEqual(["anilist_user"])

        // AniList the list service again (an account with a token): MAL's row waits, nothing goes anywhere
        await db.delete(anilistChanges)
        await db.insert(anilistChanges).values({ account: "mal:invented_user", mediaId: 102, kind: "ANIME", action: "save", change: { fields: { repeat: 4 }, base: null }, createdAt: clock, changedAt: clock })
        await db.insert(account).values({ id: 1, username: "anilist_user", createdAt: clock, changedAt: clock })
        secrets.set(ACCOUNT_TOKEN_SECRET, "invented-anilist-token")
        await writeMalState(environment, { listService: "anilist" })
        sent.length = 0
        expect([...(await sendWaitingChanges(environment)).values()]).toEqual(["kept"])
        expect(sent).toEqual([])
        expect(await waitingChanges(environment)).toBe(1)
    })

    it("drops what waits for a MAL account when another one signs in; the local lists put aside stay whole", async () => {
        await malIsTheListService()
        const db = await environment.database()
        const aside = await storedAnswer(db, MAL_ASIDE_QUESTION("ANIME"))
        expect(aside).not.toBeNull()
        malReplies = [{ status: 404, body: invented.notFound }]
        await failureOf(edit(102, { status: "CURRENT", progress: 5 }))
        malOffline = true
        await progress("ANIME", 101, 2)
        malOffline = false
        expect(await waitingChanges(environment)).toBe(1)
        sent.length = 0
        await signInToMal(auth.otherMe)
        expect(await waitingChanges(environment)).toBe(0)
        expect(changesSent()).toEqual([])
        expect(await storedAnswer(db, MAL_ASIDE_QUESTION("ANIME"))).toEqual(aside)
        // back to AniList: the local account's own lists return as they were
        await chooseListService(request({ service: "anilist", discardWaiting: true }), environment)
        expect(await entryOf("ANIME", 777)).toMatchObject({ progress: 3 })
    })
})

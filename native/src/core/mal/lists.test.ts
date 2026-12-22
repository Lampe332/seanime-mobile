// geschrieben nach: Bauplan MAL Teil A (Stück S3), erfundene MAL-Antworten (lists.invented.json, auth.invented.json) und die Aufzeichnung der AniList-Listen (anilist.recorded.json, nur Feldnamen); keine echte MAL-Antwort bis S6

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { rawCollectionOf } from "../anilist/anilist"
import recorded from "../anilist/anilist.recorded.json"
import { ANILIST_LOCKED, ANILIST_URL, AnilistFailure, changeAnilist, clientFor } from "../anilist/client"
import { ACCOUNT_TOKEN_SECRET } from "../move/move"
import { type ListCollection, keepCollection, storedCollection } from "../anilist/store"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { anilistChanges, malIds } from "../database/schema"
import type { CoreError } from "../errors"
import { listEntries } from "../library/home"
import type { CoreEnvironment, CoreRequest } from "../registry"

import { chooseListService, finishMalLogin, logoutMal, malStatus, startMalLogin } from "./auth"
import auth from "./auth.invented.json"
import { forgetMalClient } from "./client"
import { MAL_API_URL } from "./config"
import { MAL_BLOCK } from "./ids"
import { unmatchedTitles } from "./lists"
import invented from "./lists.invented.json"

/* MAL's lists read into the store in AniList's form, against a fetch double for MAL and AniList. */

type Json = Record<string, unknown>
type Reply = { status: number, body: unknown }
let clock = 5_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
const sent: { url: string, body: string | undefined }[] = []
let malReplies: Reply[] = []
/** AniList's answer to the MAL numbers: a title per number, except those it does not know; same AniList number for a pair */
let anilistDown = false
const NOT_ON_ANILIST = new Set([30276])
const SAME_TITLE: Record<number, number> = { 16498: 11061 }
const askedIds: number[][] = []
const later: (() => Promise<unknown>)[] = []

const mediaOf = (malId: number, type: string) => ({
    id: 100_000 + (SAME_TITLE[malId] ?? malId), idMal: malId, type, status: "FINISHED", episodes: 12, chapters: null,
    title: { userPreferred: `Title ${malId}`, romaji: `Title ${malId}`, english: null, native: null }, tags: [{ name: "Action" }],
})

const environment = {
    fetch: async (url: string, init: { body?: string }) => {
        sent.push({ url, body: init.body })
        if (url.startsWith(ANILIST_URL)) {
            if (anilistDown) return new Response(JSON.stringify({ errors: [{ message: "down" }] }), { status: 503 })
            const { query, variables } = JSON.parse(init.body ?? "{}") as { query: string, variables: { ids: number[] } }
            askedIds.push(variables.ids)
            const type = query.includes("type: MANGA") ? "MANGA" : "ANIME"
            const media = variables.ids.filter(id => !NOT_ON_ANILIST.has(id)).map(id => mediaOf(id, type))
            return new Response(JSON.stringify({ data: { Page: { media } } }), { status: 200 })
        }
        const reply = malReplies.shift() ?? { status: 500, body: {} }
        return new Response(JSON.stringify(reply.body), { status: reply.status })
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
    unasked: async (_what: string, work: () => Promise<unknown>) => {
        later.push(work)
    },
} as unknown as CoreEnvironment

const request = (body: unknown) => ({ body }) as unknown as CoreRequest
const failureOf = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error as CoreError)
const entriesOf = (lists: ListCollection | null) => (lists?.MediaListCollection.lists ?? []).flatMap(list => list.entries ?? []) as Json[]
const malCalls = () => sent.filter(call => call.url.startsWith(`${MAL_API_URL}/users/@me/`))
const anilistCalls = () => sent.filter(call => call.url.startsWith(ANILIST_URL))

async function signInToMal() {
    const { url } = await startMalLogin(request({ redirectUri: "seanime-native://auth/mal" }), environment)
    malReplies = [{ status: 200, body: auth.token }, { status: 200, body: auth.me }]
    await finishMalLogin(request({ code: "invented-code", state: new URL(url).searchParams.get("state") }), environment)
}

async function malIsTheListService() {
    await signInToMal()
    await chooseListService(request({ service: "mal" }), environment)
    sent.length = 0
}

const readAnime = () => rawCollectionOf("ANIME")(request(undefined), environment)

describe("MAL's lists in AniList's form", () => {
    beforeEach(() => {
        forgetDatabases()
        forgetMalClient()
        database = null
        secrets.clear()
        sent.length = 0
        malReplies = []
        askedIds.length = 0
        later.length = 0
        anilistDown = false
        clock += 60 * 60 * 1000
        vi.stubEnv("EXPO_PUBLIC_MAL_CLIENT_ID", "test-mal-client")
        vi.spyOn(console, "log").mockImplementation(() => undefined)
    })
    afterEach(() => {
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
    })

    it("keeps the matched titles as AniList entries; the unknown one and the older of a pair are named as unmatched", async () => {
        await malIsTheListService()
        malReplies = [{ status: 200, body: invented.animelist }]
        const lists = await readAnime()
        const entries = entriesOf(lists)
        expect(entries.map(entry => (entry.media as Json).id).sort()).toEqual([100_021, 101_535, 105_114, 111_061])
        // the pair on one AniList title: the one changed last (on hold, 2023) stays
        expect(entries.find(entry => (entry.media as Json).id === 111_061)?.status).toBe("PAUSED")
        expect(malCalls()[0]!.url).toContain("nsfw=true")
        // the entry has the fields of AniList's entries, no others
        const recordedKeys = new Set(entriesOf(recorded.animeCollection as unknown as ListCollection).flatMap(entry => Object.keys(entry)))
        for (const entry of entries) for (const key of Object.keys(entry)) expect(recordedKeys).toContain(key)
        expect(await unmatchedTitles(environment)).toEqual(expect.arrayContaining([
            { malId: 30276, kind: "ANIME", title: "Invented Anime Planned" },
            { malId: 16498, kind: "ANIME", title: "Invented Anime Dropped" },
        ]))
        // Home reads them like AniList's
        const home = await listEntries(environment as never)
        expect(home.map(item => item.status).sort()).toEqual(["COMPLETED", "CURRENT", "PAUSED", "REPEATING"].sort())
    })

    it("counts as not on AniList only the titles of the user's own list, not other numbers kept in mal_ids", async () => {
        // a list import or an older list left numbers without an AniList title behind
        const kept = await environment.database()
        await kept.insert(malIds).values([{ malId: 777_001, kind: "ANIME", anilistId: null, title: "Imported Elsewhere", checkedAt: clock }, { malId: 777_002, kind: "MANGA", anilistId: null, title: null, checkedAt: clock }])
        await malIsTheListService()
        expect((await malStatus(environment)).unmatched).toBe(0)
        malReplies = [{ status: 200, body: invented.animelist }]
        await readAnime()
        expect((await malStatus(environment)).unmatched).toBe(1)
        const unmatched = await unmatchedTitles(environment)
        expect(unmatched.map(title => title.malId).sort()).toEqual([16498, 30276])
        // with AniList as the list service nothing of MAL's list is named
        await chooseListService(request({ service: "anilist" }), environment)
        expect((await malStatus(environment)).unmatched).toBe(0)
    })

    it("follows paging.next and asks AniList only for numbers it does not know, in blocks of 50", async () => {
        await malIsTheListService()
        const second = { data: [{ ...invented.mangalist.data[0], node: { ...invented.mangalist.data[0]!.node, id: 99 } }], paging: {} }
        malReplies = [{ status: 200, body: invented.mangalist }, { status: 200, body: second }]
        const manga = await rawCollectionOf("MANGA")(request(undefined), environment)
        expect(malCalls()).toHaveLength(2)
        expect(malCalls()[1]!.url).toContain("offset=3")
        expect(entriesOf(manga)).toHaveLength(invented.mangalist.data.length + 1)

        const many = { data: Array.from({ length: 2 * MAL_BLOCK + 20 }, (_, n) => ({ ...invented.animelist.data[0], node: { id: 50_000 + n, title: `Many ${n}`, num_episodes: 12 } })), paging: {} }
        askedIds.length = 0
        malReplies = [{ status: 200, body: many }]
        expect(entriesOf(await readAnime())).toHaveLength(many.data.length)
        expect(askedIds.map(ids => ids.length)).toEqual([MAL_BLOCK, MAL_BLOCK, 20])
        askedIds.length = 0
        malReplies = [{ status: 200, body: many }]
        await readAnime()
        expect(askedIds).toEqual([])
    })

    it("answers the kept lists when MAL cannot be reached", async () => {
        await malIsTheListService()
        malReplies = [{ status: 200, body: invented.animelist }]
        const read = await readAnime()
        malReplies = Array.from({ length: 10 }, () => ({ status: 503, body: {} }))
        expect(entriesOf(await readAnime())).toEqual(entriesOf(read))
    })

    it("changes nothing on AniList while MAL is the list service", async () => {
        await malIsTheListService()
        secrets.set(ACCOUNT_TOKEN_SECRET, "invented-anilist-token")
        const failure = await changeAnilist(clientFor(environment), "mutation Save($id: Int) { SaveMediaListEntry(mediaId: $id) { id } }", { id: 1 })
            .then(() => null, (error: unknown) => error)
        expect(failure).toBeInstanceOf(AnilistFailure)
        expect((failure as AnilistFailure).status).toBe(403)
        expect((failure as AnilistFailure).message).toBe(ANILIST_LOCKED)
        expect(anilistCalls()).toEqual([])
    })

    it("does not switch with changes waiting for MAL unless they are given up", async () => {
        await malIsTheListService()
        const db = await environment.database()
        await db.insert(anilistChanges).values({ account: "mal:invented_user", mediaId: 1, kind: "ANIME", action: "save", change: {}, createdAt: clock, changedAt: clock })
        const failure = await failureOf(chooseListService(request({ service: "anilist" }), environment))
        expect(failure?.status).toBe(409)
        expect(failure?.extra).toEqual({ waiting: 1 })
        expect((await chooseListService(request({ service: "anilist", discardWaiting: true }), environment)).listService).toBe("anilist")
    })

    it("puts the local account's lists aside while MAL is the list service and brings them back", async () => {
        const db = await environment.database()
        const own = { MediaListCollection: { lists: [{ name: "Watching", status: "CURRENT", isCustomList: false, entries: [
            { id: 1, status: "CURRENT", progress: 3, media: { id: 777, idMal: 7, type: "ANIME", title: { userPreferred: "Own title" } } },
        ] }] } } as unknown as ListCollection
        await keepCollection(db, "ANIME", own, clock)
        await malIsTheListService()
        malReplies = [{ status: 200, body: invented.animelist }]
        expect(entriesOf(await readAnime()).map(entry => (entry.media as Json).id)).not.toContain(777)

        await chooseListService(request({ service: "anilist" }), environment)
        expect(entriesOf(await storedCollection(db, "ANIME")).map(entry => (entry.media as Json).id)).toEqual([777])
        expect(entriesOf(await readAnime()).map(entry => (entry.media as Json).id)).toEqual([777])
        // signing out of MAL while it is the list service brings them back too
        await chooseListService(request({ service: "mal" }), environment)
        await logoutMal(request(undefined), environment)
        expect(entriesOf(await storedCollection(db, "ANIME")).map(entry => (entry.media as Json).id)).toEqual([777])
    })

    it("looks the rest up outside the request", async () => {
        await malIsTheListService()
        const many = { data: Array.from({ length: 10 * MAL_BLOCK + 7 }, (_, n) => ({ ...invented.animelist.data[0], node: { id: 60_000 + n, title: null } })), paging: {} }
        // an episode ticked off while the rest is looked up
        const [first, ...others] = many.data
        const changed = { ...many, data: [{ ...first!, list_status: { ...first!.list_status, status: "watching", num_episodes_watched: 9 } }, ...others] }
        malReplies = [{ status: 200, body: many }, { status: 200, body: changed }]
        expect(entriesOf(await readAnime())).toHaveLength(10 * MAL_BLOCK)
        expect(later).toHaveLength(1)
        await later[0]!()
        expect(askedIds.at(-1)).toHaveLength(7)
        const kept = entriesOf(await storedCollection(await environment.database(), "ANIME"))
        expect(kept).toHaveLength(many.data.length)
        expect(kept.filter(entry => entry.progress === 9)).toHaveLength(1)
    })

    it("leaves the lists alone when AniList is the list service again before the rest is looked up", async () => {
        const db = await environment.database()
        const own = { MediaListCollection: { lists: [{ name: "Watching", status: "CURRENT", isCustomList: false, entries: [
            { id: 1, status: "CURRENT", progress: 3, media: { id: 777, idMal: 7, type: "ANIME", title: { userPreferred: "Own title" } } },
        ] }] } } as unknown as ListCollection
        await keepCollection(db, "ANIME", own, clock)
        await malIsTheListService()
        const many = { data: Array.from({ length: 10 * MAL_BLOCK + 7 }, (_, n) => ({ ...invented.animelist.data[0], node: { id: 60_000 + n, title: null } })), paging: {} }
        malReplies = [{ status: 200, body: many }, { status: 200, body: many }]
        await readAnime()
        expect(later).toHaveLength(1)
        await chooseListService(request({ service: "anilist" }), environment)
        await later[0]!()
        expect(entriesOf(await storedCollection(db, "ANIME")).map(entry => (entry.media as Json).id)).toEqual([777])
    })

    // last: AniList's failures may switch the shared cache-only state on
    it("keeps what is known when AniList does not answer the numbers", async () => {
        await malIsTheListService()
        malReplies = [{ status: 200, body: invented.animelist }]
        const read = entriesOf(await readAnime())
        anilistDown = true
        const more = { data: [...invented.animelist.data, { ...invented.animelist.data[0], node: { id: 70_001, title: "New" } }], paging: {} }
        malReplies = [{ status: 200, body: more }]
        expect(entriesOf(await readAnime())).toEqual(read)
        expect(later).toEqual([])
    })
})

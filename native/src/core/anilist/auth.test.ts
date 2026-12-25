// geschrieben nach: App-Code anilist-login-mobile.tsx/settings-app.tsx (Anmelden mit Token, Abmelden, Antwort = Status), öffentliche AniList-Doku (Viewer) und docs/EIGENER-KERN.md §4p; kein Server-Quelltext
import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { account, anilistChanges, anilistListEntries, anilistMedia } from "../database/schema"
import { ACCOUNT_TOKEN_SECRET } from "../move/move"
import { type CoreEnvironment, type CoreMethod, matchCoreRoute } from "../registry"
import { OTHER_ACCOUNT_REFUSED } from "./auth"
import { LOCAL_LISTS_QUESTION, localCollection } from "./change-queue"
import { keepCollection, storedAnswer, storedCollection } from "./store"
import { ANILIST_URL, type HttpFetch } from "./client"

/* Signing in and out in the core (phase 5a-3). Names, numbers and tokens are made up. */

type Json = Record<string, unknown>

const now = Date.UTC(2026, 10, 14)
let database: CoreDatabase | null = null
let secrets = new Map<string, string>()
let told: string[] = []
let only: number | null = null
let tokensSeen: string[] = []
/** Lists asked for are answered once this is done */
let listsHeld: Promise<void> = Promise.resolve()
let listsAsked: (() => void) | null = null

const httpFetch: HttpFetch = async (url, init) => {
    if (url !== ANILIST_URL) throw new TypeError(`no network in tests: ${url}`)
    tokensSeen.push(init.headers?.Authorization ?? "")
    if (String(init.body).includes("MediaListCollection")) {
        listsAsked?.()
        await listsHeld
        const lists = [{ name: "Watching", status: "CURRENT", isCustomList: false, entries: [{ id: 9, status: "CURRENT", progress: 3, media: { id: 5 } }] }]
        return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { MediaListCollection: { lists } } }) }
    }
    const viewer = { id: 77, name: "Made Up", avatar: { large: "https://img.example/l.png", medium: "https://img.example/m.png" }, isBlocked: false, options: { displayAdultContent: false, airingNotifications: true, profileColor: "blue" } }
    return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ data: { Viewer: viewer } }) }
}

const environment = {
    fetch: httpFetch,
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => void (value === null ? secrets.delete(name) : secrets.set(name, value)),
    server: async (method: CoreMethod, endpoint: string) => {
        told.push(`${method} ${endpoint}`)
        return { serverReady: true, user: null }
    },
    onlyAccount: () => only,
    database: async () => database ??= await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => now),
    now: () => now,
    pause: async () => undefined,
} as unknown as CoreEnvironment

async function post(endpoint: string, body: unknown = null): Promise<unknown> {
    const matched = matchCoreRoute("POST", endpoint)
    if (!matched) throw new Error(`no route: ${endpoint}`)
    expect(matched.route.area).toBe("anilist")
    return matched.route.answer({ path: matched.path, query: null, body }, environment)
}

beforeEach(() => {
    forgetDatabases()
    database = null
    secrets = new Map()
    told = []
    only = null
    tokensSeen = []
})

describe("auth", () => {
    it("signs in: token in the secured storage, viewer in the account, server told, status answered", async () => {
        const status = await post("/api/v1/auth/login", { token: " made-up-token " }) as Json
        expect(secrets.get(ACCOUNT_TOKEN_SECRET)).toBe("made-up-token")
        expect(tokensSeen[0]).toContain("made-up-token")
        const opened = await environment.database()
        const [row] = await opened.select().from(account)
        expect(row.username).toBe("Made Up")
        // the id stays: the app's saved accounts know an account by it (the recorded status had none, an extra field)
        expect(Object.keys(JSON.parse(row.viewer ?? "{}") as Json).sort()).toEqual(["avatar", "id", "isBlocked", "name", "options"])
        expect(status.serverReady).toBe(true)
    })

    it("forgets the kept lists when another account signs in", async () => {
        const opened = await environment.database()
        await opened.insert(account).values({ id: 1, username: "Someone Else", viewer: "{}", createdAt: now, changedAt: now })
        const [media] = await opened.insert(anilistMedia).values({ anilistId: 5, kind: "ANIME", content: { id: 5 }, changedAt: now }).returning({ id: anilistMedia.id })
        await opened.insert(anilistListEntries).values({ anilistId: 1, media: media.id, kind: "ANIME", list: 0, position: 0, content: {}, changedAt: now })
        await post("/api/v1/auth/login", { token: "t" })
        expect(await opened.select().from(anilistListEntries)).toEqual([])
    })

    it("keeps the lists and the waiting changes when the same account signs in under a new name", async () => {
        const opened = await environment.database()
        await opened.insert(account).values({ id: 1, username: "Old Name", viewer: JSON.stringify({ id: 77, name: "Old Name" }), createdAt: now, changedAt: now })
        await keepCollection(opened, "ANIME", { MediaListCollection: { lists: [{ status: "CURRENT", isCustomList: false, entries: [{ id: 1, status: "CURRENT", progress: 2, media: { id: 5 } }] }] } }, now)
        const change = { mediaId: 5, kind: "ANIME", action: "progress", change: { progress: 3 }, createdAt: now, changedAt: now }
        await opened.insert(anilistChanges).values([{ ...change, account: "Old Name" }, { ...change, mediaId: 6, account: "mal:Old Name" }])
        // the sending after the sign-in waits, so that the rows can be looked at
        let asked = 0
        await matchCoreRoute("POST", "/api/v1/auth/login")!.route.answer(
            { path: {}, query: null, body: { token: "t" } },
            { ...environment, unasked: async () => void (asked += 1) } as unknown as CoreEnvironment,
        )
        expect(asked).toBe(1)
        expect(await storedCollection(opened, "ANIME")).not.toBeNull()
        expect((await opened.select().from(anilistChanges)).map(row => row.account)).toEqual(["Made Up", "mal:Old Name"])
    })

    it("forgets the local account's empty lists at sign-in, so that the home screen asks AniList (4.0.1)", async () => {
        const opened = await environment.database()
        // the home screen before signing in: the local account's lists, kept empty (changes.ts localCollection)
        expect(await localCollection(opened, "ANIME", now)).toEqual({ MediaListCollection: { lists: [] } })
        await post("/api/v1/auth/login", { token: "t" })
        expect(await storedCollection(opened, "ANIME")).toBeNull()
    })

    it("keeps the local account's lists aside at sign-in while forgetting them as the core's lists", async () => {
        const opened = await environment.database()
        await keepCollection(opened, "ANIME", { MediaListCollection: { lists: [{ status: "CURRENT", isCustomList: false, entries: [{ id: 1, status: "CURRENT", progress: 2, media: { id: 5 } }] }] } }, now)
        await post("/api/v1/auth/login", { token: "t" })
        expect(await storedCollection(opened, "ANIME")).toBeNull()
        const aside = await storedAnswer(opened, LOCAL_LISTS_QUESTION("ANIME")) as { MediaListCollection: { lists: { entries: unknown[] }[] } }
        expect(aside.MediaListCollection.lists[0].entries).toHaveLength(1)
    })

    it("signs in the test account only, when the app names one", async () => {
        only = 12
        await expect(post("/api/v1/auth/login", { token: "t" })).rejects.toThrow(OTHER_ACCOUNT_REFUSED)
        expect(secrets.size).toBe(0)
        expect(told).toEqual([])
        only = 77
        await post("/api/v1/auth/login", { token: "t" })
        expect(secrets.get(ACCOUNT_TOKEN_SECRET)).toBe("t")
    })

    it("refuses a missing token", async () => {
        await expect(post("/api/v1/auth/login", {})).rejects.toThrow("missing token")
    })

    it("signs out: token and account gone, server told", async () => {
        await post("/api/v1/auth/login", { token: "t" })
        told = []
        await post("/api/v1/auth/logout")
        expect(secrets.has(ACCOUNT_TOKEN_SECRET)).toBe(false)
        expect(await (await environment.database()).select().from(account)).toEqual([])
    })

    it("lists still being read at sign-out are not shown as the local account's", async () => {
        await post("/api/v1/auth/login", { token: "t" })
        let release = () => {}
        listsHeld = new Promise(resolve => release = resolve)
        const asked = new Promise<void>(resolve => listsAsked = resolve)
        const matched = matchCoreRoute("GET", "/api/v1/anilist/collection/raw")!
        const reading = matched.route.answer({ path: matched.path, query: null, body: null }, environment)
        await asked
        await post("/api/v1/auth/logout")
        release()
        expect(await reading).toEqual({ MediaListCollection: { lists: [] } })
    })
})

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import type { CoreEnvironment } from "../registry"

import { adapterOf, backoffMs, forgetTrackerAdapters, registerTrackerAdapter, TRACKER_SECRETS } from "./config"
import { forgetTrackerSenders, liveSession, retryAfterSecondsOf, retryTracker, sendTrackerQueue, startTrackerQueues } from "./queue"
import { disconnectTracker, enqueueTracker, keepSession, saveAccount, trackerStatus } from "./store"
import type { SendAnswer, TrackerAdapter, TrackerSession } from "./types"

let clock = 1_000_000
let database: Promise<CoreDatabase> | null = null
const secrets = new Map<string, string>()
const environment = {
    fetch: (() => Promise.reject(new Error("no network in this test"))) as never,
    secret: async (name: string) => secrets.get(name) ?? null,
    keepSecret: async (name: string, value: string | null) => {
        if (value === null) secrets.delete(name)
        else secrets.set(name, value)
    },
    database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => clock),
    now: () => clock,
    sleep: async (ms: number) => {
        clock += Math.max(0, ms)
    },
} as unknown as CoreEnvironment

/* The send queue on a real SQLite, with a service that answers what each test says and a clock that sleeps at once. */

function serviceAnswering(answers: SendAnswer[], renewed: TrackerSession | Error | null = { access: "new", refresh: "r2", expiresAt: null }) {
    const sent: { at: number, item: string, access: string }[] = []
    let refreshes = 0
    const adapter: TrackerAdapter = {
        service: "simkl",
        requestCode: async () => Promise.reject(new Error("not in this test")),
        checkCode: async () => ({ state: "pending" }),
        refresh: async () => {
            refreshes += 1
            if (renewed instanceof Error) throw renewed
            return renewed
        },
        send: async (entries, session) => {
            sent.push({ at: clock, item: entries[0].item, access: session.access })
            return answers.shift() ?? { status: 200 }
        },
        username: async () => "tester",
    }
    registerTrackerAdapter(adapter)
    return { sent, refreshes: () => refreshes }
}

function add(item: string) {
    return enqueueTracker("simkl", { kind: "history", item, payload: { item }, watchedAt: clock }, environment)
}

describe("tracker queue", () => {
    beforeEach(async () => {
        forgetDatabases()
        database = null
        secrets.clear()
        clock = 1_000_000
        vi.stubEnv("EXPO_PUBLIC_SIMKL_CLIENT_ID", "test-client")
        vi.spyOn(console, "log").mockImplementation(() => undefined)
        await saveAccount("simkl", "tester", environment)
        await keepSession("simkl", { access: "old", refresh: "r1", expiresAt: null }, environment)
    })
    afterEach(() => {
        forgetTrackerAdapters()
        forgetTrackerSenders()
        vi.unstubAllEnvs()
        vi.restoreAllMocks()
    })

    it("sends in order, at least 1.1 s apart", async () => {
        const { sent } = serviceAnswering([])
        await add("1:1")
        await add("1:2")
        await add("1:3")
        await sendTrackerQueue("simkl", environment)
        expect(sent.map(one => one.item)).toEqual(["1:1", "1:2", "1:3"])
        expect(sent[1].at - sent[0].at).toBeGreaterThanOrEqual(1100)
        expect(sent[2].at - sent[1].at).toBeGreaterThanOrEqual(1100)
        expect((await trackerStatus("simkl", environment)).waiting).toBe(0)
    })

    it("waits as long as 429 Retry-After says, without counting a try", async () => {
        const { sent } = serviceAnswering([{ status: 429, retryAfterSeconds: 7 }])
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent).toHaveLength(2)
        expect(sent[1].at - sent[0].at).toBeGreaterThanOrEqual(7000)
        expect(retryAfterSecondsOf("7", clock)).toBe(7)
        expect(retryAfterSecondsOf(new Date(clock + 30_000).toUTCString(), clock)).toBe(30)
        expect(retryAfterSecondsOf("soon", clock)).toBeUndefined()
    })

    it("doubles the wait after 5xx up to 60 s and gives up after 5 tries", async () => {
        const { sent } = serviceAnswering([{ status: 500 }, { status: 504 }, { status: 503 }, { status: 502 }, { status: 500 }])
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent).toHaveLength(5)
        expect(sent.slice(1).map((one, index) => one.at - sent[index].at)).toEqual([5000, 10000, 20000, 40000])
        expect([1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([5000, 10000, 20000, 40000, 60000, 60000])
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 1 })
        await retryTracker("simkl", environment)
        await sendTrackerQueue("simkl", environment)
        expect(sent).toHaveLength(6)
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 0 })
    })

    it("does not count tries without a network, however long it lasts", async () => {
        const { sent } = serviceAnswering(Array.from({ length: 12 }, () => ({ status: 0 })))
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent).toHaveLength(13)
        const pauses = sent.slice(1).map((one, index) => one.at - sent[index].at)
        expect(pauses.slice(0, 3)).toEqual([5000, 10000, 20000])
        expect(Math.max(...pauses)).toBe(15 * 60 * 1000)
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 0 })
    })

    it("waits for the network of an offline device and then sends by itself", async () => {
        const { sent } = serviceAnswering([{ status: 0 }])
        const listeners = new Set<(network: unknown) => void>()
        const offline = { known: true, connected: false, metered: false }
        const device = { network: async () => offline, onNetwork: (listener: (network: unknown) => void) => {
            listeners.add(listener)
            listener(offline)
            return () => listeners.delete(listener)
        } }
        await add("1:1")
        const sending = sendTrackerQueue("simkl", { ...environment, offline: async () => device } as unknown as CoreEnvironment)
        await vi.waitFor(() => expect(listeners.size).toBe(1))
        expect(sent).toHaveLength(1)
        listeners.forEach(listener => listener({ known: true, connected: true, metered: false }))
        await sending
        expect(sent).toHaveLength(2)
        expect(listeners.size).toBe(0)
    })

    it("tries given-up entries again at the next start of the app", async () => {
        const { sent } = serviceAnswering([{ status: 500 }, { status: 500 }, { status: 500 }, { status: 500 }, { status: 500 }])
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect((await trackerStatus("simkl", environment)).gaveUp).toBe(1)
        forgetTrackerSenders()
        await startTrackerQueues(environment)
        expect(sent).toHaveLength(6)
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 0 })
    })

    it("does not revive given-up entries on every status request, only after an hour", async () => {
        const { sent } = serviceAnswering(Array.from({ length: 5 }, () => ({ status: 500 })))
        await startTrackerQueues(environment)
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        await startTrackerQueues(environment)
        expect(sent).toHaveLength(5)
        clock += 2 * 60 * 60 * 1000
        await startTrackerQueues(environment)
        expect(sent).toHaveLength(6)
    })

    it("keeps a growing pause when 429 comes with Retry-After 0, for the whole queue", async () => {
        const { sent } = serviceAnswering([{ status: 429, retryAfterSeconds: 0 }, { status: 429, retryAfterSeconds: 0 }, { status: 429, retryAfterSeconds: 0 }])
        await add("1:1")
        await add("1:2")
        await sendTrackerQueue("simkl", environment)
        expect(sent.map(one => one.item)).toEqual(["1:1", "1:1", "1:1", "1:1", "1:2"])
        expect(sent.slice(1, 4).map((one, index) => one.at - sent[index].at)).toEqual([5000, 10000, 20000])
    })

    it("sends with the new account when it changed while the queue was waiting", async () => {
        const { sent } = serviceAnswering([{ status: 500 }])
        await add("1:1")
        let changed = false
        await sendTrackerQueue("simkl", { ...environment, sleep: async (ms: number) => {
            clock += Math.max(0, ms)
            if (changed || sent.length === 0) return
            changed = true
            await disconnectTracker("simkl", environment)
            await saveAccount("simkl", "other", environment)
            await keepSession("simkl", { access: "other", refresh: "o1", expiresAt: null }, environment)
            await add("2:1")
        } } as CoreEnvironment)
        expect(sent.map(one => [one.item, one.access])).toEqual([["1:1", "old"], ["2:1", "other"]])
    })

    it("does not sign out or overwrite a new account when the old one is refused", async () => {
        const { sent } = serviceAnswering([])
        const first = { access: "old", refresh: "r1", expiresAt: null }
        const other = { access: "other", refresh: "o1", expiresAt: null }
        for (const renewed of [null, first]) {
            await keepSession("simkl", { access: "old", refresh: "r1", expiresAt: clock }, environment)
            const adapter = adapterOf("simkl")!
            registerTrackerAdapter({ ...adapter, refresh: async () => {
                await keepSession("simkl", other, environment)
                return renewed ? { ...renewed, access: "renewed" } : null
            } })
            expect((await liveSession("simkl", environment))?.access).toBe("other")
            expect(secrets.get(TRACKER_SECRETS.simkl)).toContain("other")
            registerTrackerAdapter(adapter)
        }
        expect(sent).toHaveLength(0)
    })

    it("renews the sign-in once after 401 and sends again with it", async () => {
        const { sent, refreshes } = serviceAnswering([{ status: 401 }])
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent.map(one => one.access)).toEqual(["old", "new"])
        expect(refreshes()).toBe(1)
        expect(JSON.parse(secrets.get(TRACKER_SECRETS.simkl) ?? "null")).toMatchObject({ access: "new" })
        expect((await trackerStatus("simkl", environment)).waiting).toBe(0)
    })

    it("signs out after 401 twice, keeping the account and the queue", async () => {
        const { sent, refreshes } = serviceAnswering([{ status: 401 }, { status: 401 }])
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent).toHaveLength(2)
        expect(refreshes()).toBe(1)
        expect(secrets.has(TRACKER_SECRETS.simkl)).toBe(false)
        expect(await trackerStatus("simkl", environment)).toMatchObject({ connected: false, signedOut: true, username: "tester", waiting: 1 })
    })

    it("keeps the sign-in and the entries when the renewal only fails to get through", async () => {
        const { sent } = serviceAnswering([{ status: 401 }], new Error("simkl refresh answered 503"))
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent).toHaveLength(1)
        expect(secrets.get(TRACKER_SECRETS.simkl)).toContain("old")
        const status = await trackerStatus("simkl", environment)
        expect(status.signedOut).toBe(false)
        expect(status.waiting).toBe(1)
        expect(status.gaveUp).toBe(0)
    })

    it("renews once when two ask for the sign-in at the same time", async () => {
        const { refreshes } = serviceAnswering([], { access: "new", refresh: "r2", expiresAt: clock + 24 * 60 * 60 * 1000 })
        await keepSession("simkl", { access: "old", refresh: "r1", expiresAt: clock }, environment)
        const both = await Promise.all([liveSession("simkl", environment), liveSession("simkl", environment)])
        expect(both.map(session => session?.access)).toEqual(["new", "new"])
        expect(refreshes()).toBe(1)
    })

    it("drops an entry the service refuses and goes on", async () => {
        const { sent } = serviceAnswering([{ status: 400 }])
        await add("1:1")
        await add("1:2")
        await sendTrackerQueue("simkl", environment)
        expect(sent.map(one => one.item)).toEqual(["1:1", "1:2"])
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 0 })
    })

    it.each([400, 404, 422])("drops only the refused entry of a batch (%i), the others arrive", async status => {
        const { sent } = serviceAnswering([])
        const arrived: string[] = []
        const sizes: number[] = []
        registerTrackerAdapter({
            ...adapterOf("simkl")!,
            batchSize: 50,
            send: async entries => {
                const items = entries.map(entry => entry.item)
                sizes.push(items.length)
                if (items.includes("1:3")) return { status }
                arrived.push(...items)
                return { status: 200 }
            },
        })
        for (const item of ["1:1", "1:2", "1:3", "1:4", "1:5"]) await add(item)
        await sendTrackerQueue("simkl", environment)
        expect(sent).toEqual([])
        expect(arrived).toEqual(["1:1", "1:2", "1:4", "1:5"])
        expect(sizes).toEqual([5, 1, 1, 1, 1, 1])
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 0 })
        // the next ones go out together again
        await add("1:6")
        await add("1:7")
        await sendTrackerQueue("simkl", environment)
        expect(sizes.at(-1)).toBe(2)
    })

    it.each([403, 408, 412, 420, 423, 425])("keeps the entries when the service answers %i, which says nothing about them", async status => {
        const { sent } = serviceAnswering([{ status }])
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent.map(one => one.item)).toEqual(["1:1", "1:1"])
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 0 })
    })

    it("keeps entries as given up when the account stays locked", async () => {
        const { sent } = serviceAnswering(Array.from({ length: 5 }, () => ({ status: 423 })))
        await add("1:1")
        await sendTrackerQueue("simkl", environment)
        expect(sent).toHaveLength(5)
        expect(await trackerStatus("simkl", environment)).toMatchObject({ waiting: 0, gaveUp: 1 })
    })

    it("queues the same episode once within 12 h", async () => {
        expect(await add("1:1")).toBe(true)
        expect(await add("1:1")).toBe(false)
        expect(await add("1:2")).toBe(true)
        clock += 12 * 60 * 60 * 1000 + 1
        expect(await add("1:1")).toBe(true)
    })

    it("queues an episode once when two report it at the same time", async () => {
        expect((await Promise.all([add("1:1"), add("1:1"), add("1:1")])).filter(Boolean)).toHaveLength(1)
        expect((await trackerStatus("simkl", environment)).waiting).toBe(1)
    })
})

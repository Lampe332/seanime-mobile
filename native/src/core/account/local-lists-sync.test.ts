// geschrieben nach: Anforderungen an den Abgleich der Listen ohne AniList (4.6.1: jeder Titel ein eigenes Teil) und dem Verhalten von account-server/src/routes.ts (syncMeta, putSnapshot mit If-Match/409); Werte erfunden

import { sql } from "drizzle-orm"
import { gunzipSync, gzipSync } from "fflate"
import { createRequire } from "node:module"
import { sqlDriverFor } from "@/api/client/core-database"
import { isSyncDeviceKey } from "@/lib/backup/app-backup-keys"
import { beforeAll, describe, expect, it } from "vitest"
import { openDatabaseSync } from "../../../test/expo-sqlite"
import { keepCollection, putEntry, removeEntry, storedCollection } from "../anilist/store"
import { makeBackup, restoreBackup } from "../backup/backup"
import { AccountApiError, ConflictError, type Snapshot, type SyncMeta } from "./client"
import { decryptPackage } from "./crypto"
import { readPackage, sealPackage, stampChanges } from "./package"
import { AccountSession } from "./session"
import type { Sodium } from "./sodium"
import { SYNC_INTERVAL_MS, type SyncApi, SyncEngine, coreLocalData } from "./sync"
import { bytes, device, memoryStore, ready } from "./__fixtures__/harness"

const sodiumLibrary = createRequire(import.meta.url)("libsodium-wrappers-sumo")
const gzip = { gzip: (data: Uint8Array) => gzipSync(data, { mtime: 0 }), gunzip: gunzipSync }
const driver = (name: string) => sqlDriverFor(openDatabaseSync(name) as never)

let sodium: Sodium
beforeAll(async () => {
    sodium = await ready(sodiumLibrary)
})

const USER = "6f1c2c1e-0d7b-4c3a-9a51-2f0e7d4b8a10"
const DEK_ID = "dek-1"
const DEK = bytes(32, 40)
const DAY = 86_400_000

/** Test double of the server's sync endpoints: one blob, a version, If-Match like routes.ts putSnapshot */
class FakeServer implements SyncApi {
    version = 0
    blob: Uint8Array | null = null
    uploads = 0
    /** The next upload arrives, but its answer gets lost on the way back */
    loseAnswer = false
    syncMeta = async (): Promise<SyncMeta> => ({ version: this.version, size: this.blob?.length ?? 0, dekId: this.blob ? DEK_ID : null, updatedAt: null, rotationRequired: false, rewrapNeeded: false, recoveryRenewalNeeded: false })
    deviceKey = async () => {
        throw new AccountApiError(404, "not_found", "no key")
    }
    snapshot = async (): Promise<Snapshot | null> => this.blob ? { bytes: this.blob, version: this.version, dekId: DEK_ID } : null
    logout = async () => undefined
    deleteSync = async () => undefined
    putSnapshot = async (data: Uint8Array, ifMatch: number) => {
        if (ifMatch !== this.version) throw new ConflictError("version_conflict", "changed", { version: this.version })
        this.version++
        this.blob = data
        this.uploads++
        if (this.loseAnswer) {
            this.loseAnswer = false
            throw new TypeError("Network request failed")
        }
        return { version: this.version, size: data.length, updatedAt: 0 }
    }
}

let clock = Date.parse("2026-12-20T10:00:00.000Z")

async function phone(server: FakeServer, options: { imported: boolean, clockOff?: number }) {
    const now = () => clock + (options.clockOff ?? 0)
    const one = device(driver, now)
    const session = new AccountSession(memoryStore(), sodium)
    await session.saveSession({ userId: USER, sessionToken: "t".repeat(43), kind: "email", email: "a@example.org", deviceId: "d" })
    await session.saveDek(DEK_ID, DEK)
    await session.updateSync({ imported: options.imported })
    let ledger: string | null = null
    const ledgerStore = { read: () => ledger, write: (text: string) => void (ledger = text) }
    const local = coreLocalData(one.environment, {
        appVersion: "4.6.1",
        preferences: () => Object.fromEntries(one.preferences),
        isDeviceKey: isSyncDeviceKey,
        writePreferences: preferences => {
            for (const [key, value] of Object.entries(preferences)) one.preferences.set(key, value)
        },
        ledger: ledgerStore,
        safetyBackup: async () => undefined,
    })
    return { ...one, now, ledgerStore, engine: new SyncEngine({ api: server, session, sodium, gzip, local, now }) }
}
type Phone = Awaited<ReturnType<typeof phone>>

type Entry = { progress: number, score?: number, status?: string, notes?: string }
const media = (id: number, more: object = {}) => ({ id, title: { userPreferred: `Title ${id}` }, episodes: 24, ...more })
const entry = (one: Phone, id: number, { status = "CURRENT", ...rest }: Entry) => ({ id, status, score: 0, notes: null, repeat: 0, ...rest, updatedAt: Math.floor(one.now() / 1000) })
/** The user changes or adds a title */
const put = async (one: Phone, id: number, change: Entry) => expect(await putEntry(await one.db(), "ANIME", id, entry(one, id, change), one.now(), media(id))).toBe(true)
const remove = async (one: Phone, id: number) => removeEntry(await one.db(), "ANIME", id)
/** What a device's list says: title id to its progress, or to all the user can set */
const titles = async (one: Phone) => (await storedCollection(await one.db(), "ANIME"))?.MediaListCollection.lists.flatMap(list => list.entries ?? []) ?? []
const progress = async (one: Phone) => Object.fromEntries((await titles(one)).map(title => [(title.media as { id: number }).id, title.progress]))

/** Two devices of one account that hold the same list */
async function pair(start: Record<number, number>, clockOff = 0) {
    const server = new FakeServer()
    const a = await phone(server, { imported: true })
    const lists = [{ name: "Watching", status: "CURRENT", isCustomList: false, entries: Object.entries(start).map(([id, seen]) => ({ ...entry(a, Number(id), { progress: seen }), media: media(Number(id)) })) }]
    await keepCollection(await a.db(), "ANIME", { MediaListCollection: { lists } }, a.now())
    await a.engine.sync("start")
    const b = await phone(server, { imported: false, clockOff })
    await b.engine.importFromAccount()
    clock += SYNC_INTERVAL_MS
    return { server, a, b }
}

/** Syncs both in turn until they had the chance to exchange everything, then nothing may move any more */
async function settle(server: FakeServer, ...phones: Phone[]) {
    for (let round = 0; round < 3; round++) for (const one of phones) {
        clock += SYNC_INTERVAL_MS
        await one.engine.sync("manual")
    }
    const { uploads } = server
    for (const one of [...phones, ...phones]) {
        clock += SYNC_INTERVAL_MS
        expect(await one.engine.sync("manual")).toMatchObject({ state: "up-to-date" })
    }
    expect(server.uploads).toBe(uploads)
}

const LIST_TITLE = "f/l/"
const isTitleKey = ([key]: [string, unknown]) => key.startsWith(LIST_TITLE)
const withoutTitles = <T>(times: Record<string, T>) => Object.fromEntries(Object.entries(times).filter(one => !isTitleKey(one)))

/** Puts the package on the server and the devices' ledgers into the form of 4.6.0: the whole list is one part, changed at one time (0: since the first sync never) */
function asBefore461(server: FakeServer, changedAt: number, ...phones: Phone[]) {
    const binding = { userId: USER, version: server.version, dekId: DEK_ID }
    const pkg = readPackage(new TextDecoder().decode(gunzipSync(decryptPackage(sodium, server.blob!, DEK, binding))))
    const { stamps } = pkg as unknown as { stamps: { changed: Record<string, number>, deleted: Record<string, number> } }
    expect(Object.entries(stamps.changed).some(isTitleKey)).toBe(true)
    stamps.changed = { ...withoutTitles(stamps.changed), "l/ANIME": changedAt }
    stamps.deleted = withoutTitles(stamps.deleted)
    server.blob = sealPackage(sodium, gzip, pkg, DEK, binding)
    const [hash] = stampChanges(null, new Map([["l/ANIME", pkg.localLists!.ANIME]]), clock).items["l/ANIME"]
    for (const one of phones) {
        const ledger = JSON.parse(one.ledgerStore.read()!) as { items: Record<string, unknown>, deleted: Record<string, unknown> }
        one.ledgerStore.write(JSON.stringify({ items: { ...withoutTitles(ledger.items), "l/ANIME": [hash, changedAt] }, deleted: withoutTitles(ledger.deleted) }))
    }
}

describe("lists of an account without AniList on two devices", () => {
    it.each([["the right clock", 0], ["a clock one day ahead", DAY], ["a clock one day behind", -DAY]])("titles changed on both between two syncs are all kept, the other device with %s", async (_, clockOff) => {
        const { server, a, b } = await pair({ 1: 1, 2: 1, 3: 1 }, clockOff)
        await put(a, 1, { progress: 5, score: 80, notes: "from a" })
        await put(a, 4, { progress: 2 })
        await put(b, 2, { progress: 7, status: "PAUSED" })
        await put(b, 5, { progress: 3 })
        await settle(server, a, b)
        for (const one of [a, b]) {
            expect(await progress(one)).toEqual({ 1: 5, 2: 7, 3: 1, 4: 2, 5: 3 })
            expect((await titles(one)).find(title => title.progress === 5)).toMatchObject({ score: 80, notes: "from a" })
            expect((await titles(one)).find(title => title.progress === 7)).toMatchObject({ status: "PAUSED" })
        }
    })

    it("of one title changed on both, the later change wins, whoever syncs first", async () => {
        const { server, a, b } = await pair({ 1: 1, 2: 1 })
        await put(a, 1, { progress: 9 })
        await put(b, 2, { progress: 9 })
        clock += SYNC_INTERVAL_MS
        await put(b, 1, { progress: 4 })
        await put(a, 2, { progress: 4 })
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 4, 2: 4 })
    })

    it("an upload whose answer got lost costs neither device its change", async () => {
        const { server, a, b } = await pair({ 1: 1, 2: 1 })
        await put(a, 1, { progress: 5 })
        server.loseAnswer = true
        await a.engine.sync("manual").catch(() => undefined)
        expect(server.loseAnswer).toBe(false)
        await put(b, 2, { progress: 6 })
        clock += SYNC_INTERVAL_MS
        await put(a, 1, { progress: 7 })
        await settle(server, b, a)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 7, 2: 6 })
    })

    it("a removed title is gone on both and stays gone, the last one too", async () => {
        const { server, a, b } = await pair({ 1: 1, 2: 1 })
        await remove(a, 1)
        await put(b, 2, { progress: 3 })
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 2: 3 })
        await remove(b, 2)
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({})
        await put(a, 3, { progress: 1 })
        await settle(server, b, a)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 3: 1 })
    })

    it("a title removed here and changed there afterwards stays, on both alike", async () => {
        const { server, a, b } = await pair({ 1: 1, 2: 1 })
        await remove(a, 1)
        await a.engine.sync("manual")
        clock += SYNC_INTERVAL_MS
        await put(b, 1, { progress: 6 })
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 6, 2: 1 })
    })

    it("fresh title data uploads once at most and does not beat progress made elsewhere", async () => {
        const { server, a, b } = await pair({ 1: 1, 2: 1 })
        await put(b, 1, { progress: 8 })
        clock += SYNC_INTERVAL_MS
        // like a refresh of the title's details: the entry keeps the time of the user's last change
        const stored = (await storedCollection(await a.db(), "ANIME"))!
        const lists = stored.MediaListCollection.lists.map(list => ({ ...list, entries: list.entries?.map(title => ({ ...title, media: { ...(title.media as object), episodes: 25 } })) }))
        await keepCollection(await a.db(), "ANIME", { MediaListCollection: { lists } }, a.now())
        const { uploads } = server
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 8, 2: 1 })
        expect(server.uploads - uploads).toBeLessThanOrEqual(2)
    })

    it("the first start after 4.6.0 loses nothing, removes nothing, and titles count one by one from then on", async () => {
        const { server, a, b } = await pair({ 1: 1, 2: 2, 3: 3 })
        asBefore461(server, 0, a, b)
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 1, 2: 2, 3: 3 })
        await put(a, 1, { progress: 9 })
        clock += SYNC_INTERVAL_MS
        await put(b, 2, { progress: 9 })
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 9, 2: 9, 3: 3 })
    })

    it("changes of both devices not yet synced at the first start after 4.6.0 are kept", async () => {
        const { server, a, b } = await pair({ 1: 1, 2: 2, 3: 3 })
        asBefore461(server, 0, a, b)
        await put(a, 1, { progress: 9 })
        clock += SYNC_INTERVAL_MS
        await put(b, 2, { progress: 9 })
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 9, 2: 9, 3: 3 })
    })

    it("the last title removed here does not take a title with it that was added there", async () => {
        const { server, a, b } = await pair({ 1: 1 })
        await put(b, 2, { progress: 7 })
        clock += SYNC_INTERVAL_MS
        await remove(a, 1)
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 2: 7 })
    })

    it("lists forgotten with a sign-in or a change of the list service empty no other device", async () => {
        const { server, a, b } = await pair({ 1: 4, 2: 5 })
        const database = await a.db()
        await database.run(sql`delete from anilist_list_entries`)
        await database.run(sql`delete from anilist_answers where question like 'collection/%'`)
        await settle(server, a, b)
        expect(await progress(b)).toEqual({ 1: 4, 2: 5 })
    })

    it("a backup restored after all titles were removed brings them back on both", async () => {
        const { server, a, b } = await pair({ 1: 4, 2: 5 })
        const file = await makeBackup(a.environment, { appVersion: "4.6.1", preferences: {} })
        await remove(a, 1)
        await remove(a, 2)
        await settle(server, a, b)
        await restoreBackup(a.environment, JSON.parse(JSON.stringify(file)) as typeof file, "replace")
        await settle(server, a, b)
        for (const one of [a, b]) expect(await progress(one)).toEqual({ 1: 4, 2: 5 })
    })
})

import { beforeEach, describe, expect, it } from "vitest"

import { sqlDriverFor } from "@/api/client/core-database"
import { type CoreDatabase, openCoreDatabase } from "@/core/database/database"
import { apkxSettings } from "@/core/database/schema"

import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HostClient } from "../client"
import type { HostResult } from "../types"
import { hostBridge } from "./bridge"
import { hostManga } from "./manga-provider"
import { listingOf } from "./provider"
import { CRASH_LIMIT, retryBroken, storedSources } from "./routes"
import { type StoredExtension, countCrash, saveExtension } from "./store"

/*
 * The provider lists from the store: the same entries the host's "sources" answer gave, without one host call.
 */

let database: CoreDatabase
let hostCalls: string[]

// every call of this host is counted; only "sources" answers (the old way of the lists)
function countingHost(sources: unknown[]): HostClient {
    const counted = (name: string) => async (..._args: unknown[]): Promise<never> => {
        hostCalls.push(name)
        throw new Error(`unexpected host call ${name}`)
    }
    return {
        load: counted("load"), cancel: counted("cancel"), unload: counted("unload"), removeCopy: counted("removeCopy"),
        inspect: counted("inspect"), install: counted("install"),
        async call(_id: string, _source: string, method: string): Promise<HostResult> {
            hostCalls.push(method)
            if (method !== "sources") throw new Error(`unexpected host call ${method}`)
            return { ok: true, json: JSON.stringify(sources), filePath: null }
        },
    } as unknown as HostClient
}

async function install(pkg: string, libVersion: string, sources: { id: string; name: string; lang: string }[], extra: Partial<StoredExtension> = {}) {
    await saveExtension(database, {
        pkg, repoId: "r1", name: pkg, lang: "en", versionCode: 1, versionName: `${libVersion}.1`, libVersion, fingerprint: "a".repeat(64),
        nsfw: false, sources, apkPath: `/ext/${pkg}-1.apk`, enabled: true, crashes: 0, installedAt: 1000, ...extra,
    })
}

async function turn(on: boolean) {
    const values = { enabled: on ? 1 : 0, changedAt: 1, acknowledgedAt: 1 }
    await database.insert(apkxSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: apkxSettings.id, set: values })
}

beforeEach(async () => {
    forgetDatabases()
    hostCalls = []
    database = await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)
    await turn(true)
    await install("ext.anime", "14", [{ id: "11", name: "Anime One", lang: "en" }, { id: "12", name: "Anime Zwei", lang: "de" }])
    await install("ext.manga", "1.4", [{ id: "21", name: "Manga One", lang: "en" }])
    await install("ext.off", "14", [{ id: "31", name: "Off", lang: "en" }], { enabled: false })
    await install("ext.broken", "16", [{ id: "41", name: "Broken", lang: "en" }], { crashes: CRASH_LIMIT })
    await install("ext.old", "13", [{ id: "51", name: "Old lib", lang: "en" }])
    await install("ext.noid", "1.5", [{ id: "", name: "No id", lang: "en" }])
})

// what the host's "sources" answer held for the visible extensions
const HOST_ANSWER = [
    { id: "11", name: "Anime One", lang: "en", pkg: "ext.anime", configurable: true, kind: "anime" },
    { id: "12", name: "Anime Zwei", lang: "de", pkg: "ext.anime", configurable: false, kind: "anime" },
    { id: "21", name: "Manga One", lang: "en", pkg: "ext.manga", configurable: false, kind: "manga" },
]

describe("provider lists from the store", () => {
    it("lists turned on, compatible, not broken sources with pkg and kind", async () => {
        expect(await storedSources(database)).toEqual([
            { id: "11", name: "Anime One", lang: "en", pkg: "ext.anime", kind: "anime" },
            { id: "12", name: "Anime Zwei", lang: "de", pkg: "ext.anime", kind: "anime" },
            { id: "21", name: "Manga One", lang: "en", pkg: "ext.manga", kind: "manga" },
        ])
    })

    it("builds both lists without one host call, with the entries the host's answer gave", async () => {
        const silent = countingHost([])
        const manga = hostManga(silent, count => new Uint8Array(count))
        const stored = await storedSources(database)
        const streams = stored.filter(source => source.kind !== "manga").map(listingOf)
        const mangas = manga.providers(stored)
        expect(hostCalls).toEqual([])

        const asked = await hostBridge(countingHost(HOST_ANSWER)).sources()
        expect(hostCalls).toEqual(["sources"])
        expect(streams).toEqual(asked.filter(source => source.kind !== "manga").map(listingOf))
        expect(mangas).toEqual(manga.providers(asked))
        expect(streams.map(listing => listing.id)).toHaveLength(2)
        expect(mangas.map(listing => listing.name)).toEqual(["Manga One"])
    })

    it("lists a broken extension once more per run of the app, until its next crash", async () => {
        const listed = async () => (await storedSources(database)).some(source => source.pkg === "ext.broken")
        const beforeList = retryBroken()
        expect(await listed()).toBe(false)
        await beforeList(database)
        expect(await listed()).toBe(true)
        await countCrash(database, "ext.broken")
        await beforeList(database)
        expect(await listed()).toBe(false)
        await retryBroken()(database)
        expect(await listed()).toBe(true)
    })

    it("lists nothing while the switch is off", async () => {
        await turn(false)
        expect(await storedSources(database)).toEqual([])
    })

    it("lists nothing without the switch's row", async () => {
        forgetDatabases()
        database = await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)
        await install("ext.anime", "14", [{ id: "11", name: "Anime One", lang: "en" }])
        expect(await storedSources(database)).toEqual([])
    })
})

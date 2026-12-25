// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/manifest.md) und dem Plan Seanime_Stremio_Streams_Plan.md §7; Geheimnisse wie account/__fixtures__/harness.ts; alle Werte erfunden, kein Netz

import { beforeEach, describe, expect, it } from "vitest"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HttpFetch } from "../anilist/client"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { CoreError } from "../errors"
import { type CoreEnvironment, matchCoreRoute } from "../registry"
import { ADDONS_MAX, STREMIO_ADDONS_SECRET, TOO_MANY_ADDONS, stremioProviders } from "./addons"
import { NO_STREAM_RESOURCE } from "./manifest"
import { providerForMedia } from "@/features/onlinestream/logic/onlinestream-provider-choice"

const KEY = "user-key-7f3a"

const STREAM_MANIFEST = { id: "test.addon", name: "Test addon", version: "1.2.0", resources: [{ name: "stream", types: ["series"], idPrefixes: ["anilist:"] }], types: ["series"] }
const CATALOG_MANIFEST = { id: "test.catalog", name: "Catalog only", version: "1.0.0", resources: ["catalog"], types: ["series"] }

let secrets: Map<string, string>
let database: Promise<CoreDatabase> | null
let environment: CoreEnvironment

const fetch: HttpFetch = async url => {
    const body = url.includes("/catalog/") ? CATALOG_MANIFEST : STREAM_MANIFEST
    return { status: 200, headers: { get: () => "application/json" }, text: async () => JSON.stringify(body) }
}

beforeEach(() => {
    forgetDatabases()
    secrets = new Map()
    database = null
    environment = {
        fetch,
        secret: async (name: string) => secrets.get(name) ?? null,
        keepSecret: async (name: string, value: string | null) => void (value === null ? secrets.delete(name) : secrets.set(name, value)),
        database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1),
        now: () => 1,
        pause: async () => undefined,
    }
})

async function ask(method: string, body?: unknown): Promise<unknown> {
    const match = matchCoreRoute(method, "/api/v1/stremio/addons")
    expect(match?.route.area).toBe("streams")
    return match!.route.answer({ path: match!.path, query: null, body: body ?? null }, environment)
}

async function failureOf(promise: Promise<unknown>): Promise<CoreError> {
    try {
        await promise
    }
    catch (error) {
        if (error instanceof CoreError) return error
        throw error
    }
    throw new Error("did not fail")
}

/** Every row of every table of core.db, as text */
async function databaseText(): Promise<string> {
    await environment.database()
    const raw = openDatabaseSync("core.db")
    const rowsOf = async (sql: string) => (await (await raw.prepareAsync(sql)).executeForRawResultAsync([])).getAllAsync()
    const tables = (await rowsOf("SELECT name FROM sqlite_master WHERE type = 'table'")).map(row => String(row[0]))
    expect(tables.length).toBeGreaterThan(0)
    const parts: unknown[] = []
    for (const table of tables) parts.push(await rowsOf(`SELECT * FROM "${table}"`))
    return JSON.stringify(parts)
}

describe("stream addons", () => {
    it.each(["{broken", "[]", "{}"])("an unreadable list (%s) is an error, stays as it is and does not take the other providers along", async kept => {
        secrets.set(STREMIO_ADDONS_SECRET, kept)
        expect((await failureOf(ask("GET"))).message).toBe("The addon list cannot be read")
        expect((await failureOf(ask("POST", { url: "https://addon.test/manifest.json" }))).message).toBe("The addon list cannot be read")
        expect(secrets.get(STREMIO_ADDONS_SECRET)).toBe(kept)
        expect(await stremioProviders(environment)).toEqual([])
    })

    it("keeps the list only in the secured storage, never in the database", async () => {
        await ask("POST", { url: `stremio://addon.test/${KEY}/manifest.json` })
        expect(secrets.get(STREMIO_ADDONS_SECRET)).toContain(KEY)
        expect(await databaseText()).not.toContain(KEY)
        expect(await databaseText()).not.toContain("addon.test")
    })

    it("answers without the address: only id, name and host", async () => {
        const added = await ask("POST", { url: `https://addon.test/${KEY}/manifest.json` })
        expect(added).toEqual([{ id: "stremio-addon:1", name: "Test addon", version: "1.2.0", host: "addon.test", enabled: true }])
        const text = JSON.stringify([added, await ask("GET"), await stremioProviders(environment)])
        expect(text).not.toContain(KEY)
        expect(text).not.toContain("url")
        expect(await stremioProviders(environment)).toEqual([{ id: "stremio-addon:1", name: "Test addon", lang: "multi", episodeServers: [], supportsDub: false }])
    })

    it("refuses the 11th addon", async () => {
        for (let index = 0; index < ADDONS_MAX; index++) await ask("POST", { url: `https://addon.test/${KEY}-${index}` })
        const failure = await failureOf(ask("POST", { url: `https://addon.test/${KEY}-extra` }))
        expect(failure.status).toBe(400)
        expect(failure.message).toBe(TOO_MANY_ADDONS)
        expect((await ask("GET") as unknown[]).length).toBe(ADDONS_MAX)
    })

    it("refuses an addon without streams, a second copy and a bad link, without the address in the text", async () => {
        const catalog = await failureOf(ask("POST", { url: `https://addon.test/catalog/${KEY}` }))
        expect([catalog.status, catalog.message]).toEqual([400, NO_STREAM_RESOURCE])
        await ask("POST", { url: `https://addon.test/${KEY}` })
        const again = await failureOf(ask("POST", { url: `https://addon.test/${KEY}/manifest.json` }))
        expect(again.status).toBe(400)
        const bad = await failureOf(ask("POST", { url: `ftp://addon.test/${KEY}` }))
        expect(bad.status).toBe(400)
        for (const failure of [catalog, again, bad]) expect(failure.message).not.toContain(KEY)
    })

    it("switches, moves and removes by id; the numbers are never given twice", async () => {
        await ask("POST", { url: "https://addon.test/one" })
        await ask("POST", { url: "https://addon.test/two" })
        const switched = await ask("PATCH", { id: "stremio-addon:1", enabled: false }) as { id: string, enabled: boolean }[]
        expect(switched.map(addon => [addon.id, addon.enabled])).toEqual([["stremio-addon:1", false], ["stremio-addon:2", true]])
        expect((await stremioProviders(environment)).map(provider => provider.id)).toEqual(["stremio-addon:2"])
        const moved = await ask("PATCH", { id: "stremio-addon:2", index: 0 }) as { id: string }[]
        expect(moved.map(addon => addon.id)).toEqual(["stremio-addon:2", "stremio-addon:1"])
        await ask("DELETE", { id: "stremio-addon:2" })
        const added = await ask("POST", { url: "https://addon.test/three" }) as { id: string }[]
        expect(added.map(addon => addon.id)).toEqual(["stremio-addon:1", "stremio-addon:3"])
        expect((await failureOf(ask("DELETE", { id: "stremio-addon:2" }))).status).toBe(404)
        await ask("DELETE", { id: "stremio-addon:1" })
        await ask("DELETE", { id: "stremio-addon:3" })
        expect(JSON.parse(secrets.get(STREMIO_ADDONS_SECRET)!)).toEqual({ next: 4, addons: [] })
        expect((await ask("POST", { url: "https://addon.test/four" }) as { id: string }[]).map(addon => addon.id)).toEqual(["stremio-addon:4"])
    })

    it("leaves the provider list when switched off, and an anime kept on it falls back to the global provider (plan §7 step 6)", async () => {
        await ask("POST", { url: "https://addon.test/one" })
        const kept = { "21": "stremio-addon:1" }
        const listed = async () => [{ id: "animepahe" }, ...await stremioProviders(environment)].map(provider => provider.id)
        expect(providerForMedia(kept, 21, "animepahe", await listed())).toBe("stremio-addon:1")
        await ask("PATCH", { id: "stremio-addon:1", enabled: false })
        expect(await listed()).toEqual(["animepahe"])
        expect(providerForMedia(kept, 21, "animepahe", await listed())).toBe("animepahe")
        await ask("PATCH", { id: "stremio-addon:1", enabled: true })
        expect(providerForMedia(kept, 21, "animepahe", await listed())).toBe("stremio-addon:1")
    })

    it("a switched-off addon that is the global provider gives way to the first listed provider", async () => {
        await ask("POST", { url: "https://addon.test/one" })
        const listed = async () => [{ id: "animepahe" }, ...await stremioProviders(environment)].map(provider => provider.id)
        await ask("PATCH", { id: "stremio-addon:1", enabled: false })
        expect(providerForMedia({}, 21, "stremio-addon:1", await listed())).toBe("animepahe")
    })
})

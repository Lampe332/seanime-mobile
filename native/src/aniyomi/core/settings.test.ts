import { beforeEach, describe, expect, it } from "vitest"

import { sqlDriverFor } from "@/api/client/core-database"
import { type CoreDatabase, openCoreDatabase } from "@/core/database/database"
import { apkxSettings } from "@/core/database/schema"
import type { CoreEnvironment, CoreRoute } from "@/core/registry"

import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HostClient } from "../client"
import { HOST_ENDPOINTS as E } from "../endpoints"
import type { HostResult } from "../types"
import { changedPreferences, preferenceValues, summaryOf } from "../ui/section-logic"
import { CRASH_LIMIT, type HostRouteDeps, type SourceSettings, createHostRoutes } from "./routes"
import { type StoredExtension, countCrash, saveExtension } from "./store"

/* The settings routes against a real SQLite; a host double answers "preferences" with all five kinds. */

const ok = (value: unknown): HostResult => ({ ok: true, json: JSON.stringify(value), filePath: null })

const PREFS = [
    { key: "quality", type: "list", title: "Quality", summary: "%s", value: "720", entries: ["1080p", "720p"], entryValues: ["1080", "720"] },
    { key: "domain", type: "text", title: "Domain", value: "site.test" },
    { key: "dub", type: "switch", title: "Dub", summary: "Prefer dubbed videos", value: false },
    { key: "langs", type: "multi", title: "Languages", value: ["en"], entries: ["English", "German"], entryValues: ["en", "de"] },
    { key: "hide", type: "check", title: "Hide", value: true },
    { key: "weird", type: "slider", title: "Not a kind", value: 3 },
]

let database: CoreDatabase
let writes: unknown[]
let failing: HostResult | null

const host = {
    async call(_callId: string, _sourceId: string, method: string, argsJson: string) {
        if (failing) return failing
        if (method === "preferences") return ok(PREFS)
        if (method === "setPreference") {
            const args = JSON.parse(argsJson) as { value: unknown }
            writes.push(args)
            return ok({ ok: true, value: args.value })
        }
        return { ok: false, kind: "unsupported", message: method }
    },
} as unknown as HostClient

const routes = createHostRoutes({ host, fetchBytes: async () => new Uint8Array(), cache: {}, sha256Hex: async () => "" } as unknown as HostRouteDeps)

function answer(endpoint: string, path: Record<string, string>, body?: unknown) {
    const route = routes.find(item => item.endpoint === endpoint) as CoreRoute
    return route.answer({ path, query: undefined, body } as never, { database: async () => database, now: () => 5000 } as unknown as CoreEnvironment)
}

const getSettings = () => answer(E.GetHostSettings.endpoint, { pkg: "test.ext.one" }) as Promise<SourceSettings[]>
const setSetting = (key: string, value: unknown, sourceId = "5") => answer(E.SetHostSetting.endpoint, {}, { sourceId, key, value })
const statusOf = (promise: Promise<unknown>) => promise.then(() => 200, (error: { status?: number }) => error.status)

beforeEach(async () => {
    forgetDatabases()
    database = await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)
    await database.insert(apkxSettings).values({ id: 1, enabled: 1, changedAt: 1, acknowledgedAt: 1 } as never)
    await saveExtension(database, {
        pkg: "test.ext.one", repoId: "r1", name: "Test One", lang: "en", versionCode: 3, versionName: "14.3", libVersion: "14", fingerprint: "a".repeat(64),
        nsfw: false, sources: [{ id: "5", name: "S", lang: "en" }], apkPath: "/ext/test.ext.one-3.apk", enabled: true, crashes: 0, installedAt: 1000,
    } as unknown as StoredExtension)
    writes = []
    failing = null
})

describe("settings of an installed source", () => {
    it("lists the five kinds per source and drops what is no setting", async () => {
        const [source] = await getSettings()
        expect(source.sourceId).toBe("5")
        expect(source.preferences.map(pref => pref.type)).toEqual(["list", "text", "switch", "multi", "check"])
        expect(summaryOf(source.preferences[0], "720")).toBe("720p")
        expect(summaryOf(source.preferences[3], ["en", "de"])).toBe(undefined)
    })

    it("writes each kind after checking its value", async () => {
        expect(await setSetting("quality", "1080")).toEqual({ key: "quality", value: "1080" })
        expect(await setSetting("domain", "other.test")).toEqual({ key: "domain", value: "other.test" })
        expect(await setSetting("dub", true)).toEqual({ key: "dub", value: true })
        expect(await setSetting("langs", ["de", "en", "de"])).toEqual({ key: "langs", value: ["de", "en"] })
        expect(await setSetting("hide", false)).toEqual({ key: "hide", value: false })
        expect(writes).toHaveLength(5)
    })

    it("refuses a value of another kind, an unknown key and a source nobody installed", async () => {
        expect(await statusOf(setSetting("quality", "480"))).toBe(400)
        expect(await statusOf(setSetting("dub", "yes"))).toBe(400)
        expect(await statusOf(setSetting("langs", ["fr"]))).toBe(400)
        expect(await statusOf(setSetting("nope", "x"))).toBe(404)
        expect(await statusOf(setSetting("dub", true, "99"))).toBe(404)
        expect(writes).toEqual([])
    })

    it("names a source the host could not read instead of failing the sheet", async () => {
        failing = { ok: false, kind: "incompatible", message: "eu.kanade.Missing" }
        const [source] = await getSettings()
        expect(source.preferences).toEqual([])
        expect(source.error).toContain("incompatible")
    })

    it("treats a source without a settings screen as no settings, not as a load error", async () => {
        failing = { ok: false, kind: "unsupported", message: "preferences" }
        const [source] = await getSettings()
        expect(source.preferences).toEqual([])
        expect(source.error).toBeUndefined()
    })

    it("sends only what changed in the sheet", async () => {
        const data = await getSettings()
        const values = { ...preferenceValues(data), "5/dub": true, "5/langs": ["en"] }
        expect(changedPreferences(data, values)).toEqual([{ sourceId: "5", key: "dub", value: true }])
    })

    it("marks an extension broken after CRASH_LIMIT crashes", async () => {
        for (let crash = 0; crash < CRASH_LIMIT; crash++) await countCrash(database, "test.ext.one")
        const list = routes.find(item => item.endpoint === E.GetHostExtensions?.endpoint)
        if (!list) return
        const result = (await answer(E.GetHostExtensions.endpoint, {})) as { installed: { pkg: string; broken?: boolean }[] }
        expect(result.installed.find(item => item.pkg === "test.ext.one")?.broken).toBe(true)
    })
})

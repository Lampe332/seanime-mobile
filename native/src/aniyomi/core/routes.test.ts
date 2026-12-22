import { createHash } from "node:crypto"
import { beforeEach, describe, expect, it } from "vitest"

import { sqlDriverFor } from "@/api/client/core-database"
import { type CoreDatabase, openCoreDatabase } from "@/core/database/database"
import { apkxRepos, settingsSections } from "@/core/database/schema"
import type { CoreEnvironment, CoreRoute } from "@/core/registry"

import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import type { HostClient } from "../client"
import type { HostResult } from "../types"
import { type HostRouteDeps, createHostRoutes, hostDecodeStore } from "./routes"
import { listExtensions, listRepos } from "./store"

/*
 * The routes against a real SQLite. A served map stands in for the network (a legacy repo: repo.json next to
 * index.min.json), the host double inspects and copies "APKs" that are JSON naming package, version and key.
 */

const KEY = "a".repeat(64)
const OTHER_KEY = "b".repeat(64)
const BASE = "https://repo.test/x"
const LIST = `${BASE}/index.min.json`

type Entry = { pkg: string; name: string; code: number; nsfw?: number; version?: string }

let database: CoreDatabase
let served: Map<string, string>
let hostCalls: string[]

const ok = (value: unknown): HostResult => ({ ok: true, json: JSON.stringify(value), filePath: null })
const sha = async (text: string) => createHash("sha256").update(text).digest("hex")

function publish(entries: Entry[], fingerprint = KEY) {
    served.set(`${BASE}/repo.json`, JSON.stringify({ meta: { name: "Test Repo", website: "https://repo.test", signingKeyFingerprint: fingerprint } }))
    served.set(
        LIST,
        JSON.stringify(entries.map(e => ({ name: e.name, pkg: e.pkg, apk: `${e.pkg}-${e.code}.apk`, lang: "en", code: e.code, version: e.version ?? `14.${e.code}`, nsfw: e.nsfw ?? 0, sources: [{ id: "1", lang: "en", name: e.name, baseUrl: "https://site.test" }] }))),
    )
}

const host: HostClient = {
    load: async () => ok({}),
    call: async () => ok({}),
    cancel: async () => {},
    async unload(pkg: string) {
        hostCalls.push(`unload ${pkg}`)
    },
    async removeCopy(pkg: string) {
        hostCalls.push(`removeCopy ${pkg}`)
        return 1
    },
    async inspect(file: string) {
        hostCalls.push("inspect")
        return ok(JSON.parse(file))
    },
    async install(file: string, pkg: string) {
        hostCalls.push("install")
        const apk = JSON.parse(file) as { versionCode: number }
        return ok({ path: `/ext/${pkg}-${apk.versionCode}.apk` })
    },
} as unknown as HostClient

function deps(withHost = true): HostRouteDeps {
    return {
        host: withHost ? host : null,
        async fetchBytes(url) {
            const body = served.get(url)
            if (body === undefined) throw new Error(`404 ${url}`)
            return new TextEncoder().encode(body)
        },
        // the "file" is the APK's content itself: package and version from its name, signed with the repo's key
        cache: {
            async download(url) {
                const [, pkg, code] = /\/([^/]+)-(\d+)\.apk$/.exec(url)!
                return JSON.stringify({ pkg, versionCode: Number(code), versionName: `14.${code}`, fingerprint: KEY })
            },
            keep: async file => file,
            remove: () => {},
        },
        sha256Hex: sha,
    }
}

function caller(withHost = true) {
    const routes = createHostRoutes(deps(withHost))
    const environment = { database: async () => database, now: () => 5000 } as unknown as CoreEnvironment
    return (method: CoreRoute["method"], endpoint: string, body: unknown = undefined, path: Record<string, string> = {}) => {
        const route = routes.find(r => r.method === method && r.endpoint === `/api/v1/aniyomi/${endpoint}`)
        if (!route) throw new Error(`no route ${method} ${endpoint}`)
        return route.answer({ path, query: undefined, body }, environment) as Promise<any>
    }
}

async function turnOn(call = caller()) {
    await call("POST", "state", { enabled: true, acknowledged: true })
}

async function addRepo(call = caller()) {
    const preview = await call("POST", "repos/preview", { url: LIST })
    return call("POST", "repos", { url: LIST, fingerprint: preview.fingerprint })
}

beforeEach(async () => {
    forgetDatabases()
    served = new Map()
    hostCalls = []
    database = await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)
    publish([{ pkg: "test.ext.one", name: "One", code: 3 }])
})

describe("the switch", () => {
    it("starts off and turns on only with the confirmation", async () => {
        const call = caller()
        expect(await call("GET", "state")).toEqual({ available: true, enabled: false, acknowledged: false })
        await expect(call("POST", "state", { enabled: true })).rejects.toMatchObject({ status: 400 })
        expect(await call("GET", "state")).toEqual({ available: true, enabled: false, acknowledged: false })
        expect(await call("POST", "state", { enabled: true, acknowledged: true })).toEqual({ available: true, enabled: true, acknowledged: true })
        expect(await call("POST", "state", { enabled: false })).toEqual({ available: true, enabled: false, acknowledged: true })
        expect(await call("GET", "state")).toEqual({ available: true, enabled: false, acknowledged: true })
    })

    it("refuses repo changes while it is off", async () => {
        await expect(caller()("POST", "repos/preview", { url: LIST })).rejects.toMatchObject({ status: 403 })
    })
})

describe("repos", () => {
    it("previews without saving, with name, website, fingerprint and count", async () => {
        const call = caller()
        await turnOn(call)
        const preview = await call("POST", "repos/preview", { url: LIST })
        expect(preview).toMatchObject({ id: await sha(BASE), name: "Test Repo", website: "https://repo.test", fingerprint: KEY, count: 1 })
        expect(await listRepos(database)).toEqual([])
    })

    it("previews a bare directory address as the legacy repo in it", async () => {
        const call = caller()
        await turnOn(call)
        for (const url of [BASE, `${BASE}/`]) {
            expect(await call("POST", "repos/preview", { url })).toMatchObject({ id: await sha(BASE), name: "Test Repo", fingerprint: KEY, count: 1 })
        }
        await expect(call("POST", "repos/preview", { url: "https://repo.test/missing" })).rejects.toMatchObject({ status: 502 })
    })

    it("saves only with the previewed fingerprint", async () => {
        const call = caller()
        await turnOn(call)
        await expect(call("POST", "repos", { url: LIST, fingerprint: OTHER_KEY })).rejects.toMatchObject({ status: 409 })
        await expect(call("POST", "repos", { url: LIST })).rejects.toMatchObject({ status: 400 })
        expect(await listRepos(database)).toEqual([])
        const saved = await call("POST", "repos", { url: LIST, fingerprint: KEY })
        expect(saved).toMatchObject({ id: await sha(BASE), baseUrl: BASE, fingerprint: KEY, blocked: false })
        expect(await call("GET", "repos")).toHaveLength(1)
    })

    it("removes a repo, keeps its extensions and names them", async () => {
        const call = caller()
        await turnOn(call)
        const repo = await addRepo(call)
        await call("POST", "extensions/install", { repoId: repo.id, pkg: "test.ext.one" })
        expect(await call("DELETE", "repos/{id}", undefined, { id: repo.id })).toEqual({ id: repo.id, extensions: ["test.ext.one"] })
        expect(await listRepos(database)).toEqual([])
        expect((await listExtensions(database)).map(e => e.pkg)).toEqual(["test.ext.one"])
        await expect(call("DELETE", "repos/{id}", undefined, { id: repo.id })).rejects.toMatchObject({ status: 404 })
    })
})

describe("extensions", () => {
    it("lists available entries with compatible and hasUpdate, and the installed ones", async () => {
        const call = caller()
        await turnOn(call)
        const repo = await addRepo(call)
        await call("POST", "extensions/install", { repoId: repo.id, pkg: "test.ext.one" })
        publish([
            { pkg: "test.ext.one", name: "One", code: 4 },
            { pkg: "test.ext.old", name: "Old", code: 1, version: "15.1" },
        ])
        const list = await call("GET", "extensions")
        expect(list.failures).toEqual([])
        expect(list.available).toEqual([
            expect.objectContaining({ pkg: "test.ext.one", repoId: repo.id, compatible: true, installed: true, hasUpdate: true }),
            expect.objectContaining({ pkg: "test.ext.old", compatible: false, installed: false, hasUpdate: false }),
        ])
        expect(list.installed).toEqual([expect.objectContaining({ pkg: "test.ext.one", versionCode: 3, hasUpdate: true })])
        expect(list.installed[0]).not.toHaveProperty("apkPath")
    })

    it("hides adult entries unless the app shows adult content, and refuses to install them", async () => {
        const call = caller()
        await turnOn(call)
        publish([{ pkg: "test.ext.one", name: "One", code: 3 }, { pkg: "test.ext.adult", name: "Adult", code: 1, nsfw: 1 }])
        const repo = await addRepo(call)
        expect((await call("GET", "extensions")).available.map((l: { pkg: string }) => l.pkg)).toEqual(["test.ext.one"])
        await expect(call("POST", "extensions/install", { repoId: repo.id, pkg: "test.ext.adult" })).rejects.toMatchObject({ status: 403 })
        await database.insert(settingsSections).values({ section: "anilist", content: { enableAdultContent: true }, changedAt: 1 })
        expect((await call("GET", "extensions")).available.map((l: { pkg: string }) => l.pkg)).toEqual(["test.ext.one", "test.ext.adult"])
    })

    it("blocks a repo whose fingerprint changed and installs nothing from it", async () => {
        const call = caller()
        await turnOn(call)
        const repo = await addRepo(call)
        publish([{ pkg: "test.ext.one", name: "One", code: 3 }], OTHER_KEY)
        const list = await call("GET", "extensions")
        expect(list.available).toEqual([])
        expect(list.failures).toEqual([{ repoId: repo.id, message: expect.stringMatching(/blocked/) }])
        expect((await listRepos(database))[0]).toMatchObject({ blocked: true })
        publish([{ pkg: "test.ext.one", name: "One", code: 3 }])
        await expect(call("POST", "extensions/install", { repoId: repo.id, pkg: "test.ext.one" })).rejects.toMatchObject({ status: 409 })
        expect(await listExtensions(database)).toEqual([])
        expect(hostCalls).toEqual([])
    })

    it("follows index_v2 of a legacy repo.json to the store index, as Mihon does", async () => {
        const V2 = "https://repo.test/v2/index.json"
        const urls: string[] = []
        const routes = createHostRoutes({ ...deps(), fetchBytes: url => (urls.push(url), deps().fetchBytes(url)) })
        const environment = { database: async () => database, now: () => 5000 } as unknown as CoreEnvironment
        const call = (method: CoreRoute["method"], endpoint: string, body: unknown = undefined) =>
            routes.find(r => r.method === method && r.endpoint === `/api/v1/aniyomi/${endpoint}`)!.answer({ path: {}, query: undefined, body }, environment) as Promise<any>
        await turnOn(call)
        publish([{ pkg: "test.ext.one", name: "One", code: 3 }])
        served.set(`${BASE}/repo.json`, JSON.stringify({ meta: { name: "Test Repo", website: "https://repo.test", signingKeyFingerprint: OTHER_KEY }, index_v2: V2 }))
        const two = { name: "Two", packageName: "test.ext.two", resources: { apkUrl: "https://repo.test/v2/two.apk", iconUrl: "" }, extensionLib: "1.6", versionCode: 5, versionName: "1.6.5", contentWarning: 1, sources: [{ id: 7, name: "Two", language: "en" }] }
        served.set(V2, JSON.stringify({ name: "Store Repo", badgeLabel: "SR", signingKey: KEY, contact: { website: "https://repo.test" }, extensionList: { extensions: [two] } }))
        const preview = await call("POST", "repos/preview", { url: LIST })
        // the store's key counts, not the one in repo.json
        expect(preview.fingerprint).toBe(KEY)
        expect(urls[0]).toBe(`${BASE}/repo.json`)
        expect(urls.length).toBeGreaterThan(1)
        expect(urls.slice(1).every(u => u === V2)).toBe(true)
        await call("POST", "repos", { url: LIST, fingerprint: preview.fingerprint })
        const got = await call("GET", "extensions")
        expect(got.available.map((l: { pkg: string }) => l.pkg)).toEqual(["test.ext.two"])
    })

    it("reads meta and list again on every check, so a key that changes between two checks blocks the repo", async () => {
        const urls: string[] = []
        const routes = createHostRoutes({ ...deps(), fetchBytes: url => (urls.push(url), deps().fetchBytes(url)) })
        const environment = { database: async () => database, now: () => 5000 } as unknown as CoreEnvironment
        const get = () => routes.find(r => r.method === "GET" && r.endpoint === "/api/v1/aniyomi/extensions")!.answer({ path: {}, query: undefined, body: undefined }, environment) as Promise<any>
        const call = caller()
        await turnOn(call)
        const repo = await addRepo(call)
        expect((await get()).available.map((l: { pkg: string }) => l.pkg)).toEqual(["test.ext.one"])
        expect(urls).toEqual([`${BASE}/repo.json`, LIST])
        urls.length = 0
        publish([{ pkg: "test.ext.one", name: "One", code: 4 }], OTHER_KEY)
        const second = await get()
        expect(urls).toEqual([`${BASE}/repo.json`, LIST])
        expect(second.available).toEqual([])
        expect(second.failures).toEqual([{ repoId: repo.id, message: expect.stringMatching(/blocked/) }])
        expect(await call("GET", "repos")).toEqual([expect.objectContaining({ id: repo.id, blocked: true, checkedAt: 5000 })])
        await expect(call("POST", "extensions/install", { repoId: repo.id, pkg: "test.ext.one" })).rejects.toMatchObject({ status: 409 })
        expect(await listExtensions(database)).toEqual([])
        expect(hostCalls).toEqual([])
    })

    it("trusts a blocked repo again by overwriting it, and keeps it when that is refused", async () => {
        const call = caller()
        await turnOn(call)
        const repo = await addRepo(call)
        publish([{ pkg: "test.ext.one", name: "One", code: 3 }], OTHER_KEY)
        await call("GET", "extensions")
        const preview = await call("POST", "repos/preview", { url: LIST })
        await expect(call("POST", "repos", { url: LIST, fingerprint: preview.fingerprint })).rejects.toMatchObject({ status: 409 })
        expect(await listRepos(database)).toEqual([expect.objectContaining({ id: repo.id, fingerprint: KEY, blocked: true })])
        await call("POST", "repos", { url: LIST, fingerprint: preview.fingerprint, replace: true })
        expect(await listRepos(database)).toEqual([expect.objectContaining({ id: repo.id, fingerprint: OTHER_KEY, blocked: false })])
        expect((await call("GET", "extensions")).failures).toEqual([])
    })

    it("installs and removes", async () => {
        const call = caller()
        await turnOn(call)
        const repo = await addRepo(call)
        const row = await call("POST", "extensions/install", { repoId: repo.id, pkg: "test.ext.one" })
        expect(row).toMatchObject({ pkg: "test.ext.one", repoId: repo.id, versionCode: 3, fingerprint: KEY, hasUpdate: false })
        expect(hostCalls).toEqual(["inspect", "install"])
        await expect(call("POST", "extensions/install", { repoId: repo.id, pkg: "test.ext.none" })).rejects.toMatchObject({ status: 404 })
        expect(await call("POST", "extensions/remove", { pkg: "test.ext.one" })).toEqual({ pkg: "test.ext.one" })
        expect(hostCalls).toContain("removeCopy test.ext.one")
        expect(await listExtensions(database)).toEqual([])
        await expect(call("POST", "extensions/remove", { pkg: "test.ext.one" })).rejects.toMatchObject({ status: 404 })
    })
})

describe("without the host", () => {
    it("is not available, cannot be turned on, and answers cleanly", async () => {
        const call = caller(false)
        expect(await call("GET", "state")).toEqual({ available: false, enabled: false, acknowledged: false })
        await expect(call("POST", "state", { enabled: true, acknowledged: true })).rejects.toMatchObject({ status: 503 })
        expect(await call("POST", "state", { enabled: false })).toEqual({ available: false, enabled: false, acknowledged: false })
        expect(await call("GET", "repos")).toEqual([])
        expect(await call("GET", "extensions")).toEqual({ available: [], installed: [], failures: [] })
        await expect(call("POST", "extensions/install", { repoId: "r", pkg: "p" })).rejects.toMatchObject({ status: 503 })
        await expect(call("POST", "extensions/remove", { pkg: "p" })).rejects.toMatchObject({ status: 503 })
    })

    it("keeps a switch turned on earlier from reaching the network", async () => {
        await turnOn()
        await database.insert(apkxRepos).values({ id: "r1", baseUrl: BASE, format: "legacy", name: "Repo", fingerprint: KEY, addedAt: 1, checkedAt: 1, blocked: 0 })
        served.clear()
        expect(await caller(false)("GET", "extensions")).toEqual({ available: [], installed: [], failures: [] })
    })
})

describe("hostDecodeStore", () => {
    it("hands the bytes to the host as { data } and answers its JSON text", async () => {
        const seen: { method: string; args: string }[] = []
        const decode = hostDecodeStore({
            call: async (_id, _source, method, args) => {
                seen.push({ method, args })
                return ok({ name: "Store" })
            },
        })
        expect(await decode("AAEC")).toBe(JSON.stringify({ name: "Store" }))
        expect(seen).toEqual([{ method: "decodeStore", args: JSON.stringify({ data: "AAEC" }) }])
    })

    it("turns a failure into an error, incompatible as 422", async () => {
        const decode = hostDecodeStore({ call: async () => ({ ok: false, kind: "incompatible", message: "not a store" }) })
        await expect(decode("AAEC")).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/incompatible/) })
        await expect(hostDecodeStore(null)("AAEC")).rejects.toMatchObject({ status: 503 })
    })
})

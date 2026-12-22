import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { sqlDriverFor } from "@/api/client/core-database"
import { type CoreDatabase, openCoreDatabase } from "@/core/database/database"

import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type HostResult, UPDATE_KEPT_PREFIX } from "../types"
import { type InstallDeps, installExtension, limitedDownload, removeExtension, updateExtension, updatesFor } from "./install"
import type { AniyomiListing } from "./repos"
import { type StoredRepo, getExtension, listExtensions, saveRepo, setExtensionEnabled } from "./store"

/*
 * The install rules against a real SQLite and real cache files. The host stands in for ExtensionFiles.kt: the "APK"
 * is a JSON file naming package, version and signing key, and `install` applies the same pin check before its copy.
 */

const KEY = "a".repeat(64)
const OTHER_KEY = "b".repeat(64)

type FakeApk = { pkg: string; versionCode: number; versionName: string; fingerprint: string }

let dir: string
let served: Map<string, FakeApk>
let calls: string[]
/** The host's read-only copies by path */
let copies: Map<string, FakeApk>
let database: CoreDatabase
let repo: StoredRepo

const ok = (value: unknown): HostResult => ({ ok: true, json: JSON.stringify(value), filePath: null })

function dropCopies(pkg: string) {
    for (const [file, apk] of copies) if (apk.pkg === pkg) copies.delete(file)
}

function deps(): InstallDeps {
    return {
        database,
        now: () => 5000,
        cache: {
            async download(url, name) {
                const apk = served.get(url)
                if (!apk) throw new Error(`404 ${url}`)
                const file = path.join(dir, name)
                fs.writeFileSync(file, JSON.stringify(apk))
                return file
            },
            async keep(file, name) {
                const apk = copies.get(file)
                if (!apk) throw new Error(`no copy ${file}`)
                const kept = path.join(dir, name)
                fs.writeFileSync(kept, JSON.stringify(apk))
                return kept
            },
            remove: file => fs.rmSync(file, { force: true }),
        },
        host: {
            async load() {
                return ok({})
            },
            async inspect(file) {
                calls.push("inspect")
                return ok(JSON.parse(fs.readFileSync(file, "utf8")))
            },
            async install(file, expectedPkg, pinned) {
                calls.push("install")
                const apk = JSON.parse(fs.readFileSync(file, "utf8")) as FakeApk
                if (apk.pkg !== expectedPkg || apk.fingerprint !== pinned) return { ok: false, kind: "untrusted", message: "pin" }
                const copy = `/no_backup/ext/${apk.pkg}-${apk.versionCode}.apk`
                dropCopies(apk.pkg)
                copies.set(copy, apk)
                return ok({ ...apk, path: copy })
            },
            async unload(pkg) {
                calls.push(`unload ${pkg}`)
            },
            async removeCopy(pkg) {
                calls.push(`removeCopy ${pkg}`)
                dropCopies(pkg)
                return 1
            },
        },
    }
}

function listing(over: Partial<AniyomiListing> = {}): AniyomiListing {
    const versionCode = over.versionCode ?? 3
    return {
        pkg: "test.ext.one",
        name: "One",
        lang: "en",
        kind: "anime",
        versionCode,
        versionName: `14.${versionCode}`,
        libVersion: 14,
        nsfw: false,
        torrent: false,
        apkUrl: `https://repo.test/apk/one-${versionCode}.apk`,
        iconUrl: "",
        sources: [{ id: "1", name: "One", lang: "en" }],
        compatible: true,
        ...over,
    }
}

function serve(entry: AniyomiListing, apk: Partial<FakeApk> = {}) {
    served.set(entry.apkUrl, { pkg: entry.pkg, versionCode: entry.versionCode, versionName: entry.versionName, fingerprint: KEY, ...apk })
}

const cacheFiles = () => fs.readdirSync(dir)

beforeEach(async () => {
    forgetDatabases()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "apkx-"))
    served = new Map()
    calls = []
    copies = new Map()
    database = await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)
    repo = await saveRepo(database, { id: "r1", baseUrl: "https://repo.test/x", format: "legacy", name: "Repo", fingerprint: KEY }, 1000)
})

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("installExtension", () => {
    it("installs a matching APK, writes the row and removes the cache file", async () => {
        const entry = listing()
        serve(entry)
        const row = await installExtension(deps(), repo, entry)
        expect(row).toMatchObject({ pkg: "test.ext.one", repoId: "r1", versionCode: 3, libVersion: "14", fingerprint: KEY, apkPath: "/no_backup/ext/test.ext.one-3.apk", enabled: true, crashes: 0, installedAt: 5000 })
        expect(await getExtension(database, "test.ext.one")).toEqual(row)
        expect(calls).toEqual(["inspect", "install"])
        expect(cacheFiles()).toEqual([])
    })

    it("refuses an APK whose package differs from the list entry, and removes the cache file", async () => {
        const entry = listing()
        serve(entry, { pkg: "test.ext.other" })
        await expect(installExtension(deps(), repo, entry)).rejects.toThrow(/the APK is test.ext.other/)
        expect(calls).toEqual(["inspect"])
        expect(await listExtensions(database)).toEqual([])
        expect(cacheFiles()).toEqual([])
    })

    it("refuses an APK signed with another key, and removes the cache file", async () => {
        const entry = listing()
        serve(entry, { fingerprint: OTHER_KEY })
        await expect(installExtension(deps(), repo, entry)).rejects.toThrow(/not signed with the repo's key/)
        expect(calls).toEqual(["inspect"])
        expect(cacheFiles()).toEqual([])
    })

    it("refuses an APK whose version differs from the list entry", async () => {
        const entry = listing()
        serve(entry, { versionCode: 9 })
        await expect(installExtension(deps(), repo, entry)).rejects.toThrow(/version 9, the list entry 3/)
        expect(cacheFiles()).toEqual([])
    })

    it("refuses a downgrade before fetching anything", async () => {
        const newer = listing({ versionCode: 5 })
        serve(newer)
        await installExtension(deps(), repo, newer)
        calls = []
        const older = listing({ versionCode: 4 })
        serve(older)
        await expect(installExtension(deps(), repo, older)).rejects.toThrow(/older than the installed 5/)
        expect(calls).toEqual([])
        expect((await getExtension(database, "test.ext.one"))?.versionCode).toBe(5)
    })

    it("refuses an unsupported lib version", async () => {
        const entry = listing({ libVersion: 15, compatible: false })
        serve(entry)
        await expect(installExtension(deps(), repo, entry)).rejects.toThrow(/lib version 15 is not supported/)
        expect(calls).toEqual([])
    })

    it("refuses a torrent extension", async () => {
        const entry = listing({ torrent: true, compatible: false })
        serve(entry)
        await expect(installExtension(deps(), repo, entry)).rejects.toThrow(/torrent/)
        expect(calls).toEqual([])
    })

    it("refuses a blocked repo, an entry without a checked address and a package of another repo", async () => {
        await expect(installExtension(deps(), { ...repo, blocked: true }, listing())).rejects.toThrow(/blocked/)
        await expect(installExtension(deps(), repo, listing({ apkUrl: "http://example.invalid/one.apk" }))).rejects.toThrow(/checked APK address/)
        const entry = listing()
        serve(entry)
        await installExtension(deps(), repo, entry)
        const other = await saveRepo(database, { id: "r2", baseUrl: "https://example.invalid/y", format: "store", name: "Other", fingerprint: KEY }, 1000)
        await expect(installExtension(deps(), other, listing({ versionCode: 4 }))).rejects.toThrow(/another repo/)
    })

    it("removes the cache file when the host refuses the copy", async () => {
        const entry = listing()
        serve(entry)
        const failing = deps()
        failing.host.install = async () => ({ ok: false, kind: "untrusted", message: "pin" })
        await expect(installExtension(failing, repo, entry)).rejects.toThrow(/install: untrusted/)
        expect(await listExtensions(database)).toEqual([])
        expect(cacheFiles()).toEqual([])
    })
})

describe("updates and removal", () => {
    it("updates to a newer version, unloading the old one and keeping the switch", async () => {
        const first = listing()
        serve(first)
        await installExtension(deps(), repo, first)
        await setExtensionEnabled(database, "test.ext.one", false)
        const next = listing({ versionCode: 4 })
        serve(next)
        expect(updatesFor(await listExtensions(database), repo, [first, next, listing({ pkg: "test.ext.two" })])).toEqual([next])
        calls = []
        const row = await updateExtension(deps(), repo, next)
        expect(row).toMatchObject({ versionCode: 4, enabled: false })
        expect(calls).toEqual(["inspect", "unload test.ext.one", "install"])
        await expect(updateExtension(deps(), repo, next)).rejects.toThrow(/no newer version/)
        expect(cacheFiles()).toEqual([])
    })

    it.each([
        ["does not load in time", async (): Promise<HostResult> => ({ ok: false, kind: "timeout", message: "late" })],
        ["is not compatible", async (): Promise<HostResult> => ({ ok: false, kind: "incompatible", message: "a.b.C" })],
        ["makes the host stop", async (): Promise<HostResult> => { throw new Error("host gone") }],
    ])("keeps the old version when the new one %s, and says so", async (_, load) => {
        const first = listing()
        serve(first)
        const before = await installExtension(deps(), repo, first)
        const next = listing({ versionCode: 4 })
        serve(next)
        const failing = deps()
        failing.host.load = load
        await expect(updateExtension(failing, repo, next)).rejects.toThrow(UPDATE_KEPT_PREFIX)
        expect(await getExtension(database, "test.ext.one")).toEqual(before)
        expect([...copies.keys()]).toEqual([before.apkPath])
        expect(cacheFiles()).toEqual([])
    })

    it("cleans up as for a new install when the old version cannot come back", async () => {
        const first = listing()
        serve(first)
        await installExtension(deps(), repo, first)
        copies.clear()
        const next = listing({ versionCode: 4 })
        serve(next)
        const failing = deps()
        failing.host.load = async () => ({ ok: false, kind: "timeout", message: "late" })
        await expect(updateExtension(failing, repo, next)).rejects.toThrow(/^load: timeout/)
        expect(await listExtensions(database)).toEqual([])
        expect(copies.size).toBe(0)
        expect(cacheFiles()).toEqual([])
    })

    it("removes a new install that does not load", async () => {
        const entry = listing()
        serve(entry)
        const failing = deps()
        failing.host.load = async () => ({ ok: false, kind: "timeout", message: "late" })
        await expect(installExtension(failing, repo, entry)).rejects.toThrow(/^load: timeout/)
        expect(await listExtensions(database)).toEqual([])
        expect(copies.size).toBe(0)
        expect(cacheFiles()).toEqual([])
    })

    it("removes an installed extension: the host lets go and deletes the copy, the row goes", async () => {
        const entry = listing()
        serve(entry)
        await installExtension(deps(), repo, entry)
        calls = []
        await removeExtension(deps(), "test.ext.one")
        expect(calls).toEqual(["removeCopy test.ext.one"])
        expect(await listExtensions(database)).toEqual([])
        await expect(removeExtension(deps(), "test.ext.one")).rejects.toThrow(/not installed/)
    })
})

describe("limitedDownload", () => {
    // writes a first part, then waits until it is aborted (never answers by itself)
    const hanging = (file: string) => (signal: AbortSignal) => new Promise<string>((_resolve, reject) => {
        fs.writeFileSync(file, "part")
        signal.addEventListener("abort", () => reject(new Error("aborted")))
    })

    it("ends a hanging download at the limit and removes its part", async () => {
        const file = path.join(dir, "hanging.apk")
        await expect(limitedDownload(hanging(file), () => fs.rmSync(file), 20)).rejects.toMatchObject({ status: 504, message: expect.stringMatching(/took too long/) })
        expect(fs.existsSync(file)).toBe(false)
    })

    it("removes the part of a failed download and keeps its reason; a finished one stays", async () => {
        const file = path.join(dir, "one.apk")
        const failing = async () => {
            fs.writeFileSync(file, "part")
            throw new Error("HTTP 404")
        }
        await expect(limitedDownload(failing, () => fs.rmSync(file))).rejects.toThrow("HTTP 404")
        expect(fs.existsSync(file)).toBe(false)
        const whole = async () => {
            fs.writeFileSync(file, "whole")
            return file
        }
        expect(await limitedDownload(whole, () => fs.rmSync(file))).toBe(file)
        expect(fs.readFileSync(file, "utf8")).toBe("whole")
    })
})

describe("two calls for one package at the same time", () => {
    /** the cache of a phone: a new download removes the file of the same name first, then writes it over a while */
    function slowDeps(): InstallDeps {
        const own = deps()
        return {
            ...own,
            cache: {
                ...own.cache,
                async download(url, name) {
                    fs.rmSync(path.join(dir, name), { force: true })
                    await new Promise(resolve => setTimeout(resolve, 20))
                    return own.cache.download(url, name)
                },
            },
            host: {
                ...own.host,
                async inspect(file) {
                    await new Promise(resolve => setTimeout(resolve, 60))
                    return own.host.inspect(file)
                },
            },
        }
    }

    it("both installs succeed, one after the other", async () => {
        const entry = listing()
        serve(entry)
        const first = installExtension(slowDeps(), repo, entry)
        const second = new Promise(resolve => setTimeout(resolve, 60)).then(() => installExtension(slowDeps(), repo, entry))
        const both = await Promise.allSettled([first, second])
        expect(both.map(one => (one.status === "rejected" ? String(one.reason) : "ok"))).toEqual(["ok", "ok"])
        expect((await getExtension(database, entry.pkg))?.apkPath).toBe([...copies.keys()][0])
    })

    it("removing during an update leaves neither a row nor a copy", async () => {
        const old = listing()
        serve(old)
        await installExtension(deps(), repo, old)
        const newer = listing({ versionCode: 4 })
        serve(newer)
        await Promise.allSettled([installExtension(slowDeps(), repo, newer), removeExtension(deps(), old.pkg)])
        expect(await getExtension(database, old.pkg)).toBeNull()
        expect(copies.size).toBe(0)
    })
})

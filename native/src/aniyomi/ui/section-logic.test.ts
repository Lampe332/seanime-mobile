import { describe, expect, it } from "vitest"

import { HostExtensionsSection } from "../absent"
import type { AvailableExtension, HostExtensions, InstalledExtension } from "../core/routes"
import {
    alreadyAdded, installProblemOf,
    confirmBody, extensionRows, formatFingerprint, hostLanguageChips, hostOf, incompatibleReason, pickerSources, previewProblem, replacedAfterSave, repoActions, startLanguage,
    listView, repoAddress, rowActions, rowsFor, saveBody, sectionShown, switchStep,
} from "./section-logic"

const t = (en: string) => en

describe("the switch", () => {
    it("warns on the first turn-on only", () => {
        expect(switchStep(true, false)).toEqual({ kind: "warn" })
        expect(confirmBody()).toEqual({ enabled: true, acknowledged: true })
        expect(switchStep(true, true)).toEqual({ kind: "set", body: { enabled: true, acknowledged: true } })
    })

    it("turns off without a warning", () => {
        expect(switchStep(false, false)).toEqual({ kind: "set", body: { enabled: false } })
        expect(switchStep(false, true)).toEqual({ kind: "set", body: { enabled: false } })
    })
})

describe("adding a repo", () => {
    it("saves with the fingerprint the preview showed", () => {
        const preview = { id: "r1", url: "https://repo.test/index.min.json", format: "legacy" as const, name: "Repo", fingerprint: "ab12cd34", count: 3 }
        expect(saveBody(preview)).toEqual({ url: "https://repo.test/index.min.json", fingerprint: "ab12cd34" })
    })

    it("names the answers it knows and leaves the rest to the toast", () => {
        expect(previewProblem(409, t)).toMatch(/already/)
        expect(previewProblem(422, t)).toMatch(/No repo/)
        expect(previewProblem(500, t)).toBeUndefined()
        expect(previewProblem(undefined, t)).toBeUndefined()
    })

    it("shows the key in groups and the address by its host", () => {
        expect(formatFingerprint("ab:12:cd:34:ef")).toBe("AB12 CD34 EF")
        expect(hostOf("https://repo.test/path/index.min.json")).toBe("repo.test")
        expect(hostOf("not an address")).toBe("not an address")
    })
})

describe("the repo list", () => {
    it("gives a blocked repo both buttons, any other only remove", () => {
        expect(repoActions({ blocked: true })).toEqual(["retrust", "remove"])
        expect(repoActions({ blocked: false })).toEqual(["remove"])
    })

    it("trusts again at the address the repo was added with", () => {
        expect(repoAddress({ baseUrl: "https://repo.test", format: "legacy" })).toBe("https://repo.test/index.min.json")
    })
})

describe("without a host", () => {
    it("shows no section", () => {
        expect(sectionShown(undefined)).toBe(false)
        expect(sectionShown({ available: false, enabled: false, acknowledged: false })).toBe(false)
        expect(sectionShown({ available: true, enabled: false, acknowledged: false })).toBe(true)
        expect(HostExtensionsSection({ className: "w-full" })).toBeNull()
    })
})

describe("trusting a repo again", () => {
    const preview = { id: "r1", url: "https://repo.example/index.min.json", format: "legacy" as const, name: "Repo", fingerprint: "ab", count: 1 }

    it("overwrites the saved repo in one step and removes nothing first", () => {
        expect(saveBody(preview, "r1")).toEqual({ url: preview.url, fingerprint: "ab", replace: true })
        expect(replacedAfterSave(preview, "r1")).toBeUndefined()
        expect(replacedAfterSave(preview, undefined)).toBeUndefined()
    })

    it("removes the old repo only when it moved to another address", () => {
        expect(replacedAfterSave(preview, "r0")).toBe("r0")
    })
})

describe("the extension list", () => {
    const listing = (pkg: string, more: Partial<AvailableExtension> = {}) => ({
        pkg, name: pkg, lang: "en", versionCode: 2, versionName: "1.0.2", libVersion: 14, nsfw: false, torrent: false, apkUrl: `${pkg}.apk`, iconUrl: "",
        sources: [], compatible: true, kind: "anime", repoId: "r1", installed: false, hasUpdate: false, ...more,
    }) as AvailableExtension
    const installed = (pkg: string, more: Partial<InstalledExtension> = {}) => ({
        pkg, repoId: "r1", name: pkg, lang: "en", versionCode: 1, versionName: "1.0.1", libVersion: "14", fingerprint: "ab", nsfw: false, sources: [],
        enabled: true, crashes: 0, installedAt: 1, hasUpdate: false, kind: "anime", ...more,
    }) as InstalledExtension
    const data = (available: AvailableExtension[], own: InstalledExtension[] = []): HostExtensions => ({ available, installed: own, failures: [] })

    it("shows incompatible entries but never installs them", () => {
        const [torrent, old] = extensionRows(data([listing("a", { torrent: true, compatible: false }), listing("b", { compatible: false })]))
        expect(rowActions(torrent)).toEqual([])
        expect(rowActions(old)).toEqual([])
        expect(incompatibleReason(torrent, t)).toBe("Torrent extensions are not supported.")
        expect(incompatibleReason(old, t)).toBe("This version is not supported yet.")
        expect(rowActions(extensionRows(data([listing("c")]))[0])).toEqual(["install"])
    })

    it("offers the update when one is there, and lists updates first", () => {
        const rows = extensionRows(data([listing("a"), listing("b")], [installed("a"), installed("b", { hasUpdate: true })]))
        expect(rowActions(rows[0])).toEqual(["remove"])
        expect(rowActions(rows[1])).toEqual(["update", "remove"])
        expect(rowsFor(rows, "anime", "en").map(row => row.pkg)).toEqual(["b", "a"])
    })

    it("prefers the repo it was installed from and keeps installed ones no repo lists", () => {
        const rows = extensionRows(data([listing("a", { repoId: "r2" }), listing("a", { repoId: "r1" })], [installed("a"), installed("gone", { repoId: "r9" })]))
        expect(rows.map(row => [row.pkg, row.repoId ?? null])).toEqual([["a", "r1"], ["gone", null]])
        expect(rowActions(rows[1])).toEqual(["remove"])
    })

    it("groups by kind and counts all as several languages", () => {
        const rows = extensionRows(data([listing("a", { lang: "all" }), listing("m", { kind: "manga", lang: "de" })]))
        expect(hostLanguageChips(rows, "anime", "en")).toEqual([{ language: "en", count: 0 }, { language: "multi", count: 1 }])
        expect(rowsFor(rows, "manga", "de").map(row => row.pkg)).toEqual(["m"])
        expect(rowsFor(rows, "anime", "en").map(row => row.pkg)).toEqual(["a"])
    })

    it("opens with the app's language only when it has rows, else with English, else with the first that has any", () => {
        const start = (langs: string[], own: string) => {
            const rows = extensionRows(data(langs.map(lang => listing(lang, { lang }))))
            return startLanguage(rows, "anime", hostLanguageChips(rows, "anime", own), own)
        }
        expect(start(["en", "de"], "de")).toBe("de")
        expect(start(["en", "fr"], "de")).toBe("en")
        expect(start(["fr"], "de")).toBe("fr")
        expect(start([], "de")).toBe("de")
    })

    it("hands turned-on extensions to the sources sheet by kind, marked apk", () => {
        const sources = pickerSources([installed("a"), installed("m", { kind: "manga" }), installed("off", { enabled: false })])
        expect(sources.map(source => [source.id, source.type, source.kind])).toEqual([["apk:a", "onlinestream-provider", "apk"], ["apk:m", "manga-provider", "apk"]])
    })
})

describe("installProblemOf", () => {
    it("says that the old version stays after an update that did not work", () => {
        const error = { response: { status: 422, data: { error: "update failed, the old version stays: test.ext: incompatible with this app version: a.b.C" } } }
        expect(installProblemOf(error, t)).toBe("The update did not work. The old version is still installed.")
    })
    it("names an APK signed with another key instead of a changed repo key", () => {
        const error = { response: { status: 409, data: { error: "com.seanime.testextension is not signed with the repo's key" } } }
        expect(installProblemOf(error, t)).toBe("This APK is not signed with the repo's key. It was not installed.")
        expect(installProblemOf({ response: { status: 409, data: { error: "the repo's signing key changed; it is blocked" } } }, t)).toBe("The repo's signing key changed. Trust it again first.")
    })
    it("explains an extension whose kind does not match the repo entry", () => {
        const error = { response: { status: 422, data: { error: "com.seanime.testext.manga.wrongkind: incompatible with this app version: Kennzeichen manga, erwartet anime" } } }
        expect(installProblemOf(error, t)).toBe("This is a manga extension, but the repo lists it as anime. It was not installed.")
        const other = { response: { status: 422, data: { error: "com.seanime.testextension: incompatible with this app version: Kennzeichen anime, erwartet manga" } } }
        expect(installProblemOf(other, t)).toBe("This is an anime extension, but the repo lists it as manga. It was not installed.")
    })
})

describe("alreadyAdded (B-F8)", () => {
    const preview = { id: "r1", url: "https://example.com/index.min.json", format: "legacy" as const, name: "Repo", fingerprint: "ab", count: 1 }
    const stored = (blocked: boolean) => ({ ...preview, baseUrl: "https://example.com", addedAt: 1, checkedAt: 1, blocked })

    it("says yes when the same repo is saved and trusted", () => {
        expect(alreadyAdded(preview, [stored(false)])).toBe(true)
    })

    it("says no for a blocked repo, a new repo, or when trusting again", () => {
        expect(alreadyAdded(preview, [stored(true)])).toBe(false)
        expect(alreadyAdded(preview, [{ ...stored(false), id: "r2" }])).toBe(false)
        expect(alreadyAdded(preview, [stored(false)], "r1")).toBe(false)
        expect(alreadyAdded(undefined, [stored(false)])).toBe(false)
        expect(alreadyAdded(preview, undefined)).toBe(false)
    })
})

describe("listView", () => {
    it("keeps the list while a refetch runs or fails, so removing a row does not jump the page to the top", () => {
        expect(listView({ data: undefined, isLoading: true, isError: false })).toBe("loading")
        expect(listView({ data: undefined, isLoading: false, isError: true })).toBe("error")
        expect(listView({ data: { available: [] }, isLoading: false, isError: true })).toBe("list")
        expect(listView({ data: { available: [] }, isLoading: true, isError: false })).toBe("list")
    })
})

// The app's side of a restore that is cut off between the core's data and the app's preferences (V3)

import { beforeEach, describe, expect, it, vi } from "vitest"

const disk = vi.hoisted(() => ({ files: new Map<string, string>(), full: "" }))
const core = vi.hoisted(() => ({ restore: vi.fn() }))

vi.mock("expo-file-system", () => {
    const pathOf = (parts: unknown[]) => parts.map(part => typeof part === "string" ? part : (part as { uri: string }).uri).join("/")
    class Directory {
        readonly uri: string
        exists = true
        constructor(...parts: unknown[]) {
            this.uri = pathOf(parts)
        }
    }
    class File {
        uri: string
        constructor(...parts: unknown[]) {
            this.uri = pathOf(parts)
        }
        get exists() {
            return disk.files.has(this.uri)
        }
        get name() {
            return this.uri.slice(this.uri.lastIndexOf("/") + 1)
        }
        get parentDirectory() {
            return new Directory(this.uri.slice(0, this.uri.lastIndexOf("/")))
        }
        async text() {
            return disk.files.get(this.uri)!
        }
        write(text: string) {
            if (disk.full && this.uri.includes(disk.full)) throw new Error("No space left on device")
            disk.files.set(this.uri, text)
        }
        async move(to: File) {
            disk.files.set(to.uri, disk.files.get(this.uri)!)
            disk.files.delete(this.uri)
            this.uri = to.uri
        }
        delete() {
            disk.files.delete(this.uri)
        }
    }
    return { Directory, File, Paths: { document: "document" } }
})
vi.mock("expo-application", () => ({ nativeApplicationVersion: "4.6.1" }))
vi.mock("@/lib/files/file-transfer", () => ({}))
vi.mock("@/api/client/core-switch", () => ({
    coreMakeBackup: async (app: { preferences: Record<string, string> }) => ({ ...FILE, preferences: app.preferences }),
    coreRestoreBackup: core.restore,
}))

const { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, readBackup } = await import("@/core/backup/backup")
const { storage } = await import("@/lib/storage")
const { SafetyBackupError, finishUnfinishedRestore, hasSafetyBackup, restoreBackupFile } = await import("./app-backup")

const FILE = readBackup(JSON.stringify({ format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, createdAt: "2026-12-22T00:00:00.000Z", appVersion: "4.6.1", tables: {}, extensions: { files: {}, disabled: [] }, preferences: { "test-choice": "restored" } }))
const NOTE = "document/backups/restore-unfinished.json"
const never = () => new Promise<never>(() => undefined)

beforeEach(() => {
    disk.files.clear()
    disk.full = ""
    storage.set("test-choice", "before")
    core.restore.mockReset()
    core.restore.mockImplementation(async (file: typeof FILE) => ({ preferences: file.preferences }))
})

describe("a restore", () => {
    it("leaves nothing to finish when it went through, and none when it failed", async () => {
        await restoreBackupFile(FILE, "replace")
        expect(storage.getString("test-choice")).toBe("restored")
        expect([...disk.files.keys()]).toEqual(["document/backups/before-restore.json"])
        core.restore.mockRejectedValueOnce(new Error("disk I/O error"))
        await expect(restoreBackupFile(FILE, "replace")).rejects.toThrow("disk I/O error")
        expect(disk.files.has(NOTE)).toBe(false)
        core.restore.mockClear()
        expect(await finishUnfinishedRestore()).toBe(false)
        expect(core.restore).not.toHaveBeenCalled()
    })

    it("cut off in the core's data is done again at the next start", async () => {
        core.restore.mockImplementationOnce(never)
        void restoreBackupFile(FILE, "merge")
        await vi.waitFor(() => expect(core.restore).toHaveBeenCalledTimes(1))
        const safety = disk.files.get("document/backups/before-restore.json")
        expect(await finishUnfinishedRestore()).toBe(true)
        expect(core.restore.mock.calls[1].slice(0, 2)).toEqual([FILE, "merge"])
        expect(storage.getString("test-choice")).toBe("restored")
        expect(disk.files.has(NOTE)).toBe(false)
        expect(disk.files.get("document/backups/before-restore.json")).toBe(safety)
    })

    it("cut off before the preferences writes only those at the next start", async () => {
        disk.files.set(NOTE, JSON.stringify({ tries: 0, preferences: { "test-choice": "restored" } }))
        expect(await finishUnfinishedRestore()).toBe(true)
        expect(core.restore).not.toHaveBeenCalled()
        expect(storage.getString("test-choice")).toBe("restored")
    })

    it("that fails at the next start is given up: it must not put the old state over what is new later", async () => {
        core.restore.mockRejectedValue(new Error("broken"))
        disk.files.set(NOTE, JSON.stringify({ tries: 0, file: FILE, mode: "replace" }))
        for (let start = 0; start < 3; start++) expect(await finishUnfinishedRestore()).toBe(false)
        expect(core.restore).toHaveBeenCalledTimes(1)
        expect(disk.files.has(NOTE)).toBe(false)
    })

    it("that ended the app three times is not tried again", async () => {
        disk.files.set(NOTE, JSON.stringify({ tries: 3, file: FILE, mode: "replace" }))
        expect(await finishUnfinishedRestore()).toBe(false)
        expect(core.restore).not.toHaveBeenCalled()
        expect(disk.files.has(NOTE)).toBe(false)
    })

    it("does not start when its note cannot be written", async () => {
        disk.full = "restore-unfinished"
        await expect(restoreBackupFile(FILE, "replace")).rejects.toBeInstanceOf(SafetyBackupError)
        expect(core.restore).not.toHaveBeenCalled()
        expect(storage.getString("test-choice")).toBe("before")
        expect(hasSafetyBackup()).toBe(true)
    })
})

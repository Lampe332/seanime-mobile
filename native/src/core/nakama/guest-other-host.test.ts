import { sqlDriverFor } from "@/api/client/core-database"
import { openCoreDatabase } from "@/core/database/database"
import { settingsSections } from "@/core/database/schema"
import { makeBackup, readBackup, restoreBackup } from "@/core/backup/backup"
import { openDatabaseSync } from "expo-sqlite"
import { describe, expect, it } from "vitest"
import { forgetPasswordForOtherHost, NAKAMA_PASSWORD_SECRET } from "./guest"

const HOST = "http://192.0.2.10:43211"
let made = 0

async function device(inSettings = "") {
    const secrets = new Map(inSettings ? [] : [[NAKAMA_PASSWORD_SECRET, "invented"]])
    const database = await openCoreDatabase(sqlDriverFor(openDatabaseSync(`other-host-${made++}.db`) as never), () => 1)
    await database.insert(settingsSections).values({ section: "nakama", content: { enabled: true, remoteServerURL: HOST, remoteServerPassword: inSettings }, changedAt: 1 })
    const environment = {
        database: async () => database,
        now: () => 1,
        secret: async (key: string) => secrets.get(key) ?? null,
        keepSecret: async (key: string, value: string | null) => void (value === null ? secrets.delete(key) : secrets.set(key, value)),
    } as unknown as Parameters<typeof forgetPasswordForOtherHost>[1]
    const row = async () => (await database.select().from(settingsSections)).find(one => one.section === "nakama")?.content as Record<string, unknown>
    return { environment, row, kept: () => secrets.has(NAKAMA_PASSWORD_SECRET) }
}
const file = (url: string) => [{ section: "nakama", content: { remoteServerURL: url } }]

describe("the host's password before a backup file replaces the settings", () => {
    it("is forgotten for another host", async () => {
        const at = await device()
        await forgetPasswordForOtherHost(file("https://other.example"), at.environment)
        expect(at.kept()).toBe(false)
    })
    it("stays for the same host", async () => {
        const at = await device()
        await forgetPasswordForOtherHost(file(`${HOST}/`), at.environment)
        expect(at.kept()).toBe(true)
    })
    it("stays when the file has no settings", async () => {
        const at = await device()
        await forgetPasswordForOtherHost(undefined, at.environment)
        expect(at.kept()).toBe(true)
    })
    it("comes back when the file could not be restored", async () => {
        for (const inSettings of ["", "invented"]) {
            const at = await device(inSettings)
            const putBack = await forgetPasswordForOtherHost(file("https://other.example"), at.environment)
            await putBack()
            expect(at.kept()).toBe(!inSettings)
            expect((await at.row()).remoteServerPassword).toBe(inSettings)
        }
    })
    it("does not stay in the settings beside the other host after a real restore", async () => {
        const at = await device("invented")
        const environment = { ...at.environment, extensions: async () => ({
            folder: { names: async () => [], read: async () => null, write: async () => undefined, remove: async () => undefined, stamp: async () => null },
            serverCache: async () => null, serverCacheStamp: async () => null, writeServerCache: async () => undefined,
        }) } as unknown as Parameters<typeof restoreBackup>[0]
        const changed = JSON.parse(JSON.stringify(await makeBackup(environment, { appVersion: "4.6.1", preferences: {} }))) as { tables: { settings: { section: string, content: Record<string, unknown> }[] } }
        for (const one of changed.tables.settings) if (one.section === "nakama") one.content.remoteServerURL = "https://other.example"
        const backup = readBackup(JSON.stringify(changed))
        await forgetPasswordForOtherHost(backup.tables.settings, at.environment)
        await restoreBackup(environment, backup, "replace", { preferences: {} })
        expect((await at.row()).remoteServerURL).toBe("https://other.example")
        expect((await at.row()).remoteServerPassword || "").toBe("")
    })
})

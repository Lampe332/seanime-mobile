import { sqlDriverFor } from "@/api/client/core-database"
import { openCoreDatabase } from "@/core/database/database"
import { settingsSections } from "@/core/database/schema"
import { openDatabaseSync } from "expo-sqlite"
import { describe, expect, it } from "vitest"
import { forgetPasswordForOtherHost, NAKAMA_PASSWORD_SECRET } from "./guest"

const HOST = "http://192.0.2.10:43211"
let made = 0

async function device() {
    const secrets = new Map([[NAKAMA_PASSWORD_SECRET, "invented"]])
    const database = await openCoreDatabase(sqlDriverFor(openDatabaseSync(`other-host-${made++}.db`) as never), () => 1)
    await database.insert(settingsSections).values({ section: "nakama", content: { enabled: true, remoteServerURL: HOST }, changedAt: 1 })
    const environment = {
        database: async () => database,
        now: () => 1,
        secret: async (key: string) => secrets.get(key) ?? null,
        keepSecret: async (key: string, value: string | null) => void (value === null ? secrets.delete(key) : secrets.set(key, value)),
    } as unknown as Parameters<typeof forgetPasswordForOtherHost>[1]
    return { environment, kept: () => secrets.has(NAKAMA_PASSWORD_SECRET) }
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
})

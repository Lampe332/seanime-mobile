import { sqlDriverFor } from "@/api/client/core-database"
import { applyPackage, makePackage } from "@/core/account/package"
import { makeBackup, readBackup, restoreBackup } from "@/core/backup/backup"
import { openCoreDatabase } from "@/core/database/database"
import { isDeviceKey } from "@/lib/backup/app-backup-keys"
import { openDatabaseSync } from "expo-sqlite"
import { describe, expect, it } from "vitest"
import { MEDIASERVER_TOKEN_SECRET, saveServerSettings, serverSession } from "./source"

// The media server's token goes only to the server it was given for, whatever a backup file or another device brings.

const HOME = "http://192.0.2.10:8096"
const OTHER = "https://other.example"
type Environment = Parameters<typeof serverSession>[0]
let made = 0

function device(clock: () => number) {
    let database: ReturnType<typeof openCoreDatabase> | null = null
    const files = new Map<string, string>(), cache = new Map<string, string>(), secrets = new Map<string, string>()
    const place = {
        folder: {
            names: async () => [...files.keys()],
            read: async (file: string) => files.get(file) ?? null,
            write: async (file: string, text: string) => void files.set(file, text),
            remove: async (file: string) => void files.delete(file),
            stamp: async (file: string) => files.has(file) ? "1.0" : null,
        },
        serverCache: async (bucket: string) => cache.get(bucket) ?? null,
        serverCacheStamp: async () => null,
        writeServerCache: async (bucket: string, text: string) => void cache.set(bucket, text),
    }
    const name = `token-home-${made++}.db`
    const environment = {
        database: () => database ??= openCoreDatabase(sqlDriverFor(openDatabaseSync(name) as never), clock),
        secret: async (key: string) => secrets.get(key) ?? null,
        keepSecret: async (key: string, value: string | null) => void (value === null ? secrets.delete(key) : secrets.set(key, value)),
        now: clock,
        extensions: async () => place,
    } as unknown as Environment & Parameters<typeof makeBackup>[0]
    return { environment, secrets }
}
type Device = ReturnType<typeof device>

const signIn = (at: Device, url: string, serverId: string, token: string) =>
    saveServerSettings({ kind: "jellyfin", url, serverId, serverName: serverId, userId: `user-${serverId}`, username: "u", token }, at.environment as never)
const target = async (at: Device) => {
    const session = await serverSession(at.environment)
    return session && { url: session.url, token: session.token }
}
const none = { preferences: {}, isDeviceKey }

describe("the media server's token", () => {
    it("works after a normal sign-in", async () => {
        const a = device(() => 1000)
        await signIn(a, HOME, "X", "token-x")
        expect(await target(a)).toEqual({ url: HOME, token: "token-x" })
    })

    it("keeps an installation signed in that has no address beside its token yet", async () => {
        const a = device(() => 1000)
        await signIn(a, HOME, "X", "token-x")
        for (const key of [...a.secrets.keys()]) if (key !== MEDIASERVER_TOKEN_SECRET) a.secrets.delete(key)
        expect(await target(a)).toEqual({ url: HOME, token: "token-x" })
    })

    it("does not go to the address of a changed backup file", async () => {
        const a = device(() => 1000)
        await signIn(a, HOME, "X", "token-x")
        const file = JSON.parse(JSON.stringify(await makeBackup(a.environment, { appVersion: "4.6.1", preferences: {} }))) as
            { tables: { settings: { section: string, content: { url: string } }[] } }
        expect(JSON.stringify(file)).not.toContain("token-x")
        file.tables.settings.find(row => row.section === "mediaserver")!.content.url = OTHER
        await serverSession(a.environment)
        await restoreBackup(a.environment, readBackup(JSON.stringify(file)), "replace")
        expect((await target(a))?.url).not.toBe(OTHER)
    })

    it("does not go to the server of another device of the account", async () => {
        const a = device(() => 1000), b = device(() => 2000)
        await signIn(a, HOME, "X", "token-x")
        await signIn(b, "http://198.51.100.7:8096", "Y", "token-y")
        await serverSession(a.environment)
        await applyPackage(a.environment as never, await makePackage(b.environment as never, { appVersion: "4.6.1", ...none }), "merge", none)
        const now = await target(a)
        expect(now === null || now.url === HOME).toBe(true)
    })

    it("stays at its own address when another device knows the same server under another one", async () => {
        const a = device(() => 1000), b = device(() => 2000)
        await signIn(a, HOME, "X", "token-x")
        await signIn(b, "https://home.example", "X", "token-b")
        await serverSession(a.environment)
        await applyPackage(a.environment as never, await makePackage(b.environment as never, { appVersion: "4.6.1", ...none }), "merge", none)
        expect(await target(a)).toEqual({ url: HOME, token: "token-x" })
    })
})

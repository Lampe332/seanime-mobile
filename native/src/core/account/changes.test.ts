// geschrieben nach: core/account/changes.ts und core/backup/backup.ts (Tabellen der Sicherung); Werte erfunden

import { eq, getTableName } from "drizzle-orm"
import { sqlDriverFor } from "@/api/client/core-database"
import { openDatabaseSync } from "../../../test/expo-sqlite"
import { describe, expect, it } from "vitest"
import { listsChanged } from "../anilist/store"
import { makeBackup } from "../backup/backup"
import { anilistChanges, playlists, serverAnswers } from "../database/schema"
import { device } from "./__fixtures__/harness"
import { SYNCED_TABLES, databaseChanges } from "./changes"

const open = () => device(name => sqlDriverFor(openDatabaseSync(name) as never), () => 1000)
const playlist = (name: string) => ({ name, episodes: [], createdAt: 1, updatedAt: 1 })

describe("changes of the synced tables", () => {
    it("counts a new, a changed and a removed row; reading changes nothing", async () => {
        const database = await open().db()
        const marks = [await databaseChanges(database)]
        const next = async () => {
            const mark = await databaseChanges(database)
            expect(marks).not.toContain(mark)
            expect(await databaseChanges(database)).toBe(mark)
            marks.push(mark)
        }
        await database.insert(playlists).values(playlist("Evening"))
        await next()
        await database.update(playlists).set({ name: "Morning" }).where(eq(playlists.name, "Evening"))
        await next()
        await database.delete(playlists)
        await next()
        listsChanged(database, "ANIME")
        await next()
    })

    it("leaves the device's own tables out, and each database has its own number", async () => {
        const [one, other] = [await open().db(), await open().db()]
        const before = [await databaseChanges(one), await databaseChanges(other)]
        await one.delete(serverAnswers)
        await one.delete(anilistChanges)
        expect(await databaseChanges(one)).toBe(before[0])
        await one.insert(playlists).values(playlist("Evening"))
        expect(await databaseChanges(one)).not.toBe(before[0])
        expect(await databaseChanges(other)).toBe(before[1])
    })

    it("watches every table of the backup but the waiting changes and the apkx sources", async () => {
        const one = open()
        const backup = await makeBackup(one.environment, { appVersion: "4.6.4", preferences: {} })
        expect(SYNCED_TABLES).toHaveLength(Object.keys(backup.tables).filter(name => name !== "waitingChanges" && name !== "apkxRepos").length)
        expect(new Set(SYNCED_TABLES.map(getTableName)).size).toBe(SYNCED_TABLES.length)
    })
})

// Titel und Nummern erfunden; der Kern läuft gegen ein echtes SQLite (test/expo-sqlite)
import { beforeEach, describe, expect, it } from "vitest"
import { sql } from "drizzle-orm"
import { sqlDriverFor } from "@/api/client/core-database"
import { forgetDatabases, openDatabaseSync } from "../../../test/expo-sqlite"
import { type CoreDatabase, openCoreDatabase } from "../database/database"
import { keepAnswer, keepCollection, keepStudios, putEntry, storedCollection } from "./store"

let database: CoreDatabase
beforeEach(async () => {
    forgetDatabases()
    database = await openCoreDatabase(sqlDriverFor(openDatabaseSync("core.db") as never), () => 1000)
})

const entries = (from: number, count: number, status: string) => Array.from({ length: count }, (_, index) => ({
    id: from + index, status, progress: index, media: { id: from + index, title: { userPreferred: `Made ${from + index}` } },
}))
const collection = (...lists: [string, number, number][]) => ({
    MediaListCollection: { lists: lists.map(([status, from, count]) => ({ name: status, status, entries: entries(from, count, status) })) },
})

describe("the kept list collection", () => {
    it("comes back whole and in order, also when it is longer than one statement", async () => {
        const kept = collection(["CURRENT", 1, 130], ["COMPLETED", 1000, 250])
        await keepCollection(database, "ANIME", kept, 1000)
        expect(await storedCollection(database, "ANIME")).toEqual(kept)
        expect(await storedCollection(database, "MANGA")).toBeNull()
    })

    it("is put together again only after a title or an entry was written", async () => {
        await keepCollection(database, "ANIME", collection(["CURRENT", 1, 3]), 1000)
        const first = await storedCollection(database, "ANIME")
        await keepAnswer(database, "search/made", { page: 1 }, 1100)
        expect(await storedCollection(database, "ANIME")).toBe(first)

        await keepStudios(database, new Map([[2, { nodes: [{ name: "Made" }] }]]), 1200)
        const withStudio = await storedCollection(database, "ANIME")
        expect(withStudio?.MediaListCollection.lists[0].entries?.[1]).toMatchObject({ media: { studios: { nodes: [{ name: "Made" }] } } })

        await putEntry(database, "ANIME", 3, { id: 3, status: "CURRENT", progress: 9 }, 1300)
        expect((await storedCollection(database, "ANIME"))?.MediaListCollection.lists[0].entries?.[2]).toMatchObject({ progress: 9 })

        // written past every function of the store
        await database.run(sql`update anilist_media set content = json_set(content, '$.title.userPreferred', 'Other') where anilist_id = 1`)
        expect((await storedCollection(database, "ANIME"))?.MediaListCollection.lists[0].entries?.[0]).toMatchObject({ media: { title: { userPreferred: "Other" } } })
    })
})

// geschrieben nach: Plan „Account + Sync“ (Abschnitt 6.5 Takt), core/backup/backup.ts (TABLES), core/account/package.ts (DEVICE_TABLES) und der SQLite-Doku (TEMP TRIGGER)

import { getTableName, sql } from "drizzle-orm"
import { integer, sqliteTable } from "drizzle-orm/sqlite-core"
import { listChanges } from "../anilist/store"
import { type CoreDatabase, inOrder } from "../database/database"
import {
    appearance, extensionSandboxSettings, extensionUserConfigs, homeItems, mangaMappings, mangaPreferences, mediaserverMappings, metadataParents, offlineSettings,
    onlinestreamMappings, ownShows, playlists, settingsSections, silencedAnime, torrentKept, watchPositions,
} from "../database/schema"

/*
 * Whether something the account syncs changed in the core's database. SQLite counts it itself: temporary triggers on
 * the tables of the package raise one number. They live as long as the connection, so the schema stays as it is, and no
 * place that writes has to know of the sync. The number only says "look": whether the package differs, its hash says.
 */

/** The tables of a sync package (backup.ts TABLES without the device's own, package.ts DEVICE_TABLES) */
export const SYNCED_TABLES = [
    settingsSections, appearance, homeItems, watchPositions, extensionUserConfigs, extensionSandboxSettings, onlinestreamMappings, mediaserverMappings,
    mangaMappings, mangaPreferences, offlineSettings, silencedAnime, metadataParents, playlists, torrentKept, ownShows,
]

const syncChanges = sqliteTable("account_sync_changes", { count: integer("count").notNull() })

const watched = new WeakMap<CoreDatabase, Promise<void>>()

async function setUp(database: CoreDatabase): Promise<void> {
    const counter = sql.identifier(getTableName(syncChanges))
    await inOrder(database, async () => {
        await database.run(sql`CREATE TEMP TABLE IF NOT EXISTS ${counter} (count INTEGER NOT NULL)`)
        await database.run(sql`INSERT INTO ${counter} SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM ${counter})`)
        for (const table of SYNCED_TABLES) {
            const name = getTableName(table)
            for (const action of ["INSERT", "UPDATE", "DELETE"]) {
                await database.run(sql`CREATE TEMP TRIGGER IF NOT EXISTS ${sql.identifier(`account_sync_${name}_${action.toLowerCase()}`)}
                    AFTER ${sql.raw(action)} ON main.${sql.identifier(name)} BEGIN UPDATE ${counter} SET count = count + 1; END`)
            }
        }
    })
}

/** A mark that differs from the last one when a synced table or the user's own lists changed since */
export async function databaseChanges(database: CoreDatabase): Promise<string> {
    let ready = watched.get(database)
    if (!ready) {
        ready = setUp(database)
        watched.set(database, ready)
        ready.catch(() => watched.delete(database))
    }
    await ready
    const [row] = await database.select().from(syncChanges)
    // the lists are part of the package only without an AniList account; their tables are else a copy of AniList's
    return `${row?.count ?? 0}/${listChanges(database, "ANIME")}/${listChanges(database, "MANGA")}`
}

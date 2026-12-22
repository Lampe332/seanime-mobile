// geschrieben nach: Aniyomi-Plan Phase 2 (store.ts, Tabellen), 10.4 Phase 2 (apkx_repos, apkx_extensions)
// Reading and writing the repos and the installed extensions. Plain queries; the caller runs them in the database's
// line (inOrder) where answers could overlap.
import { and, eq, gt, gte } from "drizzle-orm"

import type { CoreDatabase } from "@/core/database/database"
import { apkxExtensions, apkxRepos } from "@/core/database/schema"

import type { AniyomiListing, AniyomiRepo, RepoFormat } from "./repos"

export type StoredRepo = AniyomiRepo & { addedAt: number; checkedAt: number | null; blocked: boolean }

export type StoredExtension = {
    pkg: string
    repoId: string
    name: string
    lang: string
    versionCode: number
    versionName: string
    libVersion: string
    fingerprint: string
    nsfw: boolean
    sources: AniyomiListing["sources"]
    apkPath: string
    enabled: boolean
    crashes: number
    installedAt: number
}

function repoOf(row: typeof apkxRepos.$inferSelect): StoredRepo {
    return {
        id: row.id,
        baseUrl: row.baseUrl,
        format: row.format as RepoFormat,
        name: row.name,
        ...(row.website ? { website: row.website } : {}),
        fingerprint: row.fingerprint,
        addedAt: row.addedAt,
        checkedAt: row.checkedAt ?? null,
        blocked: row.blocked === 1,
    }
}

function extensionOf(row: typeof apkxExtensions.$inferSelect): StoredExtension {
    return { ...row, nsfw: row.nsfw === 1, enabled: row.enabled === 1 }
}

// ---- repos ----

export async function listRepos(database: CoreDatabase): Promise<StoredRepo[]> {
    return (await database.select().from(apkxRepos).orderBy(apkxRepos.addedAt)).map(repoOf)
}

export async function getRepo(database: CoreDatabase, id: string): Promise<StoredRepo | null> {
    const [row] = await database.select().from(apkxRepos).where(eq(apkxRepos.id, id))
    return row ? repoOf(row) : null
}

/** Adds a repo, or writes its name and address anew; the fingerprint pinned when it was added stays */
/** `retrust`: an existing entry takes the new fingerprint and is no longer blocked */
export async function saveRepo(database: CoreDatabase, repo: AniyomiRepo, now: number, retrust = false): Promise<StoredRepo> {
    const fields = { baseUrl: repo.baseUrl, format: repo.format, name: repo.name, website: repo.website ?? null }
    await database
        .insert(apkxRepos)
        .values({ id: repo.id, ...fields, fingerprint: repo.fingerprint, addedAt: now, checkedAt: now, blocked: 0 })
        .onConflictDoUpdate({ target: apkxRepos.id, set: { ...fields, checkedAt: now, ...(retrust ? { fingerprint: repo.fingerprint, blocked: 0 } : {}) } })
    return (await getRepo(database, repo.id))!
}

/** After a refresh: when it was checked, and whether the fingerprint changed (blocked) */
export async function markRepoChecked(database: CoreDatabase, id: string, checkedAt: number, blocked: boolean): Promise<void> {
    await database.update(apkxRepos).set({ checkedAt, blocked: blocked ? 1 : 0 }).where(eq(apkxRepos.id, id))
}

/** Removes the repo; its installed extensions stay until they are removed themselves */
export async function deleteRepo(database: CoreDatabase, id: string): Promise<void> {
    await database.delete(apkxRepos).where(eq(apkxRepos.id, id))
}

// ---- extensions ----

export async function listExtensions(database: CoreDatabase): Promise<StoredExtension[]> {
    return (await database.select().from(apkxExtensions).orderBy(apkxExtensions.name)).map(extensionOf)
}

export async function getExtension(database: CoreDatabase, pkg: string): Promise<StoredExtension | null> {
    const [row] = await database.select().from(apkxExtensions).where(eq(apkxExtensions.pkg, pkg))
    return row ? extensionOf(row) : null
}

/** Writes an installed (or updated) extension; a new version starts with no crashes */
export async function saveExtension(database: CoreDatabase, extension: StoredExtension): Promise<void> {
    const values = { ...extension, nsfw: extension.nsfw ? 1 : 0, enabled: extension.enabled ? 1 : 0 }
    const { pkg: _pkg, ...set } = values
    await database.insert(apkxExtensions).values(values).onConflictDoUpdate({ target: apkxExtensions.pkg, set })
}

export async function setExtensionEnabled(database: CoreDatabase, pkg: string, enabled: boolean): Promise<void> {
    await database.update(apkxExtensions).set({ enabled: enabled ? 1 : 0 }).where(eq(apkxExtensions.pkg, pkg))
}

/** Counts a crash of the extension's host; returns the new count */
export async function countCrash(database: CoreDatabase, pkg: string): Promise<number> {
    const current = await getExtension(database, pkg)
    if (!current) return 0
    await database.update(apkxExtensions).set({ crashes: current.crashes + 1 }).where(eq(apkxExtensions.pkg, pkg))
    return current.crashes + 1
}

/** The extension answered: earlier crashes no longer count */
export async function resetCrashes(database: CoreDatabase, pkg: string): Promise<void> {
    await database.update(apkxExtensions).set({ crashes: 0 }).where(and(eq(apkxExtensions.pkg, pkg), gt(apkxExtensions.crashes, 0)))
}

/** Every extension left out at `limit` crashes gets one more try: the next crash leaves it out again */
export async function allowOneMoreTry(database: CoreDatabase, limit: number): Promise<void> {
    await database.update(apkxExtensions).set({ crashes: limit - 1 }).where(gte(apkxExtensions.crashes, limit))
}

export async function deleteExtension(database: CoreDatabase, pkg: string): Promise<void> {
    await database.delete(apkxExtensions).where(eq(apkxExtensions.pkg, pkg))
}

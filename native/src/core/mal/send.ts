// geschrieben nach: Bauplan MAL Teil A (Stück S4: Schreiben an MAL über die Warteschlange, §4 Abbildung, §5 Fehler), öffentliche MAL-API-v2-Doku (PATCH und DELETE /anime|manga/{id}/my_list_status, GET /anime|manga/{id}?fields=my_list_status) und öffentliche AniList-Doku (Media.idMal); MAL-Angaben bis S6 unbelegt

import { and, eq } from "drizzle-orm"
import { AnilistFailure, askAnilist, clientFor } from "../anilist/client"
import type { ListKind } from "../anilist/store"
import { inOrder } from "../database/database"
import { malIds } from "../database/schema"
import type { CoreEnvironment } from "../registry"
import { MalFailure, askMal, changeMal } from "./client"
import { malIdOf } from "./ids"
import { type ListEntryContent, type MalChangeFields, type MalListStatus, type MalTotals, NOT_ON_MAL, entryFromMal, fieldsToMal, idMalOf } from "./mapping"

/*
 * What the queue (anilist/changes.ts) sends while MyAnimeList is the list service. The queue keeps its rules (order,
 * merging, progress that never shrinks by accident); here a row becomes MAL's request: PATCH of the title's
 * `my_list_status` with the fields of the change (MAL makes the entry when there is none, prüfen S6), DELETE to remove
 * it. MAL numbers its titles itself: the number comes from `mal_ids`, the kept title's `idMal`, or is asked of AniList once.
 */

type Json = Record<string, unknown>
/** A title's entry on MAL in AniList's form (null: not in the user's list), with MAL's totals (0: unknown) */
export type MalEntry = { malId: number, entry: ListEntryContent | null, total: number, totalVolumes: number }
/** What MAL answered to a row: the entry as it stands now, null after a removal or an answer without it */
export type SentEntry = { malId: number, entry: ListEntryContent | null }
export type MalRow = { kind: ListKind, mediaId: number, action: "save" | "delete", fields: MalChangeFields }

/** Told when MAL no longer knows a title of the lists (404 on a change) */
export const GONE_FROM_MAL = "This title is no longer on MyAnimeList"

const malNumberQuery = (kind: ListKind) => `query MalNumber($id: Int) { Media(id: $id, type: ${kind}) { id idMal } }`

/** AniList titles AniList gave no MAL number, and those the user was told of once (in memory, for one start of the app) */
const notOnMal = new Set<string>()
const toldNotOnMal = new Set<string>()

/** For tests: as after a new start of the app */
export function forgetMalSending() {
    notOnMal.clear()
    toldNotOnMal.clear()
}

const keyOf = (kind: ListKind, anilistId: number) => `${kind}:${anilistId}`
const titlePath = (kind: ListKind, malId: number) => `/${kind === "ANIME" ? "anime" : "manga"}/${malId}`
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)
const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0)

/** True the first time a title without a MAL number is met by the app's own progress: the user is told once */
export function firstNotOnMal(kind: ListKind, anilistId: number): boolean {
    const key = keyOf(kind, anilistId)
    if (toldNotOnMal.has(key)) return false
    toldNotOnMal.add(key)
    return true
}

/**
 * MAL's number of an AniList title: `mal_ids`, the kept title's `idMal`, else asked of AniList once (public; kept in
 * `mal_ids`). Null: the title is not on MAL. AniList cannot be asked: MalFailure "unreachable", the row waits.
 */
export async function malNumberOf(environment: CoreEnvironment, anilistId: number, kind: ListKind): Promise<number | null> {
    const known = await malIdOf(environment, anilistId, kind)
    if (known !== null) return known
    if (notOnMal.has(keyOf(kind, anilistId))) return null
    let media: unknown
    try {
        media = (await askAnilist(clientFor(environment), malNumberQuery(kind), { id: anilistId })).Media
    }
    catch (error) {
        if (!(error instanceof AnilistFailure)) throw error
        if (error.status !== 404) throw new MalFailure("unreachable", error.status, `AniList did not say the title's MyAnimeList number (${error.status})`)
        media = null
    }
    const malId = idMalOf(media)
    if (malId === null) {
        notOnMal.add(keyOf(kind, anilistId))
        return null
    }
    const database = await environment.database()
    await inOrder(database, () => database.insert(malIds).values({ malId, kind, anilistId, checkedAt: environment.now() }).onConflictDoNothing())
    return malId
}

/** MAL no longer knows the title: its number is forgotten, the next change asks for it again */
export async function forgetMalNumber(environment: CoreEnvironment, anilistId: number, kind: ListKind): Promise<void> {
    const database = await environment.database()
    await inOrder(database, () => database.delete(malIds).where(and(eq(malIds.anilistId, anilistId), eq(malIds.kind, kind))))
}

async function totalsOf(environment: CoreEnvironment, malId: number, kind: ListKind): Promise<MalTotals> {
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select({ total: malIds.total, totalVolumes: malIds.totalVolumes }).from(malIds)
        .where(and(eq(malIds.malId, malId), eq(malIds.kind, kind))))
    return rows[0] ?? {}
}

/** The user's entry of an AniList title on MAL: GET /anime/{id}?fields=my_list_status,num_episodes. Null: not on MAL */
export async function readMalEntry(environment: CoreEnvironment, anilistId: number, kind: ListKind): Promise<MalEntry | null> {
    const malId = await malNumberOf(environment, anilistId, kind)
    if (malId === null) return null
    const fields = kind === "ANIME" ? "my_list_status,num_episodes" : "my_list_status,num_chapters,num_volumes"
    const title = await askMal(environment, titlePath(kind, malId), { fields })
    const read = isRecord(title) ? title : {}
    const total = count(kind === "ANIME" ? read.num_episodes : read.num_chapters)
    const totalVolumes = kind === "MANGA" ? count(read.num_volumes) : 0
    if (total > 0 || totalVolumes > 0) {
        const database = await environment.database()
        const set = { ...(total > 0 ? { total } : {}), ...(totalVolumes > 0 ? { totalVolumes } : {}) }
        await inOrder(database, () => database.update(malIds).set(set).where(and(eq(malIds.malId, malId), eq(malIds.kind, kind))))
    }
    const listStatus = read.my_list_status
    const entry = isRecord(listStatus) ? entryFromMal({ node: { id: malId }, list_status: listStatus as MalListStatus }, kind) : null
    return { malId, entry, total, totalVolumes }
}

/**
 * Sends one row to MAL. Save: PATCH `/{anime|manga}/{id}/my_list_status` with the form of `fieldsToMal` (progress cut
 * to MAL's total when known), MAL's answer is the entry. Delete: DELETE on the same address; 404 is removed already.
 * Throws MalFailure: "refused" 422 for a title without a MAL number, the client's failures otherwise.
 */
export async function sendToMal(environment: CoreEnvironment, row: MalRow): Promise<SentEntry> {
    const malId = await malNumberOf(environment, row.mediaId, row.kind)
    if (malId === null) throw new MalFailure("refused", 422, NOT_ON_MAL)
    const path = `${titlePath(row.kind, malId)}/my_list_status`
    if (row.action === "delete") {
        try {
            await changeMal(environment, "DELETE", path)
        }
        catch (error) {
            if (!(error instanceof MalFailure && error.kind === "notFound")) throw error
        }
        return { malId, entry: null }
    }
    const form = fieldsToMal(row.fields, row.kind, await totalsOf(environment, malId, row.kind))
    const answer = await changeMal(environment, "PATCH", path, form)
    const entry = isRecord(answer) ? entryFromMal({ node: { id: malId }, list_status: answer as MalListStatus }, row.kind) : null
    return { malId, entry }
}

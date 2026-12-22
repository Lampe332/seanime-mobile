// geschrieben nach: Bauplan MAL Teil A (Stück S3: MAL-Nummern auf AniList-Nummern in Blöcken zu 50, mal_ids, §5 Rate-Limit), öffentliche AniList-GraphQL-Doku (Page.media mit idMal_in, Rate-Limit 90/min); kein Server-Quelltext

import { and, eq, inArray } from "drizzle-orm"
import { AnilistFailure, askAnilist, clientFor, waitForRateLimit } from "../anilist/client"
import { malTitlesQuery } from "../anilist/queries"
import { type ListKind, keepAnswer, storedAnswer } from "../anilist/store"
import { inOrder } from "../database/database"
import { anilistMedia, malIds } from "../database/schema"
import type { CoreEnvironment } from "../registry"
import { idMalOf } from "./mapping"

/*
 * MAL numbers its titles itself; the app knows AniList's. Each title of a MAL list is asked of AniList once (public,
 * no token, `idMal_in` in blocks of 50 under the shared rate limit) and kept in `mal_ids` for every account; the title
 * itself goes to `anilist_media` like a title of AniList's lists. A title AniList does not know is kept without a
 * number and asked again after a week. Two AniList titles with the same MAL number: the smaller AniList number wins.
 */

type Json = Record<string, unknown>
export type MalTitle = { malId: number, title?: string | null, total?: number | null, totalVolumes?: number | null }
export type KnownTitle = { anilistId: number | null, media: Json | null, checkedAt: number }

export const MAL_BLOCK = 50
export const UNMATCHED_RECHECK_MS = 7 * 24 * 60 * 60 * 1000
/** The tag names of the titles found, by AniList number (…/collection/raw/tags while MAL is the list service) */
export const malTagsQuestion = (kind: ListKind) => `mal/tags/${kind}`

/** What `mal_ids` knows of these MAL numbers, with the kept title; a number never asked is missing */
export async function knownTitles(environment: Pick<CoreEnvironment, "database">, kind: ListKind, numbers: number[]): Promise<Map<number, KnownTitle>> {
    const database = await environment.database()
    const known = new Map<number, KnownTitle>()
    for (let start = 0; start < numbers.length; start += 500) {
        const part = numbers.slice(start, start + 500)
        const rows = await inOrder(database, () => database
            .select({ malId: malIds.malId, anilistId: malIds.anilistId, checkedAt: malIds.checkedAt, media: anilistMedia.content })
            .from(malIds)
            .leftJoin(anilistMedia, eq(anilistMedia.anilistId, malIds.anilistId))
            .where(and(eq(malIds.kind, kind), inArray(malIds.malId, part))))
        for (const row of rows) known.set(row.malId, { anilistId: row.anilistId, media: row.media ?? null, checkedAt: Number(row.checkedAt) })
    }
    return known
}

/** Never asked, its title not kept, or not on AniList and last asked more than a week ago */
export function needsLookup(known: KnownTitle | undefined, now: number): boolean {
    if (!known) return true
    if (known.anilistId === null) return now - known.checkedAt > UNMATCHED_RECHECK_MS
    return known.media === null
}

/** How often one block waits for the rate limit before it counts as failed */
const RATE_LIMIT_TRIES = 3

async function askTitles(client: ReturnType<typeof clientFor>, kind: ListKind, block: MalTitle[], patient: boolean): Promise<Json> {
    for (let tries = 0; ; tries++) {
        try {
            return await askAnilist(client, malTitlesQuery(kind), { ids: block.map(title => title.malId) })
        }
        catch (error) {
            if (!patient || !(error instanceof AnilistFailure) || error.status !== 429 || tries >= RATE_LIMIT_TRIES || !(await waitForRateLimit(client))) throw error
        }
    }
}

/**
 * Asks AniList for the titles in blocks of 50 (at most `maxBlocks`) and keeps each answer at once. When AniList fails,
 * the lookup stops and what is known stays: `failed`. `patient`: a full rate limit is waited for (big lists need more
 * blocks than AniList allows in a minute); never within a request the app waits for.
 */
export async function lookUpTitles(
    environment: CoreEnvironment,
    kind: ListKind,
    titles: MalTitle[],
    maxBlocks = Number.POSITIVE_INFINITY,
    patient = false,
): Promise<{ done: number, failed: boolean }> {
    const database = await environment.database()
    const client = clientFor(environment)
    let done = 0
    for (let start = 0, blocks = 0; start < titles.length && blocks < maxBlocks; start += MAL_BLOCK, blocks++) {
        const block = titles.slice(start, start + MAL_BLOCK)
        let data: Json
        try {
            data = await askTitles(client, kind, block, patient)
        }
        catch (error) {
            if (!(error instanceof AnilistFailure)) throw error
            console.log(`[Core] info mal: AniList did not answer the MAL numbers (${error.status}), ${titles.length - done} stay unknown for now`)
            return { done, failed: true }
        }
        const found = new Map<number, Json>()
        for (const media of (((data.Page as Json | null)?.media ?? []) as Json[])) {
            if (typeof media?.idMal !== "number" || typeof media.id !== "number") continue
            const before = found.get(media.idMal)
            if (!before || media.id < (before.id as number)) found.set(media.idMal, media)
        }
        const now = environment.now()
        const tags = { ...((await storedAnswer(database, malTagsQuestion(kind))) ?? {}) as Json }
        await inOrder(database, () => database.transaction(async transaction => {
            for (const title of block) {
                const media = found.get(title.malId)
                let anilistId: number | null = null
                if (media) {
                    const { tags: mediaTags, ...content } = media
                    anilistId = media.id as number
                    tags[String(anilistId)] = Array.isArray(mediaTags) ? mediaTags.map(tag => (tag as Json)?.name).filter(name => typeof name === "string") : []
                    await transaction.insert(anilistMedia).values({ anilistId, kind, content, changedAt: now })
                        .onConflictDoUpdate({ target: anilistMedia.anilistId, set: { kind, content, changedAt: now } })
                }
                const row = { anilistId, title: title.title ?? null, total: title.total ?? null, totalVolumes: title.totalVolumes ?? null, checkedAt: now }
                await transaction.insert(malIds).values({ malId: title.malId, kind, ...row })
                    .onConflictDoUpdate({ target: [malIds.malId, malIds.kind], set: row })
            }
        }))
        await keepAnswer(database, malTagsQuestion(kind), tags, now)
        done += block.length
    }
    return { done, failed: false }
}

/** MAL's number of an AniList title (for the changes sent to MAL): from `mal_ids`, else from the kept title's idMal */
export async function malIdOf(environment: Pick<CoreEnvironment, "database">, anilistId: number, kind: ListKind): Promise<number | null> {
    const database = await environment.database()
    const rows = await inOrder(database, () => database.select({ malId: malIds.malId }).from(malIds)
        .where(and(eq(malIds.anilistId, anilistId), eq(malIds.kind, kind))))
    if (rows[0]) return rows[0].malId
    const media = await inOrder(database, () => database.select({ content: anilistMedia.content }).from(anilistMedia).where(eq(anilistMedia.anilistId, anilistId)))
    return idMalOf(media[0]?.content)
}

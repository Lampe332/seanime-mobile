// geschrieben nach: dem Auftrag „Folgen starten deutlich schneller“ (Folgenliste über den App-Neustart behalten) und dem Bestand (streams/onlinestream.ts, Tabelle `server_answers` in database/schema.ts); kein Server-Quelltext

import { desc, eq, inArray, like } from "drizzle-orm"
import { type CoreDatabase, inOrder } from "../database/database"
import { serverAnswers } from "../database/schema"
import { isRecord, type Json } from "../values"

/*
 * The providers' episode lists over an app restart. They lie beside the last answers of the app's start: a table that
 * goes neither into the backup nor to the account. One row per provider, anime and sub/dub; whether it still counts is
 * decided by its reader (onlinestream.ts storedOf).
 */

const PREFIX = "online-episodes|"
/** How many lists stay; the ones written longest ago go */
export const STORED_LISTS = 40

export type StoredEpisodes = {
    /** the extension's version and settings the list was made with */
    stamp: string
    /** the entry the user had chosen by hand then, or null */
    mapping: string | null
    /** the provider's entry for the anime, and since when it is known */
    entry: string
    entryAt: number
    /** as the provider gave them */
    episodes: Json[]
    /** the last answer for the page */
    list?: { episodes: Json[], media: Json }
}

type Database = () => Promise<CoreDatabase>
type Key = { provider: string, mediaId: number, dub: boolean }

let known: Database | null = null
/** Writes and deletes, one after the other; a reader waits for those before it */
let line: Promise<unknown> = Promise.resolve()
/** What was forgotten before any database was open (undefined = all) */
let owed: (number | undefined)[] = []
let forgotten = 0

const questionOf = ({ provider, mediaId, dub }: Key) => `${PREFIX}${dub ? "dub" : "sub"}|${mediaId}|${provider}`

function queue(work: () => Promise<unknown>): Promise<void> {
    const done = line.then(work).then(() => undefined, () => undefined)
    line = done
    return done
}

async function remove(database: Database, mediaId: number | undefined): Promise<void> {
    const opened = await database()
    await inOrder(opened, () => opened.delete(serverAnswers).where(like(serverAnswers.question, `${PREFIX}${mediaId === undefined ? "" : `%|${mediaId}|`}%`)))
}

function remember(database: Database): void {
    known = database
    for (const mediaId of owed.splice(0)) void queue(() => remove(database, mediaId))
}

/** Counts the times something was forgotten: a list whose making began before that is not written any more */
export function storeMark(): number {
    return forgotten
}

/** Forgets the lists of one anime, or all; done once the promise is */
export function forgetStoredEpisodes(mediaId?: number): Promise<void> {
    forgotten++
    const database = known
    if (database) return queue(() => remove(database, mediaId))
    owed.push(mediaId)
    return Promise.resolve()
}

export async function readStoredEpisodes(database: Database, key: Key): Promise<(StoredEpisodes & { writtenAt: number }) | null> {
    remember(database)
    await line
    const opened = await database()
    const row = (await opened.select().from(serverAnswers).where(eq(serverAnswers.question, questionOf(key))))[0]
    const answer = row?.answer
    return isRecord(answer) && Array.isArray(answer.episodes) && typeof answer.entry === "string"
        ? { ...answer as unknown as StoredEpisodes, writtenAt: row!.changedAt } : null
}

export function writeStoredEpisodes(database: Database, key: Key, answer: StoredEpisodes, now: number, mark: number): Promise<void> {
    remember(database)
    return queue(async () => {
        if (mark !== forgotten) return
        const opened = await database()
        const row = { answer, changedAt: now }
        await inOrder(opened, () => opened.insert(serverAnswers).values({ question: questionOf(key), ...row }).onConflictDoUpdate({ target: serverAnswers.question, set: row }))
        const old = await opened.select({ question: serverAnswers.question }).from(serverAnswers)
            .where(like(serverAnswers.question, `${PREFIX}%`)).orderBy(desc(serverAnswers.changedAt)).limit(1000).offset(STORED_LISTS)
        if (old.length) await inOrder(opened, () => opened.delete(serverAnswers).where(inArray(serverAnswers.question, old.map(item => item.question))))
    })
}

/** The provider whose list was written last, when that is no longer ago than `within` */
export async function lastStoredProvider(database: Database, now: number, within: number): Promise<string | null> {
    remember(database)
    await line
    const opened = await database()
    const last = (await opened.select({ question: serverAnswers.question, changedAt: serverAnswers.changedAt }).from(serverAnswers)
        .where(like(serverAnswers.question, `${PREFIX}%`)).orderBy(desc(serverAnswers.changedAt)).limit(1))[0]
    return last && now - last.changedAt <= within ? last.question.slice(PREFIX.length).split("|").slice(2).join("|") : null
}

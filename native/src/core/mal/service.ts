// geschrieben nach: Bauplan MAL Teil A (Stück S3: Listen-Dienst wechseln, lokale Listen schützen), Muster core/anilist/auth.ts (login: keepLocalListsAside, forgetLists mit behaltenen Fragen) und core/anilist/changes.ts (LOCAL_LISTS_QUESTION)

import { count, inArray, like, notLike } from "drizzle-orm"
import { forgetLists } from "../anilist/auth"
import { LOCAL_LISTS_QUESTION, sendWaitingChanges, withoutAnilistAccount } from "../anilist/changes"
import { type ListCollection, type ListKind, keepAnswer, keepCollection, storedAnswer, storedCollection } from "../anilist/store"
import { inOrder } from "../database/database"
import { anilistAnswers, anilistChanges } from "../database/schema"
import { CoreError } from "../errors"
import { emitCoreEvent } from "../events"
import type { CoreEnvironment } from "../registry"
import type { ListService } from "./auth"
import { writeMalState } from "./client"
import { listServiceOf } from "./lists"

/*
 * Switching the list service. The lists of the service left are forgotten (the new one's are read), with one exception:
 * the local account's lists (no AniList account) exist only on this device. They are put aside before MAL's lists come
 * in and put back when AniList is the list service again, as AniList's sign-in does with them (anilist/auth.ts).
 */

const KINDS: ListKind[] = ["ANIME", "MANGA"]
/** The local account's lists while MAL is the list service */
export const MAL_ASIDE_QUESTION = (kind: ListKind) => `mal-switch-local-lists:${kind}`
/** The answers no switch or MAL account change forgets */
export const KEPT_ON_SWITCH = KINDS.flatMap(kind => [MAL_ASIDE_QUESTION(kind), LOCAL_LISTS_QUESTION(kind)])

/** The changes waiting for a service: MAL's rows are `mal:<name>`, all others AniList's */
export const waitingOf = (service: ListService) => service === "mal" ? like(anilistChanges.account, "mal:%") : notLike(anilistChanges.account, "mal:%")

async function waitingCount(environment: CoreEnvironment, service: ListService): Promise<number> {
    const database = await environment.database()
    const [waiting] = await inOrder(database, () => database.select({ n: count() }).from(anilistChanges).where(waitingOf(service)))
    return waiting?.n ?? 0
}

/**
 * Makes `service` the list service. What waits for AniList is sent first; what still waits afterwards is 409 `{ waiting }`
 * unless `discardWaiting`. The lists are told again (events) at the end.
 */
export async function switchListService(environment: CoreEnvironment, service: ListService, options: { discardWaiting?: boolean } = {}): Promise<void> {
    const from = await listServiceOf(environment)
    if (from === service) return
    const local = from === "anilist" && await withoutAnilistAccount(environment)
    // MAL's changes are sent by S4's sender; AniList's sender would drop them as another account's
    if (from === "anilist" && !local) await sendWaitingChanges(environment).catch(() => undefined)
    const n = await waitingCount(environment, from)
    if (n > 0 && !options.discardWaiting) throw new CoreError(`${n} changes are not sent yet`, 409, { waiting: n })
    const database = await environment.database()
    if (n > 0) await inOrder(database, () => database.delete(anilistChanges).where(waitingOf(from)))

    const now = environment.now()
    if (local) {
        for (const kind of KINDS) {
            const lists = await storedCollection(database, kind)
            if (lists) await keepAnswer(database, MAL_ASIDE_QUESTION(kind), lists, now)
        }
    }
    await forgetLists(environment, KEPT_ON_SWITCH)
    if (service === "anilist") {
        for (const kind of KINDS) {
            const aside = await storedAnswer(database, MAL_ASIDE_QUESTION(kind)) as ListCollection | null
            if (aside?.MediaListCollection) await keepCollection(database, kind, aside, now)
        }
        await inOrder(database, () => database.delete(anilistAnswers).where(inArray(anilistAnswers.question, KINDS.map(MAL_ASIDE_QUESTION))))
    }
    await writeMalState(environment, { listService: service })
    console.log(`[Core] info mal: the list service is ${service}`)
    emitCoreEvent("refreshed-anilist-anime-collection", null)
    emitCoreEvent("refreshed-anilist-manga-collection", null)
}


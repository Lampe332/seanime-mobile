// geschrieben nach: Aufzeichnung api-anilist-schreibend vom 13.11.2026 (scratch-App mit Test-Konto: Anfragen, Antwort „true“, Fehlertexte „missing parameters“ und „list entry not found“, AniLists Prüf-Texte, welcher Status nach einem Fortschritt steht, welche Ereignisse der Server danach sendet), App-Code src/api/hooks (anilist, anime_entries, manga: Adressen und Anfrage-Formen) und src/main/_listeners (was die Oberfläche auf die Ereignisse hin neu liest), der öffentlichen AniList-Doku (SaveMediaListEntry, DeleteMediaListEntry, Media.mediaListEntry, FuzzyDateInput) und Plan „Eigener Kern" Stufe 2b (Warteschlange, Konflikt-Regeln); kein Server-Quelltext

import { eq } from "drizzle-orm"
import { inOrder } from "../database/database"
import { anilistAnswers, watchPositions } from "../database/schema"
import { CoreError, errorText } from "../errors"
import { emitCoreEvent } from "../events"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { INCOGNITO_ERROR, incognitoOn } from "../settings/incognito"
import { scrobbleMarked } from "../trackers/scrobble"
import { better, stateOf } from "../list-import/better"
import { sharedSignIn } from "./client"
import { type ListCollection, type ListKind, removeEntry, storedAnswer, storedEntry } from "./store"
import { setOwnProgress } from "../tvmaze/own-shows"
import { isTvmazeId } from "../tvmaze/tvmaze"
import { MalFailure } from "../mal/client"
import { NOT_ON_MAL } from "../mal/mapping"
import { firstNotOnMal, malNumberOf } from "../mal/send"
import { enqueue, forTitle, listTarget, LOCAL_LISTS_QUESTION, localCollection, NOT_LOGGED_IN, showEntry } from "./change-queue"
import { mayChange, retry, sendWaitingChanges, tellEveryone } from "./send-changes"
import { dateOf, entryAfter, type Fields, kindOf, localEntryDates, record, STATUSES, wholeNumber } from "./change-fields"

/*
 * Changing the user's AniList lists from the core (docs/EIGENER-KERN.md §4f): an entry's status, score, progress, dates
 * and rewatches, and removing an entry.
 *
 * Every change takes the same way. It is written into a queue in the core's database and shown in the core's own lists
 * at once; then the queue is sent. With AniList reachable that happens within the same request, and the lists take
 * what AniList answers. Without AniList the change waits, the app goes on with the lists as changed, and the queue is
 * sent later: before the lists are read again, with the next change, or by a timer.
 *
 * The rules when changes meet:
 * - One row per title. A later change of the same title is merged into its row, field by field, the later value wins;
 *   the row keeps its place in the order.
 * - Rows are sent in the order they were made, the user's own changes before what an import or the upload of the local
 *   lists brought (`offer`). The first one AniList cannot be asked for stops the run.
 * - An offer never makes an entry worse: it is held against the service's entry when it is sent, and only what is
 *   better there is set (list-import/better.ts). Offers use at most BACKLOG_A_MINUTE of AniList's 30 requests a minute,
 *   so that an episode just watched still gets through.
 * - A run that stopped at the rate limit goes on when the limit lets it; only failures make the pause longer.
 * - Removing after changing leaves the removal only. Changing after removing sends the removal first, then the change,
 *   so nothing of the old entry stays.
 * - Progress never shrinks by accident. A change that waited is held against AniList's entry first: when AniList is
 *   further than the change and not where the change started from (watched on another device meanwhile), the progress
 *   is not sent, nor a status that only followed from it. A change sent at once is the user's wish as it is, as with
 *   the server (recorded: marking episode 2 of an entry at 7 sets 2).
 * - What the app writes by itself (`auto`) is always held against AniList's entry, also when it is sent at once: this
 *   device's list may be hours old. With AniList as far or further nothing is written and the list takes AniList's entry.
 * - AniList refuses a change (a status of 400 to 499, but not 429, 401 or 403): the change is dropped, the entry is read
 *   again from AniList and the user is told. A 403 mostly means AniList or its protection turns everything away for a
 *   while: the change stays like with a 5xx; only one that is still refused after a day, while AniList answers for the
 *   same title otherwise, is dropped. AniList cannot be asked (network, 5xx, rate limit): the change stays and is tried
 *   again. AniList turns the sign-in away (401, an expired or revoked token, client.ts): the change stays, nothing is
 *   retried by the timer, and the app offers to sign in again (anilist-sync.tsx); the new sign-in sends the queue.
 * - A change belongs to the account it was made with. Signed in as someone else, it is dropped, never sent.
 * - A change made while its row is being sent is not lost: the row is taken out only when it still holds what was sent,
 *   otherwise it stays, stays shown and goes out in the next run.
 * - Changes of one title are written one after the other (`forTitle`): each one sees the row and the entry the one
 *   before left, so two made at the same moment (the edit sheet's entry and its rewatches) both stay.
 * - Without an AniList account (the local account: no name, no token) a change is the app's own: it is written into the
 *   core's lists and nothing is queued, since there is nobody to send it to.
 * - While MyAnimeList is the list service (mal/service.ts) the same queue sends to MAL (mal/send.ts) under the same
 *   rules; its rows carry the account `mal:<name>`. A row waits for the service it was made for and is sent only while
 *   that service is the list service; AniList is never changed then (client.ts, ANILIST_LOCKED).
 */

/** Recorded: DELETE without `mediaId` or `type` */
const MISSING_PARAMETERS = "missing parameters"
/** Recorded: DELETE for a title that is not in the lists */
const ENTRY_NOT_FOUND = "list entry not found"

/** Told to the user when a change could not be sent now */
export const KEPT_FOR_LATER = "AniList cannot be reached. The change is kept on this device and sent later."
export const MAL_KEPT_FOR_LATER = "MyAnimeList cannot be reached. The change is kept on this device and sent later."

/**
 * POST /api/v1/local/sync-simulated-to-anilist: every entry of the local lists put aside at sign-in goes into the queue
 * as an offer to the signed-in account (status, score, progress, rewatches, dates) and the queue is sent. What AniList
 * cannot take now waits in the queue like any change; the lists put aside are then forgotten.
 */
export async function uploadLocalLists(_request: CoreRequest, environment: CoreEnvironment): Promise<boolean> {
    const target = await listTarget(environment)
    if (target.service !== "anilist") throw new CoreError(NOT_LOGGED_IN, 500)
    await mayChange(environment)
    const database = await environment.database()
    const kinds = new Set<ListKind>()
    for (const kind of ["ANIME", "MANGA"] as ListKind[]) {
        const kept = await storedAnswer(database, LOCAL_LISTS_QUESTION(kind)) as ListCollection | null
        for (const list of kept?.MediaListCollection?.lists ?? []) {
            for (const entry of list.entries ?? []) {
                const mediaId = record(entry.media).id
                if (!wholeNumber(mediaId)) continue
                const fields: Fields = {}
                if (typeof entry.status === "string" && STATUSES.includes(entry.status)) fields.status = entry.status
                if (typeof entry.score === "number") fields.score = entry.score
                if (wholeNumber(entry.progress)) fields.progress = entry.progress
                if (wholeNumber(entry.repeat)) fields.repeat = entry.repeat
                const startedAt = dateOf(entry.startedAt)
                if (startedAt) fields.startedAt = startedAt
                const completedAt = dateOf(entry.completedAt)
                if (completedAt) fields.completedAt = completedAt
                await enqueue(environment, kind, mediaId, "save", fields, false, target.account, { offer: true })
                kinds.add(kind)
            }
        }
    }
    if (kinds.size === 0) throw new CoreError("there are no local lists to upload", 400)
    await sendWaitingChanges(environment)
    for (const kind of kinds) await inOrder(database, () => database.delete(anilistAnswers).where(eq(anilistAnswers.question, LOCAL_LISTS_QUESTION(kind))))
    await tellEveryone(kinds)
    return true
}

/** The local account's change: into the core's lists only, nothing to send */
async function changeLocally(environment: CoreEnvironment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, imported: boolean): Promise<boolean> {
    const database = await environment.database()
    const now = environment.now()
    await localCollection(database, kind, now)
    await forTitle(database, kind, mediaId, async () => {
        if (action === "delete") return removeEntry(database, kind, mediaId)
        const current = await storedEntry(database, kind, mediaId)
        // the rewatch is through: AniList counts it itself, the local account here
        if (statusByProgress && current?.status === "REPEATING" && fields.status === "COMPLETED") fields = { ...fields, repeat: (Number(current.repeat) || 0) + 1 }
        // an import brings only the file's dates: hundreds of titles "completed today" would be wrong
        const dated = imported ? better(fields, current ? stateOf(current) : null) : localEntryDates(current, fields, now)
        if (current && Object.keys(dated).length === 0) return
        const shown = await showEntry(environment, database, kind, mediaId, entryAfter(current, mediaId, { fields: dated, statusByProgress }, now, !imported), current !== null, true)
        if (!shown) throw new CoreError("this title is not known on this device yet; open it once with a network", 500)
    })
    await tellEveryone(new Set([kind]))
    return true
}

/** How a change came: `auto` the app wrote it by itself (the player's progress), `imported` a list import brought it */
type ChangeWay = { auto?: boolean, imported?: boolean }

async function change(environment: CoreEnvironment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, auto = false): Promise<boolean> {
    await changeEntry(environment, kind, mediaId, action, fields, statusByProgress, { auto })
    return true
}

/**
 * "waiting" when the change stays in the queue for later. On MAL a title without a MAL number takes no change: the
 * user's own change is refused (422), the app's own is let go, with one word per title and start of the app. An
 * imported change fills in no dates and shows no "kept for later" (the import counts the waiting ones itself).
 */
async function changeEntry(environment: CoreEnvironment, kind: ListKind, mediaId: number, action: "save" | "delete", fields: Fields, statusByProgress: boolean, way: ChangeWay): Promise<"done" | "waiting"> {
    const { auto = false, imported = false } = way
    const target = await listTarget(environment)
    if (target.service === "local") {
        await changeLocally(environment, kind, mediaId, action, fields, statusByProgress, imported)
        return "done"
    }
    if (target.service === "anilist") await mayChange(environment)
    else {
        let malId: number | null | undefined
        try {
            malId = await malNumberOf(environment, mediaId, kind)
        }
        catch (error) {
            // AniList cannot say the number now: the change waits like any other
            if (!(error instanceof MalFailure)) throw error
        }
        if (malId === null) {
            if (!auto) throw new CoreError(NOT_ON_MAL, 422)
            if (firstNotOnMal(kind, mediaId)) emitCoreEvent("info-toast", NOT_ON_MAL)
            return "done"
        }
        // MAL fills in no dates by itself: the core does, as for the local account
        if (action === "save" && !imported) fields = localEntryDates(await storedEntry(await environment.database(), kind, mediaId), fields, environment.now())
    }
    const queued = await enqueue(environment, kind, mediaId, action, fields, statusByProgress, target.account, { auto, offer: imported })
    if (!queued) return "done"
    const { id, alone } = queued
    // the next try is planned already: a title more does not start one of its own
    if (imported && retry) return "waiting"
    const outcomes = await sendWaitingChanges(environment, alone ? id : null, !imported)
    const outcome = outcomes.get(id)
    if (typeof outcome === "object") throw new CoreError(outcome.refused, target.service === "mal" && outcome.refused === NOT_ON_MAL ? 422 : 500)
    // waiting for a new sign-in: the app's sync service says so, with a way to sign in (anilist-sync.tsx)
    const forSignIn = target.service === "mal" ? [...outcomes.values()].includes("signin") : sharedSignIn.rejected
    if (outcome === "kept" && !forSignIn && !imported) emitCoreEvent("info-toast", target.service === "mal" ? MAL_KEPT_FOR_LATER : KEPT_FOR_LATER)
    // no outcome: the run of another change of this title took it along
    return outcome === "sent" || outcome === undefined ? "done" : "waiting"
}

/**
 * POST /api/v1/anilist/list-entry: the entry as the app's sheet has it. Status, score, progress and both dates are
 * set; a date the request leaves out is taken away (recorded). Score and progress must be there, in AniList's words.
 */
export async function editListEntry(request: CoreRequest, environment: CoreEnvironment): Promise<boolean> {
    const body = record(request.body)
    const reasons: string[] = []
    if (!wholeNumber(body.score)) reasons.push("The score raw must be an integer.")
    if (!wholeNumber(body.progress)) reasons.push("The progress must be an integer.")
    if (!wholeNumber(body.mediaId) || body.mediaId <= 0) reasons.push("The selected media id is invalid.")
    if (body.status !== undefined && body.status !== null && !STATUSES.includes(body.status as string)) reasons.push("The selected status is invalid.")
    if (reasons.length > 0) throw new CoreError(reasons.join(" "), 500)
    const fields: Fields = {
        ...(typeof body.status === "string" ? { status: body.status } : {}),
        score: body.score as number,
        progress: body.progress as number,
        startedAt: dateOf(body.startedAt),
        completedAt: dateOf(body.completedAt),
    }
    return change(environment, kindOf(body.type), body.mediaId as number, "save", fields, false)
}

/** DELETE /api/v1/anilist/list-entry */
export async function deleteListEntry(request: CoreRequest, environment: CoreEnvironment): Promise<boolean> {
    const body = record(request.body)
    if (!wholeNumber(body.mediaId) || body.mediaId <= 0 || typeof body.type !== "string" || !body.type) throw new CoreError(MISSING_PARAMETERS, 500)
    const kind = kindOf(body.type)
    const database = await environment.database()
    const mediaId = body.mediaId
    if (!(await storedEntry(database, kind, mediaId))) throw new CoreError(ENTRY_NOT_FOUND, 500)
    await change(environment, kind, mediaId, "delete", {}, false)
    // its place would bring it back into Continue watching as an anime watched outside the lists (library/home.ts)
    if (kind === "ANIME") await inOrder(database, () => database.delete(watchPositions).where(eq(watchPositions.mediaId, mediaId)))
    return true
}

/**
 * POST /api/v1/library/anime-entry/update-progress and /api/v1/manga/update-progress: an episode or chapter was marked.
 * The progress is set to it, up or down. The status follows (recorded): the last one completes the entry, a rewatch
 * stays a rewatch, everything else becomes "current"; a title not in the lists gets an entry.
 * What the app writes by itself (`auto: true`: the player's 80 %, a playlist, the manga reader's auto progress) never
 * lowers the progress and never takes a completed entry back to "current"; only a mark the user sets may.
 * `raise: true`: the user said yes to saving the episode just watched (auto-progress-question.tsx). It only raises, like
 * the app's own, and counts as marked by hand for the tracking services.
 */
export function updateProgressOf(kind: ListKind) {
    return async (request: CoreRequest, environment: CoreEnvironment): Promise<boolean> => {
        const body = record(request.body)
        const progress = kind === "ANIME" ? body.episodeNumber : body.chapterNumber
        const total = kind === "ANIME" ? body.totalEpisodes : body.totalChapters
        // a title of TVmaze (negative id): its progress stays on the device, AniList is never asked (tvmaze/own-shows.ts)
        if (kind === "ANIME" && typeof body.mediaId === "number" && isTvmazeId(body.mediaId)) {
            if (!wholeNumber(progress) || progress < 0) throw new CoreError(MISSING_PARAMETERS, 500)
            if (body.auto === true && await incognitoOn(environment)) throw new CoreError(INCOGNITO_ERROR, 409)
            return setOwnProgress(environment, body.mediaId, progress, body.auto === true)
        }
        if (!wholeNumber(body.mediaId) || body.mediaId <= 0 || !wholeNumber(progress) || progress < 0) throw new CoreError(MISSING_PARAMETERS, 500)
        // incognito mode: only what the app writes by itself stops (`auto: true`: the player's 80 %, a playlist, the manga
        // reader's auto progress); a mark the user sets ("mark as watched", "+1", the list editor) goes through (settings/incognito.ts)
        if (body.auto === true && await incognitoOn(environment)) throw new CoreError(INCOGNITO_ERROR, 409)
        const current = await storedEntry(await environment.database(), kind, body.mediaId)
        const auto = body.auto === true || body.raise === true
        // the app's own update: nothing to do when the entry is there or further (a reader opened without the list's data)
        if (auto && current && progress <= (Number(current.progress) || 0)) return true
        const status = wholeNumber(total) && total > 0 && progress >= total ? "COMPLETED"
            : current?.status === "REPEATING" ? "REPEATING" : auto && current?.status === "COMPLETED" ? "COMPLETED" : "CURRENT"
        const done = await change(environment, kind, body.mediaId, "save", { status, progress }, true, auto)
        // an episode marked by hand as watched also goes to the tracking services when their switch says so (trackers/scrobble.ts)
        if (kind === "ANIME" && (!auto || body.raise === true) && progress > (Number(current?.progress) || 0)) {
            void scrobbleMarked(body.mediaId, progress, environment)
                .catch((error: unknown) => console.log(`[Core] info tracker: marked episode not queued: ${errorText(error)}`))
        }
        return done
    }
}

/**
 * What a list import brings for a title (list-import/apply.ts): only what is better than the entry there is set.
 * It takes the same way as every change: the active account's queue, or the core's lists for the local account.
 */
export function saveImportedEntry(environment: CoreEnvironment, kind: ListKind, mediaId: number, fields: Fields): Promise<"done" | "waiting"> {
    return changeEntry(environment, kind, mediaId, "save", fields, false, { imported: true })
}

/** POST /api/v1/library/anime-entry/update-repeat: how often the anime was watched again */
export async function updateRepeat(request: CoreRequest, environment: CoreEnvironment): Promise<boolean> {
    const body = record(request.body)
    if (!wholeNumber(body.mediaId) || body.mediaId <= 0 || !wholeNumber(body.repeat) || body.repeat < 0) throw new CoreError(MISSING_PARAMETERS, 500)
    return change(environment, "ANIME", body.mediaId, "save", { repeat: body.repeat }, false)
}

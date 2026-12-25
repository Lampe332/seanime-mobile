// geschrieben nach: App-Code anilist-login-mobile.tsx und settings-app.tsx (Anmelden mit dem Token aus AniLists Anmeldeseite, Abmelden), auth.hooks.ts (die Antwort ist der Status), Aufzeichnung api vom 13.11.2026 (STATUS.GetStatus: Felder von user.viewer), öffentliche AniList-Doku (Viewer) und docs/EIGENER-KERN.md §4c/§4p; kein Server-Quelltext

import { eq, notInArray } from "drizzle-orm"
import { type CoreDatabase, inOrder } from "../database/database"
import { account, anilistAnswers, anilistChanges, anilistListEntries } from "../database/schema"
import { CoreError } from "../errors"
import { ACCOUNT_TOKEN_SECRET } from "../move/move"
import type { CoreEnvironment, CoreRequest } from "../registry"
import { startStatus } from "../start/start"
import { LOCAL_LISTS_QUESTION, keepLocalListsAside } from "./change-queue"
import { sendWaitingChanges } from "./send-changes"
import { askAnilist, clientFor, viewerIdOf } from "./client"
import { listsChanged } from "./store"
import type { Json } from "../values"

/*
 * Signing in and out of AniList (area `anilist`, docs/EIGENER-KERN.md §4p). The token goes to the device's
 * secured storage as in the move (§4c), the user's name and viewer to the core's `account` row. The server still does
 * the work of the areas that are off, so it is told as well while it listens (its failure does not stop the core). A
 * change of account forgets the kept lists of the old one. The throw-away app (`onlyAccount`) signs in its test account
 * only. Both answer the status (start/start.ts).
 */

const LOGIN_VIEWER = "query LoginViewer { Viewer { id name avatar { large medium } isBlocked options { displayAdultContent airingNotifications profileColor } } }"
export const OTHER_ACCOUNT_REFUSED = "this app may only sign in its test account on AniList"

function tokenOf(body: unknown): string {
    const token = typeof body === "object" && body !== null ? (body as Json).token : undefined
    if (typeof token !== "string" || token.trim() === "") throw new CoreError("missing token", 400)
    return token.trim()
}

function bothListsChanged(database: CoreDatabase): void {
    listsChanged(database, "ANIME")
    listsChanged(database, "MANGA")
}

/** The kept lists and answers gone, but for the questions named in `keep` */
export async function forgetLists(environment: CoreEnvironment, keep: string[] = []) {
    const database = await environment.database()
    await inOrder(database, async () => {
        // lists of the account before that are still being read are not kept any more
        bothListsChanged(database)
        await database.delete(anilistListEntries)
        await database.delete(anilistAnswers).where(keep.length > 0 ? notInArray(anilistAnswers.question, keep) : undefined)
    })
}

/** POST /api/v1/auth/login: `{ token }` */
export async function login(request: CoreRequest, environment: CoreEnvironment): Promise<unknown> {
    const token = tokenOf(request.body)
    if (!environment.keepSecret) throw new CoreError("the secured storage is not available here")
    const viewer = (await askAnilist(clientFor({ ...environment, secret: async () => token }), LOGIN_VIEWER, {})).Viewer as Json | null | undefined
    if (typeof viewer?.id !== "number" || typeof viewer.name !== "string") throw new CoreError("not logged in to AniList", 401)
    const only = environment.onlyAccount?.() ?? null
    if (only !== null && viewer.id !== only) throw new CoreError(OTHER_ACCOUNT_REFUSED, 403)
    const database = await environment.database()
    const [before] = await inOrder(database, () => database.select({ username: account.username, viewer: account.viewer }).from(account).where(eq(account.id, 1)))
    const now = environment.now()
    const idBefore = viewerIdOf(before?.viewer)
    // known by the id: the name can change on AniList
    const sameAccount = before !== undefined && (idBefore === null ? before.username === viewer.name : idBefore === viewer.id)
    if (before && !sameAccount) await forgetLists(environment)
    // from the local account: its lists are put aside for "Upload local lists", then forgotten, so that the next read
    // (the home screen's too, home.ts `listEntries`) asks AniList instead of giving the local account's (empty) lists
    else if (!before) {
        await keepLocalListsAside(environment)
        await forgetLists(environment, [LOCAL_LISTS_QUESTION("ANIME"), LOCAL_LISTS_QUESTION("MANGA")])
    }
    // the id stays in the viewer: the app's saved accounts know an account by it (lib/anilist/anilist-accounts.ts)
    const shown = JSON.stringify(viewer)
    await inOrder(database, async () => {
        await database.insert(account).values({ id: 1, username: viewer.name as string, viewer: shown, createdAt: now, changedAt: now })
            .onConflictDoUpdate({ target: account.id, set: { username: viewer.name as string, viewer: shown, changedAt: now } })
        // the waiting changes name their account: they go on under its new name
        if (before && sameAccount && before.username !== viewer.name) {
            await database.update(anilistChanges).set({ account: viewer.name as string }).where(eq(anilistChanges.account, before.username))
        }
    })
    await environment.keepSecret(ACCOUNT_TOKEN_SECRET, token)
    // nor those asked for with the token before
    bothListsChanged(database)
    // signed in again after AniList turned the old token away: the changes that waited for it go out now (changes.ts)
    const send = () => sendWaitingChanges(environment).catch(() => undefined)
    void (environment.unasked ? environment.unasked("sending the changes that waited", send) : send())
    return startStatus(environment)
}

/** POST /api/v1/auth/logout */
export async function logout(_request: CoreRequest, environment: CoreEnvironment): Promise<unknown> {
    if (!environment.keepSecret) throw new CoreError("the secured storage is not available here")
    const database = await environment.database()
    await inOrder(database, () => database.delete(account))
    await forgetLists(environment)
    await environment.keepSecret(ACCOUNT_TOKEN_SECRET, null)
    bothListsChanged(database)
    return startStatus(environment)
}

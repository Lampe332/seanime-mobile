import { coreSendWaitingChanges, coreWaitingForAnilistAccount } from "@/api/client/core-switch"
import { toast } from "@/components/ui/toast/toast-store"
import { ACCOUNT_TOKEN_SECRET } from "@/core/move/move"
import { type AnilistIdentity, changesHoldingAccountChange, createAnilistAccounts } from "@/lib/anilist/anilist-accounts"
import type { Translate } from "@/lib/language/app-language"
import { localStore } from "@/lib/storage"
import * as SecureStore from "expo-secure-store"
import { atom } from "jotai"

/** The app's saved AniList accounts: the same secured storage and options as the core's token (core-move.ts) */
export const anilistAccounts = createAnilistAccounts(
    {
        read: name => SecureStore.getItemAsync(name),
        write: (name, value) => SecureStore.setItemAsync(name, value),
        forget: name => SecureStore.deleteItemAsync(name),
    },
    localStore,
)

/** The account sheet (AnilistAccountsSheet, mounted once in the main layout) */
export const anilistAccountsOpenAtom = atom(false)

type Viewer = { id?: number, name?: string, avatar?: { large?: string, medium?: string } | null } | null | undefined

/** The viewer as a saved account; null without a name */
export function identityOf(viewer: Viewer): AnilistIdentity | null {
    if (!viewer?.name) return null
    return { id: typeof viewer.id === "number" ? viewer.id : undefined, name: viewer.name, avatar: viewer.avatar?.medium || viewer.avatar?.large || null }
}

const VIEWER_QUERY = "query { Viewer { id name avatar { large medium } } }"

/** AniList's Viewer for exactly this token (a read, nothing changes on AniList); null when AniList does not answer with one */
export async function fetchAnilistViewer(token: string, fetcher: typeof fetch = fetch): Promise<AnilistIdentity | null> {
    try {
        const response = await fetcher("https://graphql.anilist.co", {
            method: "POST",
            headers: { "Content-Type": "application/json", "Accept": "application/json", "Authorization": `Bearer ${token}` },
            body: JSON.stringify({ query: VIEWER_QUERY }),
        })
        if (!response.ok) return null
        const body = await response.json() as { data?: { Viewer?: Viewer } }
        return identityOf(body?.data?.Viewer)
    } catch {
        return null
    }
}

/**
 * After a sign-in with the login sheet: the account is saved for switching, under the viewer of the NEW token. The
 * core's login answer already carries it (core/anilist/auth.ts asks AniList with that token); without an id there the
 * viewer is asked for again with the token, never taken from the app's older status.
 */
export async function rememberAnilistAccount(viewer: Viewer, token: string, fetcher?: typeof fetch) {
    let identity = identityOf(viewer)
    if (!identity || identity.id === undefined) identity = (await fetchAnilistViewer(token, fetcher)) ?? identity
    if (!identity) return
    await anilistAccounts.save(identity, token).catch(() => undefined)
}

/**
 * The signed-in account (the status's viewer, kept by the core's login for its token): a saved one gets its name and
 * avatar corrected and its id; one signed in before 4.6.0 (or elsewhere) is saved with the core's own token, under the
 * viewer AniList gives for that token (the status may still be the one before a login that is under way).
 */
export async function adoptSignedInAccount(viewer: Viewer, fetcher?: typeof fetch) {
    const identity = identityOf(viewer)
    if (!identity) return anilistAccounts.follow(null)
    if (!(await anilistAccounts.identify(identity).catch(() => false))) {
        const token = await SecureStore.getItemAsync(ACCOUNT_TOKEN_SECRET).catch(() => null)
        const fresh = token ? await fetchAnilistViewer(token, fetcher) : null
        if (token && fresh) await anilistAccounts.save(fresh, token).catch(() => undefined)
    }
    anilistAccounts.follow(identity)
}

/**
 * Before another AniList account signs in (switch, "Add another account", the PIN sign-in): false, with a toast, while
 * changes of the active account still wait for AniList; the core would drop them in the other account (changes.ts).
 */
export async function otherAccountMaySignIn(active: AnilistIdentity | null, t: Translate): Promise<boolean> {
    const waiting = await changesHoldingAccountChange(active, { send: coreSendWaitingChanges, waiting: coreWaitingForAnilistAccount })
    if (waiting === 0 || !active) return true
    toast.error(t(`${waiting} changes of ${active.name} are still waiting for AniList`, `${waiting} Änderungen von ${active.name} warten noch auf AniList`), {
        description: t("AniList is not reachable right now. They would be lost in another account, so switch once they are sent.",
            "AniList ist gerade nicht erreichbar. Beim Wechsel in ein anderes Konto gingen sie verloren. Wechsle, sobald sie gesendet sind."),
    })
    return false
}

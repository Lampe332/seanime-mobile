import { ACCOUNT_TOKEN_SECRET } from "@/core/move/move"
import { createAnilistAccounts } from "@/lib/anilist/anilist-accounts"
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

type Viewer = { name?: string, avatar?: { large?: string, medium?: string } | null } | null | undefined

const avatarOf = (viewer: Viewer) => viewer?.avatar?.medium || viewer?.avatar?.large || null

/** After a sign-in with the login sheet: the account is saved for switching */
export async function rememberAnilistAccount(viewer: Viewer, token: string) {
    if (!viewer?.name) return
    await anilistAccounts.save({ name: viewer.name, avatar: avatarOf(viewer) }, token).catch(() => undefined)
}

/** The account signed in before 4.6.0 (or elsewhere): saved with the core's own token, so it can be switched back to */
export async function adoptSignedInAccount(viewer: Viewer) {
    if (!viewer?.name) return anilistAccounts.follow(null)
    if (!anilistAccounts.has(viewer.name)) {
        const token = await SecureStore.getItemAsync(ACCOUNT_TOKEN_SECRET).catch(() => null)
        if (token) await rememberAnilistAccount(viewer, token)
    }
    anilistAccounts.follow(anilistAccounts.list().find(it => it.name.toLowerCase() === viewer.name!.toLowerCase())?.name ?? null)
}

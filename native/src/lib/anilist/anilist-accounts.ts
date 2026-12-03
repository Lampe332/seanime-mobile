/*
 * Saved AniList accounts (4.6.0, Nick): switch between several AniList accounts with one tap. Each account's token goes
 * to the device's secured storage under its own name (same store and options as the core's own token, core-move.ts);
 * only its name, avatar and "sign in again" mark go to the plain store. Signing out ends the active account only, the
 * saved ones stay until they are removed. Removing forgets the token.
 *
 * An account is known by its AniList viewer id; the name is only shown (it can change on AniList). Accounts saved before
 * the id was kept have none: they are matched by name until a fresh viewer gives their id, then their token moves to
 * the id's secret name. Name and avatar always follow the fresh viewer of the account's own token (`identify`).
 */

export type SavedAnilistAccount = { id?: number, name: string, avatar: string | null, needsSignIn?: boolean }

/** An account as AniList's Viewer gives it for a token */
export type AnilistIdentity = { id?: number, name: string, avatar: string | null }

export type SecretStore = {
    read: (name: string) => Promise<string | null>
    write: (name: string, value: string) => Promise<void>
    forget: (name: string) => Promise<void>
}

export type PlainStore = {
    getItem: (key: string) => string | null
    setItem: (key: string, value: string) => void
}

/** What the core's login answered for a saved token: the viewer it signed in, or why not */
export type SwitchLogin = (token: string) => Promise<AnilistIdentity | "invalid" | "failed">

export type SwitchResult = "ok" | "invalid" | "failed" | "missing"

export const ACCOUNTS_KEY = "sea-anilist-accounts"

/** `active`: the key of the active account (`keyOf`); before the id was kept it was the plain name */
type Stored = { accounts: SavedAnilistAccount[], active: string | null }

type Ref = { id?: number | null, name: string }

const validId = (id: unknown): id is number => typeof id === "number" && Number.isInteger(id) && id > 0

/** The secured storage takes letters, digits, ".", "-" and "_" only. With an id the name is not part of it. */
export function accountSecretName(account: Ref | string): string {
    const ref = typeof account === "string" ? { name: account } : account
    if (validId(ref.id)) return `seanime.anilist-account.id-${ref.id}`
    return `seanime.anilist-account.${ref.name.replace(/[^A-Za-z0-9._-]/g, "_").toLowerCase()}`
}

const keyOf = (ref: Ref) => (validId(ref.id) ? `id:${ref.id}` : `name:${ref.name.toLowerCase()}`)

/** Same account: by id when both have one, else by name (an account saved before the id was kept) */
export function sameAccount(a: Ref, b: Ref): boolean {
    if (validId(a.id) && validId(b.id)) return a.id === b.id
    return a.name.toLowerCase() === b.name.toLowerCase()
}

export function createAnilistAccounts(secrets: SecretStore, plain: PlainStore) {
    const read = (): Stored => {
        try {
            const raw = plain.getItem(ACCOUNTS_KEY)
            const parsed = raw ? JSON.parse(raw) as Partial<Stored> : {}
            const accounts = (Array.isArray(parsed.accounts) ? parsed.accounts : [])
                .filter((it): it is SavedAnilistAccount => !!it && typeof it.name === "string" && it.name !== "")
                .map(it => ({ ...it, id: validId(it.id) ? it.id : undefined, avatar: typeof it.avatar === "string" ? it.avatar : null }))
            let active = typeof parsed.active === "string" ? parsed.active : null
            // stored before the id was kept: the plain name
            if (active && !active.startsWith("id:") && !active.startsWith("name:")) {
                const found = accounts.find(it => sameAccount(it, { name: active! }))
                active = found ? keyOf(found) : null
            }
            return { accounts, active }
        } catch {
            return { accounts: [], active: null }
        }
    }
    const write = (stored: Stored) => plain.setItem(ACCOUNTS_KEY, JSON.stringify({
        accounts: stored.accounts.map(({ id, name, avatar, needsSignIn }) => ({ ...(validId(id) ? { id } : {}), name, avatar, ...(needsSignIn ? { needsSignIn } : {}) })),
        active: stored.active,
    }))
    const find = (ref: Ref) => read().accounts.find(it => sameAccount(it, ref))
    const mark = (ref: Ref, needsSignIn: boolean) => {
        const stored = read()
        write({ ...stored, accounts: stored.accounts.map(it => (sameAccount(it, ref) ? { ...it, needsSignIn: needsSignIn || undefined } : it)) })
    }

    /** The token moves to the account's new secret name (its id became known) */
    const moveSecret = async (from: string, to: string) => {
        if (from === to) return
        const token = await secrets.read(from)
        if (token) await secrets.write(to, token)
        await secrets.forget(from)
    }

    /**
     * The fresh viewer of `entry`'s token: id, name and avatar taken over, the token under the id. When the token
     * belongs to another saved account (saved wrong before), that account takes it and the wrong entry goes.
     */
    const takeOver = async (entry: SavedAnilistAccount, viewer: AnilistIdentity, token: string | null) => {
        const stored = read()
        const at = stored.accounts.findIndex(it => sameAccount(it, entry))
        const other = stored.accounts.findIndex((it, index) => index !== at && sameAccount(it, viewer))
        const fresh: SavedAnilistAccount = { id: validId(viewer.id) ? viewer.id : entry.id, name: viewer.name, avatar: viewer.avatar }
        if (other >= 0) {
            const otherSecret = accountSecretName(stored.accounts[other])
            if (token) {
                await secrets.write(accountSecretName(fresh), token)
                if (otherSecret !== accountSecretName(fresh)) await secrets.forget(otherSecret)
            } else await moveSecret(otherSecret, accountSecretName(fresh))
            if (accountSecretName(entry) !== accountSecretName(fresh) && accountSecretName(entry) !== otherSecret) await secrets.forget(accountSecretName(entry))
            const accounts = stored.accounts.map((it, index) => (index === other ? fresh : it)).filter((_, index) => index !== at)
            write({ accounts, active: keyOf(fresh) })
            return
        }
        if (token) await secrets.write(accountSecretName(fresh), token)
        else await moveSecret(accountSecretName(entry), accountSecretName(fresh))
        if (token && accountSecretName(entry) !== accountSecretName(fresh)) await secrets.forget(accountSecretName(entry))
        const accounts = at < 0 ? [...stored.accounts, fresh] : stored.accounts.map((it, index) => (index === at ? fresh : it))
        write({ accounts, active: keyOf(fresh) })
    }

    return {
        list: (): SavedAnilistAccount[] => read().accounts,
        /** The active account, or null */
        active: (): SavedAnilistAccount | null => {
            const stored = read()
            return stored.accounts.find(it => keyOf(it) === stored.active) ?? null
        },
        has: (ref: Ref) => !!find(ref),
        find,

        /** After a sign-in, with the viewer AniList gave for this token: the token to the secured storage, the rest to the plain store; the account is the active one */
        async save(viewer: AnilistIdentity, token: string) {
            const existing = find(viewer)
            await takeOver(existing ?? { id: viewer.id, name: viewer.name, avatar: viewer.avatar }, viewer, token)
        },

        /**
         * The signed-in account's fresh viewer (the core's status after its login): name and avatar corrected, an account
         * saved before the id was kept gets it. False when it is not saved.
         */
        async identify(viewer: AnilistIdentity): Promise<boolean> {
            const existing = find(viewer)
            if (!existing) return false
            await takeOver(existing, viewer, null)
            return true
        },

        /** Signs in with the saved token; a token AniList turns away keeps the account, marked "sign in again" */
        async switchTo(account: Ref, login: SwitchLogin): Promise<SwitchResult> {
            const entry = find(account)
            const token = await secrets.read(accountSecretName(entry ?? account))
            if (!token) {
                mark(account, true)
                return "missing"
            }
            const result = await login(token)
            if (result === "invalid") mark(account, true)
            if (typeof result === "string") return result
            await takeOver(entry ?? { id: account.id ?? undefined, name: account.name, avatar: null }, result, token)
            return "ok"
        },

        /** Signing out: no account is active, the saved ones stay */
        signOut() {
            write({ ...read(), active: null })
        },

        /** Marks the account "sign in again" (AniList turned its token away) */
        needsSignIn(ref: Ref) {
            mark(ref, true)
        },

        /** Removes the account and forgets its token */
        async remove(ref: Ref) {
            const entry = find(ref)
            await secrets.forget(accountSecretName(entry ?? ref))
            const stored = read()
            const removedActive = !!entry && keyOf(entry) === stored.active
            write({ accounts: stored.accounts.filter(it => !sameAccount(it, ref)), active: removedActive ? null : stored.active })
        },

        /** Follows the app's real state (signed in elsewhere, signed out by the settings row) */
        follow(ref: Ref | null) {
            const stored = read()
            const entry = ref ? stored.accounts.find(it => sameAccount(it, ref)) : undefined
            const active = entry ? keyOf(entry) : null
            if (stored.active !== active) write({ ...stored, active })
        },
    }
}

export type AnilistAccounts = ReturnType<typeof createAnilistAccounts>

/** The core's queue of AniList changes as an account change sees it (core-switch.ts) */
export type WaitingAnilistChanges = { send: () => Promise<void>, waiting: () => Promise<number> }

/**
 * Before another AniList account signs in (a switch, "Add another account", a new sign-in): the active account's changes
 * go out first, and what still waits for it is counted. More than 0 holds the change up: the core drops a change of
 * another AniList account (changes.ts), so they would be lost. No active account: nothing waits for one.
 */
export async function changesHoldingAccountChange(active: Ref | null, changes: WaitingAnilistChanges): Promise<number> {
    await changes.send().catch(() => undefined)
    return active ? await changes.waiting().catch(() => 0) : 0
}

/*
 * Saved AniList accounts (4.6.0, Nick): switch between several AniList accounts with one tap. Each account's token goes
 * to the device's secured storage under its own name (same store and options as the core's own token, core-move.ts);
 * only its name, avatar and "sign in again" mark go to the plain store. Signing out ends the active account only, the
 * saved ones stay until they are removed. Removing forgets the token.
 */

export type SavedAnilistAccount = { name: string, avatar: string | null, needsSignIn?: boolean }

export type SecretStore = {
    read: (name: string) => Promise<string | null>
    write: (name: string, value: string) => Promise<void>
    forget: (name: string) => Promise<void>
}

export type PlainStore = {
    getItem: (key: string) => string | null
    setItem: (key: string, value: string) => void
}

/** What the core's login answered for a saved token */
export type SwitchLogin = (token: string) => Promise<"ok" | "invalid" | "failed">

export type SwitchResult = "ok" | "invalid" | "failed" | "missing"

export const ACCOUNTS_KEY = "sea-anilist-accounts"

type Stored = { accounts: SavedAnilistAccount[], active: string | null }

/** The secured storage takes letters, digits, ".", "-" and "_" only */
export function accountSecretName(name: string): string {
    return `seanime.anilist-account.${name.replace(/[^A-Za-z0-9._-]/g, "_").toLowerCase()}`
}

const same = (a: string, b: string | null) => !!b && a.toLowerCase() === b.toLowerCase()

export function createAnilistAccounts(secrets: SecretStore, plain: PlainStore) {
    const read = (): Stored => {
        try {
            const raw = plain.getItem(ACCOUNTS_KEY)
            const parsed = raw ? JSON.parse(raw) as Partial<Stored> : {}
            return { accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [], active: parsed.active ?? null }
        } catch {
            return { accounts: [], active: null }
        }
    }
    const write = (stored: Stored) => plain.setItem(ACCOUNTS_KEY, JSON.stringify(stored))
    const mark = (name: string, needsSignIn: boolean) => {
        const stored = read()
        write({ ...stored, accounts: stored.accounts.map(it => (same(it.name, name) ? { ...it, needsSignIn: needsSignIn || undefined } : it)) })
    }

    return {
        list: (): SavedAnilistAccount[] => read().accounts,
        active: (): string | null => read().active,
        has: (name: string) => read().accounts.some(it => same(it.name, name)),

        /** After a sign-in: the token to the secured storage, the rest to the plain store; the account is the active one */
        async save(account: { name: string, avatar: string | null }, token: string) {
            await secrets.write(accountSecretName(account.name), token)
            const stored = read()
            const kept = stored.accounts.filter(it => !same(it.name, account.name))
            const at = stored.accounts.findIndex(it => same(it.name, account.name))
            const entry: SavedAnilistAccount = { name: account.name, avatar: account.avatar }
            kept.splice(at < 0 ? kept.length : at, 0, entry)
            write({ accounts: kept, active: account.name })
        },

        /** Signs in with the saved token; a token AniList turns away keeps the account, marked "sign in again" */
        async switchTo(name: string, login: SwitchLogin): Promise<SwitchResult> {
            const token = await secrets.read(accountSecretName(name))
            if (!token) {
                mark(name, true)
                return "missing"
            }
            const result = await login(token)
            if (result === "ok") {
                mark(name, false)
                write({ ...read(), active: read().accounts.find(it => same(it.name, name))?.name ?? name })
            } else if (result === "invalid") mark(name, true)
            return result
        },

        /** Signing out: no account is active, the saved ones stay */
        signOut() {
            write({ ...read(), active: null })
        },

        /** Removes the account and forgets its token */
        async remove(name: string) {
            await secrets.forget(accountSecretName(name))
            const stored = read()
            write({ accounts: stored.accounts.filter(it => !same(it.name, name)), active: same(name, stored.active) ? null : stored.active })
        },

        /** Follows the app's real state (signed in elsewhere, signed out by the settings row) */
        follow(active: string | null) {
            const stored = read()
            if (stored.active !== active) write({ ...stored, active })
        },
    }
}

export type AnilistAccounts = ReturnType<typeof createAnilistAccounts>

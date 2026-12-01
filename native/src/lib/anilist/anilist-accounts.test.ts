import { describe, expect, it } from "vitest"
import { ACCOUNTS_KEY, accountSecretName, createAnilistAccounts } from "./anilist-accounts"

function setup() {
    const secrets = new Map<string, string>()
    const plain = new Map<string, string>()
    const accounts = createAnilistAccounts(
        {
            read: async name => secrets.get(name) ?? null,
            write: async (name, value) => void secrets.set(name, value),
            forget: async name => void secrets.delete(name),
        },
        { getItem: key => plain.get(key) ?? null, setItem: (key, value) => void plain.set(key, value) },
    )
    return { accounts, secrets, plain }
}

describe("saved AniList accounts", () => {
    it("adds accounts, the last one is active, tokens only in the secured storage", async () => {
        const { accounts, secrets, plain } = setup()
        await accounts.save({ name: "Alice", avatar: "a.png" }, "token-alice")
        await accounts.save({ name: "Bob", avatar: null }, "token-bob")
        expect(accounts.list().map(it => it.name)).toEqual(["Alice", "Bob"])
        expect(accounts.active()).toBe("Bob")
        expect(secrets.get(accountSecretName("Alice"))).toBe("token-alice")
        const everythingPlain = [...plain.values()].join("\n")
        expect(everythingPlain).not.toContain("token-alice")
        expect(everythingPlain).not.toContain("token-bob")
        expect(plain.has(ACCOUNTS_KEY)).toBe(true)
    })

    it("saving the same account again replaces it in place", async () => {
        const { accounts, secrets } = setup()
        await accounts.save({ name: "Alice", avatar: null }, "old")
        await accounts.save({ name: "Bob", avatar: null }, "b")
        await accounts.save({ name: "alice", avatar: "new.png" }, "new")
        expect(accounts.list()).toEqual([{ name: "alice", avatar: "new.png" }, { name: "Bob", avatar: null }])
        expect(secrets.get(accountSecretName("Alice"))).toBe("new")
    })

    it("switches with the saved token", async () => {
        const { accounts } = setup()
        await accounts.save({ name: "Alice", avatar: null }, "token-alice")
        await accounts.save({ name: "Bob", avatar: null }, "token-bob")
        const used: string[] = []
        const result = await accounts.switchTo("Alice", async token => {
            used.push(token)
            return "ok"
        })
        expect(result).toBe("ok")
        expect(used).toEqual(["token-alice"])
        expect(accounts.active()).toBe("Alice")
    })

    it("a turned-away token keeps the account, marked to sign in again, and the active one stays", async () => {
        const { accounts } = setup()
        await accounts.save({ name: "Alice", avatar: null }, "expired")
        await accounts.save({ name: "Bob", avatar: null }, "token-bob")
        expect(await accounts.switchTo("Alice", async () => "invalid")).toBe("invalid")
        expect(accounts.active()).toBe("Bob")
        expect(accounts.list().find(it => it.name === "Alice")?.needsSignIn).toBe(true)
        // a network failure is not a reason to sign in again
        await accounts.save({ name: "Alice", avatar: null }, "fresh")
        expect(await accounts.switchTo("Alice", async () => "failed")).toBe("failed")
        expect(accounts.list().find(it => it.name === "Alice")?.needsSignIn).toBeUndefined()
    })

    it("a missing token is reported and marked", async () => {
        const { accounts, secrets } = setup()
        await accounts.save({ name: "Alice", avatar: null }, "a")
        secrets.clear()
        expect(await accounts.switchTo("Alice", async () => "ok")).toBe("missing")
        expect(accounts.list()[0].needsSignIn).toBe(true)
    })

    it("signing out keeps the other accounts and their tokens", async () => {
        const { accounts, secrets } = setup()
        await accounts.save({ name: "Alice", avatar: null }, "a")
        await accounts.save({ name: "Bob", avatar: null }, "b")
        accounts.signOut()
        expect(accounts.active()).toBeNull()
        expect(accounts.list().map(it => it.name)).toEqual(["Alice", "Bob"])
        expect(secrets.size).toBe(2)
    })

    it("removing forgets the token and only that account", async () => {
        const { accounts, secrets } = setup()
        await accounts.save({ name: "Alice", avatar: null }, "a")
        await accounts.save({ name: "Bob", avatar: null }, "b")
        await accounts.remove("Bob")
        expect(accounts.list().map(it => it.name)).toEqual(["Alice"])
        expect(accounts.active()).toBeNull()
        expect(secrets.has(accountSecretName("Bob"))).toBe(false)
        expect(secrets.get(accountSecretName("Alice"))).toBe("a")
    })

    it("secret names only use what the secured storage takes", () => {
        expect(accountSecretName("Ä b/c")).toMatch(/^[A-Za-z0-9._-]+$/)
    })
})

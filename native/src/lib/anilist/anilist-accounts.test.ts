import { describe, expect, it } from "vitest"
import { ACCOUNTS_KEY, accountSecretName, changesHoldingAccountChange, createAnilistAccounts } from "./anilist-accounts"

function setup(stored?: unknown) {
    const secrets = new Map<string, string>()
    const plain = new Map<string, string>()
    if (stored) plain.set(ACCOUNTS_KEY, JSON.stringify(stored))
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

const alice = { id: 1, name: "Alice", avatar: "alice.png" }
const bob = { id: 2, name: "Bob", avatar: "bob.png" }

describe("saved AniList accounts", () => {
    it("adds accounts, the last one is active, tokens only in the secured storage", async () => {
        const { accounts, secrets, plain } = setup()
        await accounts.save(alice, "token-alice")
        await accounts.save(bob, "token-bob")
        expect(accounts.list().map(it => it.name)).toEqual(["Alice", "Bob"])
        expect(accounts.active()?.name).toBe("Bob")
        expect(secrets.get(accountSecretName(alice))).toBe("token-alice")
        const everythingPlain = [...plain.values()].join("\n")
        expect(everythingPlain).not.toContain("token-alice")
        expect(everythingPlain).not.toContain("token-bob")
        expect(plain.has(ACCOUNTS_KEY)).toBe(true)
    })

    it("each account keeps its own avatar: a second sign-in does not take the first one's", async () => {
        const { accounts } = setup()
        await accounts.save(alice, "token-alice")
        await accounts.save(bob, "token-bob")
        expect(accounts.list()).toEqual([{ id: 1, name: "Alice", avatar: "alice.png" }, { id: 2, name: "Bob", avatar: "bob.png" }])
    })

    it("knows an account by its viewer id: a renamed account replaces itself in place", async () => {
        const { accounts, secrets } = setup()
        await accounts.save(alice, "old")
        await accounts.save(bob, "b")
        await accounts.save({ id: 1, name: "Alicia", avatar: "new.png" }, "new")
        expect(accounts.list()).toEqual([{ id: 1, name: "Alicia", avatar: "new.png" }, bob])
        expect(secrets.get(accountSecretName({ id: 1, name: "whatever" }))).toBe("new")
        // another account with the same name is still another account
        expect(accounts.has({ id: 3, name: "Bob" })).toBe(false)
    })

    it("switches with the saved token and takes over the fresh viewer's name and avatar", async () => {
        const { accounts } = setup()
        await accounts.save({ ...alice, avatar: "wrong.png" }, "token-alice")
        await accounts.save(bob, "token-bob")
        const used: string[] = []
        const result = await accounts.switchTo(alice, async token => {
            used.push(token)
            return alice
        })
        expect(result).toBe("ok")
        expect(used).toEqual(["token-alice"])
        expect(accounts.active()).toEqual(alice)
        expect(accounts.list()[0].avatar).toBe("alice.png")
    })

    it("heals an entry that was saved with another account's name or avatar", async () => {
        const { accounts } = setup()
        await accounts.save(alice, "token-alice")
        await accounts.save(bob, "token-bob")
        // what the status now says for the signed-in Bob corrects the saved entry
        expect(await accounts.identify({ id: 2, name: "Bob", avatar: "bob-new.png" })).toBe(true)
        expect(accounts.find({ id: 2, name: "Bob" })?.avatar).toBe("bob-new.png")
        expect(await accounts.identify({ id: 9, name: "Nobody", avatar: null })).toBe(false)
    })

    it("a token that turns out to be another saved account's moves to that account", async () => {
        const { accounts, secrets } = setup({ accounts: [{ name: "Lampe332", avatar: "332.png" }, { name: "Lampe2009", avatar: "332.png" }], active: "Lampe332" })
        secrets.set(accountSecretName("Lampe332"), "token-332")
        secrets.set(accountSecretName("Lampe2009"), "token-332")
        expect(await accounts.switchTo({ name: "Lampe2009" }, async () => ({ id: 332, name: "Lampe332", avatar: "332.png" }))).toBe("ok")
        expect(accounts.list()).toEqual([{ id: 332, name: "Lampe332", avatar: "332.png" }])
        expect(accounts.active()?.id).toBe(332)
        expect(secrets.get(accountSecretName({ id: 332, name: "" }))).toBe("token-332")
        expect(secrets.has(accountSecretName("Lampe2009"))).toBe(false)
    })

    it("moves accounts saved before the id was kept: by name, then under the id", async () => {
        const { accounts, secrets, plain } = setup({ accounts: [{ name: "Alice", avatar: "a.png" }, { name: "Bob", avatar: null }], active: "alice" })
        secrets.set(accountSecretName("Alice"), "token-alice")
        expect(accounts.active()?.name).toBe("Alice")
        expect(await accounts.identify(alice)).toBe(true)
        expect(accounts.list()[0]).toEqual(alice)
        expect(secrets.get(accountSecretName(alice))).toBe("token-alice")
        expect(secrets.has(accountSecretName("Alice"))).toBe(false)
        expect((JSON.parse(plain.get(ACCOUNTS_KEY)!) as { active: string }).active).toBe("id:1")
        // Bob has no id yet and still switches by name
        secrets.set(accountSecretName("Bob"), "token-bob")
        expect(await accounts.switchTo({ name: "Bob" }, async () => bob)).toBe("ok")
        expect(accounts.list()[1]).toEqual(bob)
        expect(secrets.get(accountSecretName(bob))).toBe("token-bob")
    })

    it("broken stored data does not break the list", () => {
        const { accounts } = setup({ accounts: [null, { avatar: "x" }, { name: "Alice", id: "7", avatar: 5 }], active: 3 })
        expect(accounts.list()).toEqual([{ id: undefined, name: "Alice", avatar: null }])
        expect(accounts.active()).toBeNull()
    })

    it("a turned-away token keeps the account, marked signed out, and the active one stays", async () => {
        const { accounts } = setup()
        await accounts.save(alice, "expired")
        await accounts.save(bob, "token-bob")
        expect(await accounts.switchTo(alice, async () => "invalid")).toBe("invalid")
        expect(accounts.active()?.name).toBe("Bob")
        expect(accounts.find(alice)?.needsSignIn).toBe(true)
        // signing in again clears the mark; a network failure is not a reason to sign in again
        await accounts.save(alice, "fresh")
        expect(await accounts.switchTo(alice, async () => "failed")).toBe("failed")
        expect(accounts.find(alice)?.needsSignIn).toBeUndefined()
    })

    it("a missing token is reported and marked", async () => {
        const { accounts, secrets } = setup()
        await accounts.save(alice, "a")
        secrets.clear()
        expect(await accounts.switchTo(alice, async () => alice)).toBe("missing")
        expect(accounts.list()[0].needsSignIn).toBe(true)
    })

    it("signing out keeps the other accounts and their tokens", async () => {
        const { accounts, secrets } = setup()
        await accounts.save(alice, "a")
        await accounts.save(bob, "b")
        accounts.signOut()
        expect(accounts.active()).toBeNull()
        expect(accounts.list().map(it => it.name)).toEqual(["Alice", "Bob"])
        expect(secrets.size).toBe(2)
    })

    it("removing forgets the token and only that account", async () => {
        const { accounts, secrets } = setup()
        await accounts.save(alice, "a")
        await accounts.save(bob, "b")
        await accounts.remove(bob)
        expect(accounts.list().map(it => it.name)).toEqual(["Alice"])
        expect(accounts.active()).toBeNull()
        expect(secrets.has(accountSecretName(bob))).toBe(false)
        expect(secrets.get(accountSecretName(alice))).toBe("a")
    })

    it("follows the app's signed-in account by id", async () => {
        const { accounts } = setup()
        await accounts.save(alice, "a")
        await accounts.save(bob, "b")
        accounts.follow({ id: 1, name: "renamed" })
        expect(accounts.active()?.id).toBe(1)
        accounts.follow(null)
        expect(accounts.active()).toBeNull()
    })

    it("secret names only use what the secured storage takes", () => {
        expect(accountSecretName("Ä b/c")).toMatch(/^[A-Za-z0-9._-]+$/)
        expect(accountSecretName({ id: 42, name: "Ä" })).toBe("seanime.anilist-account.id-42")
    })
})

describe("changes holding an account change", () => {
    const queue = (left: number, { sendFails = false, countFails = false } = {}) => {
        const steps: string[] = []
        let waiting = left + 2
        return {
            steps,
            changes: {
                send: async () => {
                    steps.push("send")
                    if (sendFails) throw new Error("offline")
                    waiting = left
                },
                waiting: async () => {
                    steps.push("count")
                    if (countFails) throw new Error("no database")
                    return waiting
                },
            },
        }
    }

    it("sends first and counts what still waits for the active account", async () => {
        const held = queue(3)
        expect(await changesHoldingAccountChange(alice, held.changes)).toBe(3)
        expect(held.steps).toEqual(["send", "count"])
        const clear = queue(0)
        expect(await changesHoldingAccountChange(alice, clear.changes)).toBe(0)
    })

    it("a failed send still counts; without an active account nothing waits", async () => {
        const offline = queue(1, { sendFails: true })
        expect(await changesHoldingAccountChange(alice, offline.changes)).toBe(3)
        const none = queue(5)
        expect(await changesHoldingAccountChange(null, none.changes)).toBe(0)
        expect(none.steps).toEqual(["send"])
        expect(await changesHoldingAccountChange(alice, queue(1, { countFails: true }).changes)).toBe(0)
    })
})

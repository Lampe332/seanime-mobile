// geschrieben nach: features/account/logic/account-service.ts (retryAccountLoad); die App-Schicht ist durch vi.fn ersetzt

import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { getDefaultStore } from "jotai"
import { describe, expect, it, vi } from "vitest"

const refreshAccount = vi.fn()
vi.mock("react-native", () => ({ AppState: { currentState: "active", addEventListener: () => ({ remove: () => undefined }) } }))
vi.mock("@/core", () => ({ onCoreEvent: () => () => undefined }))
vi.mock("@/core/library/library", () => ({ TITLES_REFRESHED: "library-titles-refreshed" }))
vi.mock("@/lib/backup/app-backup", () => ({ finishUnfinishedRestore: async () => false }))
vi.mock("@/lib/account/account-app", () => ({ refreshAccount: () => refreshAccount(), onAccountDataChange: () => undefined, startAccountClock: () => null }))

const { accountLoadFailedAtom, reloadAfterSync, retryAccountLoad } = await import("./account-service")

describe("reading the account at start", () => {
    it("a throwing secure storage is a failure the screen can show, and Try again clears it", async () => {
        const store = getDefaultStore()
        refreshAccount.mockRejectedValueOnce(new Error("SecureStore: keystore unavailable"))
        await expect(retryAccountLoad()).resolves.toBeUndefined()
        expect(store.get(accountLoadFailedAtom)).toBe(true)
        refreshAccount.mockResolvedValueOnce({ loaded: true })
        await retryAccountLoad()
        expect(store.get(accountLoadFailedAtom)).toBe(false)
    })
})

describe("reading again after a sync brought data (LB3)", () => {
    const ANILIST = ["ANILIST-get-raw-anime-collection", "MANGA-get-raw-anilist-manga-collection"]
    const OWN = ["ANIME-COLLECTION-get-library-collection", "PLAYLIST-get-playlists"]

    async function readAgain(before: unknown, after: unknown): Promise<string[]> {
        const client = new QueryClient()
        let user = before
        const read: string[] = []
        const ends = ["STATUS-get-status", ...ANILIST, ...OWN].map(key => new QueryObserver(client, {
            queryKey: [key], retry: false, staleTime: Infinity,
            queryFn: async () => (read.push(key), key === "STATUS-get-status" ? { user } : {}),
        }).subscribe(() => undefined))
        await vi.waitFor(() => expect(client.isFetching()).toBe(0))
        read.length = 0
        user = after
        await reloadAfterSync(client)
        await vi.waitFor(() => expect(client.isFetching()).toBe(0))
        ends.forEach(end => end())
        client.clear()
        return read.sort()
    }
    const user = (name: string, isSimulated = false) => ({ viewer: { name }, token: "", isSimulated })

    it("does not ask AniList with the same AniList account", async () => {
        expect(await readAgain(user("a"), user("a"))).toEqual([...OWN, "STATUS-get-status"].sort())
    })

    it("reads all after a change of the AniList account, and with the local lists", async () => {
        const all = [...ANILIST, ...OWN, "STATUS-get-status"].sort()
        expect(await readAgain(user("a"), user("b"))).toEqual(all)
        expect(await readAgain(user("local", true), user("a"))).toEqual(all)
        expect(await readAgain(user("local", true), user("local", true))).toEqual(all)
    })
})

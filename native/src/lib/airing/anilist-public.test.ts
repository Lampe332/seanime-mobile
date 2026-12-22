import { beforeEach, describe, expect, it, vi } from "vitest"

const core = vi.hoisted(() => ({ status: (): Promise<unknown> => Promise.reject(new Error("offline")) }))
vi.mock("@/api/client/requests", () => ({ buildSeaQuery: () => core.status() }))

import { forgetUser, knownUser, NoAniListUserError, rememberUser, resolveUser, serverUser } from "./anilist-public"

const signedIn = (name: string) => () => Promise.resolve({ user: { isSimulated: false, viewer: { name } } })
const signedOut = () => Promise.resolve({ user: { isSimulated: true, token: "", viewer: { name: "Guest" } } })
const unreadable = () => Promise.reject(new Error("offline"))

describe("the AniList user of the widget and the background checks", () => {
    beforeEach(() => forgetUser())

    it("is the core's one, and remembered", async () => {
        core.status = signedIn("mika")
        expect(await resolveUser()).toBe("mika")
        expect(knownUser()).toBe("mika")
    })

    it("stays the last known one while the status cannot be read", async () => {
        rememberUser("mika")
        core.status = unreadable
        expect(await serverUser()).toBeUndefined()
        expect(await resolveUser()).toBe("mika")
        core.status = () => Promise.resolve({})
        expect(await resolveUser()).toBe("mika")
        expect(knownUser()).toBe("mika")
    })

    it("is gone and forgotten after signing out", async () => {
        rememberUser("mika")
        core.status = signedOut
        expect(await serverUser()).toBeNull()
        await expect(resolveUser()).rejects.toThrow(NoAniListUserError)
        expect(knownUser()).toBeNull()
        // also when the status cannot be read later
        core.status = unreadable
        await expect(resolveUser()).rejects.toThrow(NoAniListUserError)
    })
})

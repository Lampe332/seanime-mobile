import type { MalStatus } from "@/api/hooks/mal.hooks"
import { coreMessageOf, discardText, listServiceChoosable, listServiceLocked, malFallback, malFinishFailureText, malLinkWithoutSignIn, malPageOf, malRedirectUri, malRowState, malStartFailureText, switchText, unmatchedLabel, waitingOf } from "@/features/settings/logic/settings-mal"
import { APP_VARIANT } from "@/lib/app-variant"
import { describe, expect, it } from "vitest"

const t = (en: string) => en
const de = (_en: string, german: string) => german
const status = (over: Partial<MalStatus> = {}): MalStatus => ({ ...malFallback(), available: true, ...over })
const coreFailure = (code: number, message: string, extra: object = {}) => Object.assign(new Error(message), { response: { status: code, data: { ...extra, error: message } } })

describe("the way back from MyAnimeList", () => {
    it("uses the build's own scheme", () => {
        expect(malRedirectUri()).toBe(`${APP_VARIANT.scheme}://auth/mal`)
        expect(malRedirectUri("seanime")).toBe("seanime://auth/mal")
        expect(malRedirectUri("seanime-native")).toBe("seanime-native://auth/mal")
    })
})

describe("the MyAnimeList row", () => {
    it("follows the core's status", () => {
        expect(malRowState(malFallback())).toBe("unavailable")
        expect(malRowState(status())).toBe("notConnected")
        expect(malRowState(status({ connected: true, username: "a" }))).toBe("connected")
        expect(malRowState(status({ signedOut: true }))).toBe("signedOut")
    })

    it("offers MyAnimeList's lists only once connected", () => {
        expect(listServiceChoosable(status(), "mal")).toBe(false)
        expect(listServiceChoosable(status(), "anilist")).toBe(true)
        expect(listServiceChoosable(status({ connected: true }), "mal")).toBe(true)
        expect(listServiceLocked(status())).toBe(true)
        expect(listServiceLocked(status({ connected: true }))).toBe(false)
        // signed out while MAL is chosen: the way back to AniList stays open
        expect(listServiceLocked(status({ signedOut: true, listService: "mal" }))).toBe(false)
    })
})

describe("switching the list service", () => {
    it("says which lists change and that the other stays", () => {
        expect(switchText(t, "mal")).toContain("Your AniList list stays as it is")
        expect(switchText(t, "anilist")).toContain("Your MyAnimeList list stays as it is")
    })

    it("reads the waiting changes of a 409 only", () => {
        expect(waitingOf(coreFailure(409, "3 changes are not sent yet", { waiting: 3 }))).toBe(3)
        expect(waitingOf(coreFailure(400, "Connect MyAnimeList first"))).toBeNull()
        expect(waitingOf(new Error("x"))).toBeNull()
        expect(waitingOf(null)).toBeNull()
    })

    it("asks before discarding, counted", () => {
        expect(discardText(t, 1)).toBe("1 change is not sent yet. Switch and discard it?")
        expect(discardText(t, 4)).toBe("4 changes are not sent yet. Switch and discard them?")
        expect(discardText(de, 4)).toBe("4 Änderungen sind noch nicht gesendet. Wechseln und verwerfen?")
        expect(unmatchedLabel(t, 2)).toBe("2 titles are not on AniList")
    })
})

describe("titles without AniList", () => {
    it("links each to its MyAnimeList page", () => {
        expect(malPageOf({ malId: 5114, kind: "ANIME" })).toBe("https://myanimelist.net/anime/5114")
        expect(malPageOf({ malId: 2, kind: "MANGA" })).toBe("https://myanimelist.net/manga/2")
    })
})

describe("failed sign-ins", () => {
    it("reads the core's sentence", () => {
        expect(coreMessageOf(coreFailure(400, "the answer of MyAnimeList has no code"))).toBe("the answer of MyAnimeList has no code")
        expect(coreMessageOf(new Error("plain"))).toBe("plain")
        expect(coreMessageOf(undefined)).toBe("")
    })

    it("tells a cancelled sign-in, a lost network and a link without sign-in apart", () => {
        expect(malFinishFailureText(de, coreFailure(400, "The sign-in on MyAnimeList was cancelled"))).toBe("Die Anmeldung bei MyAnimeList wurde abgebrochen.")
        expect(malFinishFailureText(t, coreFailure(502, "MyAnimeList could not be reached, please try again"))).toBe("MyAnimeList could not be reached. Try again.")
        const stray = coreFailure(400, "no sign-in to MyAnimeList was started")
        expect(malLinkWithoutSignIn(stray)).toBe(true)
        expect(malLinkWithoutSignIn(coreFailure(400, "MyAnimeList refused the sign-in"))).toBe(false)
        expect(malFinishFailureText(t, coreFailure(400, "MyAnimeList refused the sign-in"))).toBe("The sign-in to MyAnimeList failed. Connect again.")
    })

    it("says when the build has no MyAnimeList", () => {
        expect(malStartFailureText(t, coreFailure(503, "MyAnimeList is not available in this build"))).toBe("Not available in this version of the app")
        expect(malStartFailureText(t, coreFailure(400, "this way back into the app is not allowed for MyAnimeList"))).toBe("The sign-in could not be started. Try again.")
    })
})

import { beforeEach, describe, expect, it, vi } from "vitest"

const core = vi.hoisted(() => ({ status: (): Promise<unknown> => Promise.reject(new Error("offline")) }))
const planned = vi.hoisted(() => new Set<string>())
vi.mock("@/api/client/requests", () => ({ buildSeaQuery: () => core.status() }))
vi.mock("@/lib/updates/chapter-check", () => ({ checkChaptersInBackground: async () => undefined, isChapterNotifyEnabled: () => false }))
vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("expo-background-task", () => ({}))
vi.mock("expo-task-manager", () => ({}))
vi.mock("expo-notifications", () => ({
    AndroidImportance: { DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: "date" },
    getPermissionsAsync: async () => ({ granted: true }),
    setNotificationChannelAsync: async () => null,
    scheduleNotificationAsync: async ({ identifier }: { identifier: string }) => void planned.add(identifier),
    cancelScheduledNotificationAsync: async (identifier: string) => void planned.delete(identifier),
}))

import { checkAiring, forgetAiring } from "./airing-notifier"
import { knownUser } from "./anilist-public"

const signedIn = () => Promise.resolve({ user: { isSimulated: false, viewer: { name: "mika" } } })
const signedOut = () => Promise.resolve({ user: { isSimulated: true, token: "", viewer: { name: "Guest" } } })

/** AniList: the user's list with one episode that airs in a day; `held` delays its answers */
function anilistAnswers(held: Promise<void> = Promise.resolve()) {
    vi.stubGlobal("fetch", async (_address: string, init: { body: string }) => {
        await held
        const list = { MediaListCollection: { lists: [{ entries: [{ media: { id: 21, title: { userPreferred: "Test" }, nextAiringEpisode: { episode: 4, airingAt: Math.floor(Date.now() / 1000) + 86_400 } } }] }] } }
        return { ok: true, json: async () => ({ data: init.body.includes("MediaListCollection") ? list : { User: { id: 7 } } }) }
    })
}

describe("announcements after signing out", () => {
    beforeEach(async () => {
        await forgetAiring()
        planned.clear()
        anilistAnswers()
        core.status = signedIn
    })

    it("are cancelled by the next check, and stay while the status cannot be read", async () => {
        await checkAiring({ force: true })
        expect([...planned]).toEqual(["airing-21"])
        core.status = () => Promise.reject(new Error("offline"))
        await checkAiring({ force: true })
        expect([...planned]).toEqual(["airing-21"])
        core.status = signedOut
        await checkAiring({ force: true })
        expect([...planned]).toEqual([])
        expect(knownUser()).toBeNull()
    })

    it("are not planned by a check that was under way", async () => {
        let answer = () => {}
        anilistAnswers(new Promise(resolve => {
            answer = resolve
        }))
        const check = checkAiring({ force: true })
        await new Promise(resolve => setTimeout(resolve, 20))
        const forgotten = forgetAiring()
        answer()
        await Promise.all([check, forgotten])
        expect([...planned]).toEqual([])
        expect(knownUser()).toBeNull()
    })
})

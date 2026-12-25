import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { checkAiring, forgetAiring, setAiringEnabled } from "./airing-notifier"
import { knownUser } from "./anilist-public"

const core = vi.hoisted(() => ({ status: (): Promise<unknown> => Promise.reject(new Error("offline")) }))
const planned = vi.hoisted(() => new Set<string>())
const phone = vi.hoisted(() => ({ boot: null as { id: string, startedAt: number } | null, posted: [] as string[], dates: [] as number[], held: Promise.resolve() }))
vi.mock("./boot-time", () => ({ readBoot: () => phone.boot }))
vi.mock("@/api/client/requests", () => ({ buildSeaQuery: () => core.status() }))
vi.mock("@/lib/updates/chapter-check", () => ({ checkChaptersInBackground: async () => undefined, isChapterNotifyEnabled: () => false }))
vi.mock("react-native", () => ({ Platform: { OS: "android" } }))
vi.mock("expo-background-task", () => ({}))
vi.mock("expo-task-manager", () => ({}))
vi.mock("expo-notifications", () => ({
    AndroidImportance: { DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: "date" },
    getPermissionsAsync: async () => phone.held.then(() => ({ granted: true })),
    setNotificationChannelAsync: async () => null,
    scheduleNotificationAsync: async ({ identifier, content, trigger }: { identifier: string, content: { body: string }, trigger: { date?: number } }) => {
        if (trigger.date === undefined) return void phone.posted.push(content.body)
        phone.dates.push(trigger.date / 1000)
        planned.add(identifier)
    },
    getAllScheduledNotificationsAsync: async () => [...planned].map(identifier => ({ identifier })),
    cancelScheduledNotificationAsync: async (identifier: string) => void planned.delete(identifier),
}))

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

describe("announcements after turning them off", () => {
    it("are not planned by a check that was under way", async () => {
        await forgetAiring()
        planned.clear()
        anilistAnswers()
        core.status = signedIn
        let answer = () => {}
        phone.held = new Promise(resolve => {
            answer = resolve
        })
        const check = checkAiring({ force: true })
        await new Promise(resolve => setTimeout(resolve, 20))
        const off = setAiringEnabled(false)
        await new Promise(resolve => setTimeout(resolve, 20))
        answer()
        await Promise.all([check, off])
        const left = [...planned]
        // on again for the tests below (the mocked phone has no permission dialog)
        await setAiringEnabled(true).catch(() => undefined)
        expect(left).toEqual([])
    })
})

describe("announcements at the right time", () => {
    const START = 1_800_000_000
    const HOUR = 3600
    let next: { episode: number, airingAt: number } | null = null
    const at = (seconds: number) => vi.setSystemTime(seconds * 1000)

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ["Date"] })
        at(START)
        await forgetAiring()
        planned.clear()
        phone.posted = []
        phone.dates = []
        phone.boot = { id: "first", startedAt: START - 1000 }
        core.status = signedIn
        next = { episode: 4, airingAt: START + HOUR }
        vi.stubGlobal("fetch", async (_address: string, init: { body: string }) => {
            const entries = next ? [{ media: { id: 21, title: { userPreferred: "Test" }, nextAiringEpisode: next } }] : []
            return { ok: true, json: async () => ({ data: init.body.includes("MediaListCollection") ? { MediaListCollection: { lists: [{ entries }] } } : { User: { id: 7 } } }) }
        })
        await checkAiring({ force: true })
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    it("does not repeat what Android showed", async () => {
        planned.clear()
        next = { episode: 5, airingAt: START + 170 * HOUR }
        at(START + 2 * HOUR)
        await checkAiring({ force: true })
        expect(phone.posted).toEqual([])
    })

    it("catches up on an episode that aired while the phone was off, once", async () => {
        planned.clear()
        phone.boot = { id: "second", startedAt: START + 5 * HOUR }
        next = { episode: 5, airingAt: START + 170 * HOUR }
        at(START + 6 * HOUR)
        await checkAiring({ force: true })
        await checkAiring({ force: true })
        expect(phone.posted).toHaveLength(1)
        expect(phone.posted[0]).toContain("4")
    })

    it("does not repeat one shown after a restart, nor catch up after days", async () => {
        planned.clear()
        phone.boot = { id: "second", startedAt: START + 100 }
        at(START + 2 * HOUR)
        await checkAiring({ force: true })
        expect(phone.posted).toEqual([])
        next = { episode: 5, airingAt: START + 3 * HOUR }
        await checkAiring({ force: true })
        planned.clear()
        phone.boot = { id: "third", startedAt: START + 99 * HOUR }
        next = null
        at(START + 100 * HOUR)
        await checkAiring({ force: true })
        expect(phone.posted).toEqual([])
    })

    it("posts one that is overdue and still waiting in Android", async () => {
        next = { episode: 5, airingAt: START + 170 * HOUR }
        at(START + 3 * HOUR)
        await checkAiring({ force: true })
        expect(phone.posted).toHaveLength(1)
    })

    it("announces a postponed episode at its real date, not at the old one", async () => {
        // inside the delay: Android has not shown the old date yet
        next = { episode: 4, airingAt: START + 48 * HOUR }
        at(START + HOUR + 60)
        await checkAiring({ force: true })
        expect(phone.posted).toEqual([])
        expect(phone.dates.at(-1)).toBe(START + 48 * HOUR + 300)
    })

    it("plans the real date also when the old one was already shown", async () => {
        planned.clear()
        at(START + 2 * HOUR)
        await checkAiring({ force: true })
        next = { episode: 4, airingAt: START + 48 * HOUR }
        at(START + 3 * HOUR)
        await checkAiring({ force: true })
        expect(phone.posted).toEqual([])
        expect(phone.dates.at(-1)).toBe(START + 48 * HOUR + 300)
    })
})

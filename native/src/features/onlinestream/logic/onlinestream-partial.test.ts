import { describe, expect, it } from "vitest"
import type { OnlineEpisode, OnlineEpisodeSource } from "@/api/types"
import type { Source } from "./onlinestream-languages"
import { splitByHeight } from "./onlinestream-source"
import { completedSource, type HeldSource, lacksWanted, refreshedList, sameEpisodeProps, serverFor, sourcePlayingOn, type StandIn } from "./onlinestream-partial"
import { cyclerStep, firstRun, nextCandidateOf } from "./use-onlinestream-auto-provider-cycler"

const video = (server: string, more: Partial<Source> = {}) => ({ url: `https://cdn.example/${server}`, server, quality: "auto", type: "m3u8", headers: {}, ...more }) as Source
const answer = (sources: Source[], partial?: true) => ({
    number: 1, videoSources: sources, servers: sources.map(({ server }) => ({ server, status: "available" })), ...(partial && { partial }),
}) as OnlineEpisodeSource

describe("a held source whose heights become known", () => {
    it("plays on under the name of the height that plays", () => {
        const source = video("One", { quality: "1080p" })
        const held: HeldSource = { request: "r", server: "One", quality: "480p", source, language: null }
        const split = splitByHeight([source], () => [1080, 480])
        const now = sourcePlayingOn(held, { request: "r", server: "One", quality: "480p", pin: null, answer: answer(split) })
        expect(now).toMatchObject({ url: source.url, quality: "480p" })
        expect(sourcePlayingOn({ ...held, source: now! }, { request: "r", server: "One", quality: "480p", pin: null, answer: answer(split) })).toBe(now)
    })
})

describe("the list of an earlier visit", () => {
    const stale = { stale: true, episodes: [{ number: 1 }] }

    it("gives way to the source's list of now", async () => {
        const now = { episodes: [{ number: 1 }, { number: 2 }] }
        expect(await refreshedList(stale, async () => now)).toBe(now)
    })

    it("is no answer for a page that is after an episode it lacks", () => {
        expect(lacksWanted(stale, 1)).toBe(false)
        expect(lacksWanted(stale, 2)).toBe(true)
        expect(lacksWanted(stale, null)).toBe(false)
        expect(lacksWanted(undefined, 2)).toBe(false)
        // the source's list of now lacks it for real
        expect(lacksWanted({ episodes: [{ number: 1 }] }, 2)).toBe(false)
        expect(lacksWanted({ ...stale, media: { id: 1, episodes: 1 } as never }, 2)).toBe(false)
    })

    it("stands when that one fails or is empty", async () => {
        expect(await refreshedList(stale, async () => { throw new Error("down") })).toEqual({ episodes: [{ number: 1 }] })
        expect(await refreshedList(stale, async () => ({ episodes: [] }))).toEqual({ episodes: [{ number: 1 }] })
    })
})

describe("the rows of the list", () => {
    const row = (episode: object, more: object = {}) => ({ episode: episode as OnlineEpisode, selected: false, ...more })
    const shown = { number: 1, title: "Stone World", image: "https://img.example/1" }

    it("stay as they are when the list of now only brings the metadata", () => {
        expect(sameEpisodeProps(row(shown), row({ ...shown, metadata: { aniDBEpisode: "1" } }))).toBe(true)
    })

    it("draw again for anything they show, and for a plugin's menu, which gets the episode", () => {
        expect(sameEpisodeProps(row(shown), row({ ...shown, title: "Other" }))).toBe(false)
        expect(sameEpisodeProps(row(shown), row({ ...shown, isFiller: true }))).toBe(false)
        expect(sameEpisodeProps(row(shown), row(shown, { selected: true }))).toBe(false)
        const onMenu = () => undefined
        expect(sameEpisodeProps(row(shown, { onMenu }), row({ ...shown }, { onMenu }))).toBe(false)
    })
})

describe("a server that stands in for the chosen one", () => {
    const first = { request: "1", preferred: "german", server: "german", servers: ["two"] }

    it("plays the episode on when the chosen one comes later, and leaves with it", () => {
        const now = serverFor(null, first)
        expect(now.server).toBe("two")
        expect(serverFor(now.standIn, { ...first, server: "two", servers: ["two", "german"] })).toEqual(now)
        expect(serverFor(now.standIn, { ...first, request: "2", server: "two", servers: [] })).toEqual({ server: "german", standIn: null })
    })

    it("stays when the user picked it, or something else took its place", () => {
        const { standIn } = serverFor(null, first)
        expect(serverFor(standIn, { ...first, request: "2", preferred: "two", server: "two" })).toEqual({ server: "two", standIn: null })
        expect(serverFor(standIn, { ...first, request: "2", server: "three", servers: ["three"] })).toEqual({ server: "three", standIn: null })
    })

    it("without a chosen one the first server stays for the next episodes", () => {
        const { server, standIn } = serverFor(null, { ...first, server: undefined, servers: ["one"] })
        expect([server, standIn]).toEqual(["one", null satisfies StandIn | null])
    })
})

describe("the rest of a partial answer", () => {
    it("keeps the servers known first in front", async () => {
        const whole = await completedSource(answer([video("two")], true), async () => answer([video("one"), video("two"), video("three")]))
        expect(whole.partial).toBeUndefined()
        expect(whole.videoSources?.map(source => source.server)).toEqual(["two", "one", "three"])
        expect(whole.servers?.map(({ server }) => server)).toEqual(["two", "one", "three"])
    })

    it("failed or empty, the first answer stands as a whole one", async () => {
        const partial = answer([video("two")], true)
        for (const ask of [async () => Promise.reject(new Error("down")), async () => undefined, async () => answer([])]) {
            const whole = await completedSource(partial, ask)
            expect(whole).not.toHaveProperty("partial")
            expect(whole.videoSources).toEqual(partial.videoSources)
        }
    })
})

describe("the source that plays on", () => {
    const playing = video("two", { audioLanguages: ["ja"] })
    const held: HeldSource = { request: "r", server: "two", quality: "1080p", source: playing, language: "ja" }
    const now = { request: "r", server: "two", quality: "1080p", pin: null, answer: answer([video("two"), video("one", { audioLanguages: ["de"] })]) }

    it("is the very same object when others come, better ones too", () => {
        expect(sourcePlayingOn(held, now)).toBe(playing)
        expect(sourcePlayingOn({ ...held, server: "gone" }, now)).toBe(playing)
    })

    it("takes subtitles it had none of, at the same address", () => {
        const subtitles = [{ url: "https://cdn.example/en.vtt", language: "English", isDefault: true }] as Source["subtitles"]
        expect(sourcePlayingOn(held, { ...now, answer: answer([video("two", { subtitles })]) })).toEqual({ ...playing, subtitles })
    })

    it("takes the ones that came later, in the order of the whole answer, and changes nothing else", () => {
        const sub = (language: string) => ({ url: `https://cdn.example/${language}.vtt`, language, isDefault: false })
        const source = video("two", { subtitles: [sub("en"), sub("old")] })
        const from = { ...held, source }
        const more = sourcePlayingOn(from, { ...now, answer: answer([video("two", { subtitles: [sub("ar"), sub("en"), sub("de")] })]) })
        expect(more).toEqual({ ...source, subtitles: [sub("ar"), sub("en"), sub("de"), sub("old")] })
        expect(sourcePlayingOn(from, { ...now, answer: answer([video("two", { subtitles: [sub("en")] })]) })).toBe(source)
    })

    it("ends with another episode, server, quality or language, and with new addresses", () => {
        expect(sourcePlayingOn(null, now)).toBeNull()
        expect(sourcePlayingOn(held, { ...now, request: "other" })).toBeNull()
        expect(sourcePlayingOn(held, { ...now, server: "one" })).toBeNull()
        expect(sourcePlayingOn(held, { ...now, quality: "720p" })).toBeNull()
        const pin = (language: string) => ({ request: "r", language, source: undefined }) as unknown as NonNullable<Parameters<typeof sourcePlayingOn>[1]["pin"]>
        expect(sourcePlayingOn(held, { ...now, pin: pin("de") })).toBeNull()
        expect(sourcePlayingOn(held, { ...now, pin: pin("ja") })).toBe(playing)
        expect(sourcePlayingOn(held, { ...now, answer: answer([video("two", { url: "https://cdn.example/new" })]) })).toBeNull()
    })
})

describe("the automatic change of source while servers are still to come", () => {
    const run = { providers: ["a", "b"], provider: 0, server: 0 }

    it("goes on to a server that is not there yet instead of the next source", () => {
        expect(nextCandidateOf(run, ["s1"], true)).toMatchObject({ provider: 0, server: 1 })
        expect(nextCandidateOf(run, ["s1"])).toMatchObject({ provider: 1, server: 0 })
        const start = { available: [{ id: "a" }, { id: "b" }], provider: "a", servers: ["s1"], server: "s1", failed: true }
        expect(firstRun({ ...start, more: true })).toMatchObject({ provider: 0, server: 1 })
        expect(firstRun(start)).toMatchObject({ provider: 1, server: 0 })
    })

    it("waits for it, and leaves the source once the answer is whole without it", () => {
        const view = (episodeSource: OnlineEpisodeSource) => ({
            provider: "a", server: "s1", currentEpisodeNumber: 1, episodeListResponse: { episodes: [{ number: 1 }] }, episodeListLoading: false,
            isEpisodeListFetched: true, isEpisodeListError: false, episodeSource, episodeSourceLoading: false, isEpisodeSourceError: false,
        }) as unknown as Parameters<typeof cyclerStep>[0]
        const course = { run: { ...run, server: 1 }, fault: null, reloading: false }
        expect(cyclerStep(view(answer([video("s1")], true)), course)).toEqual({ kind: "wait" })
        expect(cyclerStep(view(answer([video("s1"), video("s2")])), course)).toEqual({ kind: "server", value: "s2" })
        expect(cyclerStep(view(answer([video("s1")])), course)).toEqual({ kind: "nextProvider" })
    })
})

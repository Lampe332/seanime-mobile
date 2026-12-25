import { describe, expect, it } from "vitest"
import { cyclerStep, firstRun, hasSourceTrouble, nextCandidateOf, providersToTry, serversOf } from "./use-onlinestream-auto-provider-cycler"

type View = Parameters<typeof cyclerStep>[0]
type Extensions = Parameters<typeof providersToTry>[0]

const source = (...servers: string[]) => ({ number: 2, videoSources: servers.map(server => ({ server })) }) as View["episodeSource"]
const list = (...numbers: number[]) => ({ episodes: numbers.map(number => ({ number })) }) as View["episodeListResponse"]
const view = (changes: Partial<View> = {}): View => ({
    provider: "a", server: "s1", currentEpisodeNumber: 2,
    episodeListResponse: list(1, 2), episodeListLoading: false, isEpisodeListFetched: true, isEpisodeListError: false,
    episodeSource: source("s1", "s2"), episodeSourceLoading: false, isEpisodeSourceError: false,
    ...changes,
})
const run = { providers: ["a", "b"], provider: 0, server: 0 }
const inRun = (changes?: Partial<View>, course = {}) => cyclerStep(view(changes), { run, fault: null, reloading: false, ...course })
const idle = (changes?: Partial<View>, course = {}) => inRun(changes, { run: null, ...course })

describe("the order of a run", () => {
    const available = [{ id: "a" }, { id: "b" }]
    const start = (provider: string, server: string | undefined, failed: boolean) =>
        firstRun({ available, provider, servers: ["s1", "s2"], server, failed })

    it("starts at the chosen server, or right after it when that failed", () => {
        expect(start("b", "s2", false)).toEqual({ providers: ["b", "a"], provider: 0, server: 1 })
        expect(start("a", "s1", true)).toEqual({ providers: ["a", "b"], provider: 0, server: 1 })
        expect(start("a", "s2", true)).toEqual({ providers: ["a", "b"], provider: 1, server: 0 })
        expect(start("gone", "s2", true)).toMatchObject({ provider: 0, server: 1 })
    })
    it("goes server by server, then source by source", () => {
        const second = nextCandidateOf(run, ["s1", "s2"])!
        expect(second).toMatchObject({ provider: 0, server: 1 })
        const third = nextCandidateOf(second, ["s1", "s2"])!
        expect(third).toMatchObject({ provider: 1, server: 0 })
        expect(nextCandidateOf(third, ["s1"])).toBeNull()
    })
    it("tries each server once and only sources with a dub for the dub", () => {
        expect(serversOf(source("x", "", "x", "y"))).toEqual(["x", "y"])
        const extensions = [{ id: "2", name: "Z", supportsDub: true }, { id: "1", name: "A", supportsDub: false }] as Extensions
        expect(providersToTry(extensions, false).map(e => e.id)).toEqual(["1", "2"])
        expect(providersToTry(extensions, true).map(e => e.id)).toEqual(["2"])
    })
})

describe("the next step", () => {
    it("of a run follows the answers of the source", () => {
        expect(inRun({ provider: "b" })).toEqual({ kind: "provider", value: "a" })
        expect(inRun({ episodeListLoading: true })).toEqual({ kind: "wait" })
        expect(inRun({ isEpisodeListError: true })).toEqual({ kind: "nextProvider" })
        expect(inRun({ episodeListResponse: list() })).toEqual({ kind: "nextProvider" })
        expect(inRun({ episodeListResponse: list(1) })).toEqual({ kind: "nextProvider" })
        expect(inRun({ currentEpisodeNumber: null })).toEqual({ kind: "episode", value: 1 })
        expect(inRun({ isEpisodeSourceError: true })).toEqual({ kind: "failed", value: "episode source error" })
        expect(inRun({ episodeSource: undefined })).toEqual({ kind: "wait" })
        expect(inRun({ episodeSource: source() })).toEqual({ kind: "failed", value: "no video sources" })
        expect(inRun({ server: "s2" })).toEqual({ kind: "server", value: "s1" })
    })
    it("leaves the server that is already chosen alone", () => {
        expect(inRun()).toEqual({ kind: "wait" })
    })
    it("outside of a run only reports a failed source, once", () => {
        expect(idle()).toEqual({ kind: "wait" })
        expect(idle({ isEpisodeSourceError: true })).toEqual({ kind: "failed", value: "episode source error" })
        expect(idle({ episodeSource: source() })).toEqual({ kind: "failed", value: "no video sources" })
        expect(idle({ isEpisodeSourceError: true }, { fault: "x" })).toEqual({ kind: "wait" })
        expect(idle({ isEpisodeSourceError: true }, { reloading: true })).toEqual({ kind: "wait" })
    })
})

it("offers other sources only when something failed", () => {
    expect(hasSourceTrouble(view(), null, null)).toBe(false)
    expect(hasSourceTrouble(view(), "error", null)).toBe(true)
    expect(hasSourceTrouble(view({ episodeListResponse: list() }), null, null)).toBe(true)
    expect(hasSourceTrouble(view({ episodeSource: source() }), null, null)).toBe(true)
})

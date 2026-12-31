// geschrieben nach: features/home/logic/fresh-titles.ts und core/anilist/anilist.ts (erst aufbewahren, dann antworten); Titel erfunden

import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { afterEach, describe, expect, it, vi } from "vitest"
import { API_ENDPOINTS } from "@/api/endpoints"
import { followFreshTitles } from "./fresh-titles"

const LIST = API_ENDPOINTS.ANILIST.GetAnimeCollection.key
const RAW = API_ENDPOINTS.ANILIST.GetRawAnimeCollection.key
const HOME = API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key
const UPCOMING = API_ENDPOINTS.ANIME_ENTRIES.GetUpcomingEpisodes.key

const media = (name: string) => ({ id: 1, title: { userPreferred: name, romaji: "Yoru no Machi" } })
const later = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const ends: (() => void)[] = []
afterEach(() => ends.splice(0).forEach(end => end()))

/** The core's kept title, what AniList gives, and how often each question was read */
function app(kept: string, onAnilist: string, times: { home?: number, lists?: number } = {}) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
    const state = { kept, onAnilist, reads: { [LIST]: 0, [RAW]: 0, [HOME]: 0, [UPCOMING]: 0 } }
    const lists = async (key: string) => {
        state.reads[key]++
        await later(times.lists ?? 20)
        state.kept = state.onAnilist
        return { MediaListCollection: { lists: [{ entries: [{ media: media(state.onAnilist) }] }] } }
    }
    const fromKept = async (key: string, shape: (name: string) => unknown) => {
        state.reads[key]++
        const name = state.kept
        await later(times.home ?? 0)
        return shape(name)
    }
    const questions: Record<string, () => Promise<unknown>> = {
        [LIST]: () => lists(LIST),
        [RAW]: () => lists(RAW),
        [HOME]: () => fromKept(HOME, name => ({ stream: { anime: [media(name)], continueWatchingList: [{ baseAnime: media(name) }] } })),
        [UPCOMING]: () => fromKept(UPCOMING, name => ({ episodes: [{ baseAnime: media(name) }] })),
    }
    const open = (...keys: string[]) => {
        for (const key of keys) ends.push(new QueryObserver(client, { queryKey: [key], queryFn: questions[key] }).subscribe(() => undefined))
    }
    const settled = async () => {
        await later(60)
        await vi.waitFor(() => expect(client.isFetching()).toBe(0))
    }
    const shown = () => client.getQueryData<{ stream: { anime: { title: { userPreferred: string } }[] } }>([HOME])?.stream.anime[0].title.userPreferred
    ends.push(() => client.clear())
    return { client, state, open, settled, shown, follow: () => void ends.push(followFreshTitles(client)) }
}

describe("titles of Home after the lists were loaded", () => {
    it("other titles: Home is read again exactly once, AniList is not asked again", async () => {
        const a = app("Yoru no Machi", "City of Night")
        a.follow()
        a.open(HOME, UPCOMING, LIST)
        await a.settled()
        expect(a.state.reads).toEqual({ [LIST]: 1, [RAW]: 0, [HOME]: 2, [UPCOMING]: 2 })
        expect(a.shown()).toBe("City of Night")
    })

    it("the same titles: nothing is read again", async () => {
        const a = app("City of Night", "City of Night")
        a.follow()
        a.open(HOME, UPCOMING, LIST, RAW)
        await a.settled()
        expect(a.state.reads).toEqual({ [LIST]: 1, [RAW]: 1, [HOME]: 1, [UPCOMING]: 1 })
    })

    it("lists that come in while Home is still being read count once it is done", async () => {
        const a = app("Yoru no Machi", "City of Night", { home: 30, lists: 5 })
        a.follow()
        a.open(HOME, LIST)
        await a.settled()
        expect(a.state.reads[HOME]).toBe(2)
        expect(a.shown()).toBe("City of Night")
    })

    it("lists that came in before Home followed them count too", async () => {
        const a = app("Yoru no Machi", "City of Night")
        a.open(HOME, LIST)
        await a.settled()
        a.follow()
        await a.settled()
        expect(a.state.reads[HOME]).toBe(2)
        expect(a.shown()).toBe("City of Night")
    })

    it("a title Home cannot get anew (the lists were not kept) is no loop", async () => {
        const a = app("Yoru no Machi", "City of Night")
        a.follow()
        Object.defineProperty(a.state, "kept", { get: () => "Yoru no Machi", set: () => undefined })
        a.open(HOME, LIST)
        await a.settled()
        expect(a.state.reads[HOME]).toBe(2)
    })
})

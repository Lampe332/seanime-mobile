// geschrieben nach: core/library/home.ts (listEntries liest die aufbewahrten Listen), core/anilist/anilist.ts (anilistCollection bewahrt vor der Antwort auf) und state/anilist-collection-loader.ts

import { API_ENDPOINTS } from "@/api/endpoints"
import type { AnilistAnime, AnilistAnimeLists, AnimeLibrary, UpcomingEpisodes } from "@/api/types"
import type { QueryClient } from "@tanstack/react-query"

/*
 * Home is built from the kept lists, so after a change of the title language on AniList it shows the old titles until
 * the lists are loaded. The core keeps the loaded lists before it answers: when their titles differ from the ones Home
 * shows, Home is read again, once for each answer. It reads the kept lists, so AniList is not asked again.
 */

const LISTS: string[] = [API_ENDPOINTS.ANILIST.GetAnimeCollection.key, API_ENDPOINTS.ANILIST.GetRawAnimeCollection.key]

type Shown = (AnilistAnime | undefined)[]

/** What Home shows from the kept lists, with the titles in it */
const HOME: Record<string, (data: never) => Shown> = {
    [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key]: (data: AnimeLibrary) => [
        ...(data.stream?.anime ?? []),
        ...[...(data.continueWatchingList ?? []), ...(data.stream?.continueWatchingList ?? [])].map(episode => episode.baseAnime),
        ...(data.lists ?? []).flatMap(list => list.entries ?? []).map(entry => entry.media),
    ],
    [API_ENDPOINTS.ANIME_ENTRIES.GetUpcomingEpisodes.key]: (data: UpcomingEpisodes) => (data.episodes ?? []).map(episode => episode.baseAnime),
}

const TITLES = ["userPreferred", "romaji", "english", "native"] as const
const sameTitles = (a: AnilistAnime, b: AnilistAnime) => TITLES.every(name => (a.title?.[name] || null) === (b.title?.[name] || null))

/** Whether a title shown has another name in the lists; one the lists do not hold says nothing */
export function titlesDiffer(lists: AnilistAnimeLists, shown: Shown): boolean {
    const held = new Map<number, AnilistAnime>()
    for (const list of lists.MediaListCollection?.lists ?? []) {
        for (const { media } of list?.entries ?? []) if (media && !held.has(media.id)) held.set(media.id, media)
    }
    return shown.some(media => {
        const inLists = media && held.get(media.id)
        return !!inLists && !sameTitles(media, inLists)
    })
}

/** Reads Home again when lists come in with other titles; returns the end of it */
export function followFreshTitles(client: QueryClient): () => void {
    const cache = client.getQueryCache()
    /** Lists that came in while a part of Home was being read: compared once that is done */
    const waiting = new Map<string, AnilistAnimeLists>()

    const compare = (key: string, lists: AnilistAnimeLists) => {
        const home = cache.find({ queryKey: [key], exact: true })
        if (!home) return
        if (home.state.fetchStatus === "fetching") {
            waiting.set(key, lists)
            return
        }
        waiting.delete(key)
        if (home.state.data === undefined || !titlesDiffer(lists, HOME[key](home.state.data as never))) return
        void client.invalidateQueries({ queryKey: [key], exact: true })
    }

    // lists that came in before Home was open, or while it is being read
    for (const list of LISTS) {
        const state = client.getQueryState<AnilistAnimeLists>([list])
        if (!state?.data) continue
        for (const key of Object.keys(HOME)) {
            if (state.dataUpdatedAt >= (client.getQueryState([key])?.dataUpdatedAt ?? 0)) compare(key, state.data)
        }
    }

    return cache.subscribe(event => {
        if (event.type !== "updated" || event.action.type !== "success" || event.query.queryKey.length !== 1) return
        // written by the app itself (setQueryData), not an answer
        if (event.action.manual) return
        const key = String(event.query.queryKey[0])
        if (LISTS.includes(key)) for (const part of Object.keys(HOME)) compare(part, event.query.state.data as AnilistAnimeLists)
        else if (waiting.has(key)) compare(key, waiting.get(key)!)
    })
}

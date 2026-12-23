import { describe, expect, it } from "vitest"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { QueryClient } from "@tanstack/react-query"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, refreshWatched } from "./continuity.hooks"

const history = (currentTime: number, episodeNumber = 3) => ({ 7: { mediaId: 7, episodeNumber, currentTime, duration: 1200 } }) as any

describe("continuity progress", () => {
    it("shows the progress of a started, unfinished episode", () => {
        expect(getEpisodePercentageComplete(history(600), 7, 3)).toBe(50)
        expect(getEpisodeMinutesRemaining(history(600), 7, 3)).toBe(10)
    })

    it("ignores barely started, finished and other episodes", () => {
        expect(getEpisodePercentageComplete(history(30), 7, 3)).toBe(0)
        expect(getEpisodePercentageComplete(history(1100), 7, 3)).toBe(0)
        expect(getEpisodeMinutesRemaining(history(600, 4), 7, 3)).toBe(0)
        expect(getEpisodePercentageComplete(undefined, 7, 3)).toBe(0)
    })
})

describe("refreshWatched", () => {
    it("reads Home's row again only for an anime that is not in it yet, the history always", () => {
        const client = new QueryClient()
        const home = [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key]
        const watched = [API_ENDPOINTS.CONTINUITY.GetContinuityWatchHistory.key]
        const stale = (key: string[]) => client.getQueryState(key)?.isInvalidated
        const reset = () => {
            client.setQueryData(home, { continueWatchingList: [{ baseAnime: { id: 5 } }], stream: { continueWatchingList: [{ baseAnime: { id: 7 } }] } })
            client.setQueryData(watched, {})
        }
        for (const [mediaId, again] of [[5, false], [7, false], [9, true], [undefined, false]] as const) {
            reset()
            refreshWatched(client, mediaId)
            expect([stale(home), stale(watched)], String(mediaId)).toEqual([again, true])
        }
    })
})

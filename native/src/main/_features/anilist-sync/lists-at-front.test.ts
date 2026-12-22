// geschrieben nach: lists-at-front.ts und api/hooks/anilist.hooks.ts (COLLECTION_STALE_TIME); Zeiten und Antworten erfunden

import { QueryClient, QueryObserver } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { refreshListsAtFront } from "./lists-at-front"

const STALE = 2 * 60_000

describe("the lists when the app comes back to the front", () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())

    it("a list on screen is read again once it is older than its stale time, not before; one off screen is left alone", async () => {
        const client = new QueryClient()
        let reads = 0
        let hidden = 0
        const observer = new QueryObserver(client, { queryKey: [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key], queryFn: async () => ++reads, staleTime: STALE })
        const stop = observer.subscribe(() => undefined)
        await client.fetchQuery({ queryKey: [API_ENDPOINTS.MANGA.GetMangaCollection.key], queryFn: async () => ++hidden })
        await vi.advanceTimersByTimeAsync(10)
        expect(reads).toBe(1)

        await refreshListsAtFront(client)
        expect(reads).toBe(1)

        await vi.advanceTimersByTimeAsync(STALE + 1)
        await refreshListsAtFront(client)
        expect(reads).toBe(2)
        expect(hidden).toBe(1)
        stop()
        client.clear()
    })
})

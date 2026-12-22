import { describe, expect, it } from "vitest"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { latestStreamStart } from "./player-restart"

const sent = (key: string, submittedAt: number, variables: object) => ({ options: { mutationKey: [key] }, state: { submittedAt, variables } })
const TORRENT = API_ENDPOINTS.TORRENTSTREAM.TorrentstreamStartStream.key
const DEBRID = API_ENDPOINTS.DEBRID.DebridStartStream.key

describe("the start that \"Try again\" sends once more", () => {
    it("is the last torrent or debrid start", () => {
        expect(latestStreamStart([sent(TORRENT, 5, { episodeNumber: 2 }), sent(DEBRID, 3, { episodeNumber: 1 }), sent("other", 9, {})]))
            .toEqual({ kind: "torrent", request: { episodeNumber: 2 } })
        expect(latestStreamStart([sent(TORRENT, 5, {}), sent(DEBRID, 8, { episodeNumber: 3 })])?.kind).toBe("debrid")
    })
    it("never the preparation of the next episode", () => {
        expect(latestStreamStart([sent(TORRENT, 5, { episodeNumber: 2 }), sent(TORRENT, 7, { episodeNumber: 3, preload: true })]))
            .toEqual({ kind: "torrent", request: { episodeNumber: 2 } })
        expect(latestStreamStart([])).toBeNull()
    })
})

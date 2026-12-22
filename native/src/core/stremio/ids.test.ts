// geschrieben nach: öffentliche Doku des Stremio-Addon-SDK (docs/api/responses/manifest.md: types, idPrefixes; docs/api/requests/defineStreamHandler.md: {metaId}:{staffel}:{folge}) und der Form von `mappings`/`episodes` in library/metadata.ts; alle Werte erfunden

import { describe, expect, it } from "vitest"
import { idCandidates, pickIds } from "./ids"

const media = { id: 21, idMal: 2100, format: "TV" }
const metadata = {
    episodes: { "5": { episodeNumber: 3, seasonNumber: 2 } },
    mappings: { kitsuId: 45, malId: 9999, anidbId: 69, imdbId: "tt0388629", themoviedbId: 37854, thetvdbId: 81797 },
}

describe("idCandidates", () => {
    it("lists all ids, those most addons know first", () => {
        expect(idCandidates(media, metadata, 5).map(candidate => candidate.id)).toEqual([
            "kitsu:45:5", "anilist:21:5", "tt0388629:2:3", "mal:2100:5", "tmdb:37854:2:3", "tvdb:81797:2:3", "anidb:69:5",
        ])
        expect(idCandidates(media, metadata, 5).every(candidate => candidate.type === "series")).toBe(true)
    })

    it("leaves out the season ids when ani.zip has no season", () => {
        const noSeason = { ...metadata, episodes: { "5": { episodeNumber: 3 } } }
        const ids = idCandidates(media, noSeason, 5).map(candidate => candidate.id)
        expect(ids.some(id => id.startsWith("tt") || id.startsWith("tmdb:") || id.startsWith("tvdb:"))).toBe(false)
        expect(ids).toContain("anilist:21:5")
    })

    it("has AniList and MAL without ani.zip", () => {
        expect(idCandidates(media, null, 5).map(candidate => candidate.id)).toEqual(["anilist:21:5", "mal:2100:5"])
    })

    it("gives a movie its ids without an episode", () => {
        const candidates = idCandidates({ id: 99, format: "MOVIE" }, { mappings: { kitsuId: 45, imdbId: "tt1234567" } }, 1)
        expect(candidates).toEqual([
            { type: "movie", id: "kitsu:45" }, { type: "movie", id: "anilist:99" }, { type: "movie", id: "tt1234567" },
        ])
    })
})

describe("pickIds", () => {
    const candidates = idCandidates(media, metadata, 5)

    it("takes every id in order without prefixes", () => {
        expect(pickIds({ types: ["series", "movie"], idPrefixes: null }, candidates)).toEqual(candidates)
    })

    it("takes tt with season and episode of ani.zip when only tt is known", () => {
        expect(pickIds({ types: ["series"], idPrefixes: ["tt"] }, candidates)).toEqual([{ type: "series", id: "tt0388629:2:3" }])
    })

    it("asks with anime when the resource names only that", () => {
        expect(pickIds({ types: ["anime"], idPrefixes: ["kitsu:"] }, candidates)).toEqual([{ type: "anime", id: "kitsu:45:5" }])
    })

    it("takes kitsu without a colon", () => {
        expect(pickIds({ types: ["series"], idPrefixes: ["kitsu"] }, candidates)).toEqual([{ type: "series", id: "kitsu:45:5" }])
    })

    it("is empty when the addon takes no candidate", () => {
        expect(pickIds({ types: ["series"], idPrefixes: ["tt"] }, idCandidates(media, null, 5))).toEqual([])
        expect(pickIds({ types: ["channel"], idPrefixes: null }, candidates)).toEqual([])
    })
})

import { describe, expect, it } from "vitest"
import { isStremioProvider, serverErrorOf, stremioErrorText } from "@/api/hooks/stremio.hooks"
import { animeTorrentOfStremio, magnetOfStremio, onlineSourceFailure } from "./onlinestream-source"
import { PROVIDER_TIMEOUT_MS, providerTimeoutMs } from "./onlinestream-provider-trial"
import { ALL_IDS_TIMEOUT_MS } from "@/core/stremio/provider"

const english = (en: string) => en
const torrent = { infoHash: "abc123", fileIndex: 2, name: "Addon 1080p", title: "Show - 01", trackers: ["tracker:udp://tracker.example:80", "dht:abc123"] }

describe("stream addons on the streaming page", () => {
    it("know an addon provider by its id", () => {
        expect(isStremioProvider("stremio-addon:1")).toBe(true)
        expect(isStremioProvider("animepahe")).toBe(false)
        expect(isStremioProvider(null)).toBe(false)
    })

    it("build the magnet link from hash, name and the named trackers only", () => {
        expect(magnetOfStremio(torrent)).toBe("magnet:?xt=urn:btih:abc123&dn=Addon%201080p&tr=udp%3A%2F%2Ftracker.example%3A80")
        expect(magnetOfStremio({ ...torrent, name: "", trackers: [] })).toBe("magnet:?xt=urn:btih:abc123")
    })

    it("hand a torrent to the torrent and debrid streams with its hash and magnet link", () => {
        const animeTorrent = animeTorrentOfStremio(torrent)
        expect(animeTorrent.infoHash).toBe("abc123")
        expect(animeTorrent.magnetLink).toBe(magnetOfStremio(torrent))
        expect(animeTorrent.name).toBe("Show - 01")
    })

    it("say the addon found only torrents instead of no playable source", () => {
        const base = { noPlayableSource: true, sourceError: false, sourceErrorText: null, playbackError: null }
        expect(onlineSourceFailure({ ...base, onlyTorrents: true }, english)).toBe("The add-on found only torrents. Play one with debrid or as a torrent.")
        expect(onlineSourceFailure(base, english)).toContain("No playable source")
    })

    it("show the plan's texts for the core's addon errors and keep others", () => {
        expect(stremioErrorText("This addon does not know this anime", english)).toBe("This add-on does not know this anime.")
        expect(stremioErrorText("The addon did not answer in time", english)).toBe("The add-on did not answer in time. Try again later.")
        expect(stremioErrorText("The addon could not be reached", english)).toBe("The addon could not be reached")
        expect(stremioErrorText("The addon's answer is not valid", english)).toBe("The add-on gave an answer the app cannot read.")
        expect(stremioErrorText("The addon says: Comet: Invalid API key", english)).toBe("The addon says: Comet: Invalid API key")
        expect(stremioErrorText("The addon says: Comet: Invalid API key", (_, de) => de)).toBe("Das Addon meldet: Comet: Invalid API key")
        expect(serverErrorOf({ response: { data: { error: "This is not a valid addon link" } } })).toBe("This is not a valid addon link")
        expect(serverErrorOf(new Error("x"))).toBeNull()
    })

    it("wait longer for an addon than the addon's own limit, so its own reason reaches the page; other providers keep theirs", () => {
        expect(providerTimeoutMs("stremio-addon:1")).toBeGreaterThan(ALL_IDS_TIMEOUT_MS)
        expect(providerTimeoutMs("animepahe")).toBe(PROVIDER_TIMEOUT_MS)
        expect(providerTimeoutMs(null)).toBe(PROVIDER_TIMEOUT_MS)
    })
})

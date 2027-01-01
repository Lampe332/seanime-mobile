import { afterEach, describe, expect, it, vi } from "vitest"
import { openAsWritten, playedPlaylist, playlistAddress, streamAddress } from "./player-stream-address"

const MASTER = [
    "#EXTM3U", "#EXT-X-VERSION:6",
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="low",LANGUAGE="ja",NAME="Japanese",URI="audio/low.m3u8"`,
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="high",LANGUAGE="ja",NAME="Japanese",URI="audio/high.m3u8"`,
    `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",LANGUAGE="de",NAME="Français",URI="https://subs.example/de.m3u8"`,
    `#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,AUDIO="low",SUBTITLES="subs"`, "360/index.m3u8",
    `#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="high",SUBTITLES="subs"`, "/v/1080.m3u8?t=1",
    `#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="high",SUBTITLES="subs"`, "backup.m3u8",
    `#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=90000,URI="iframes.m3u8"`, "",
].join("\n")
const SHORT = [
    "#EXTM3U", "#EXT-X-VERSION:6",
    `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="high",LANGUAGE="ja",NAME="Japanese",URI="https://cdn.example/a/audio/high.m3u8"`,
    `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",LANGUAGE="de",NAME="Français",URI="https://subs.example/de.m3u8"`,
    `#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="high",SUBTITLES="subs"`, "https://cdn.example/v/1080.m3u8?t=1", "",
].join("\n")
const MEDIA = "#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\na.ts\n#EXT-X-ENDLIST\n"

const textOf = (address: string) => Buffer.from(/;base64,([^=]+=+)\.m3u8$/.exec(address)![1]!, "base64").toString("utf8").trimEnd()

describe("playedPlaylist", () => {
    it("keeps the stream mpv plays with its tracks, every address whole", () => {
        expect(playedPlaylist(MASTER, "https://cdn.example/a/master.m3u8")).toBe(SHORT)
    })
    it("leaves a master alone whose other streams bring a track of their own", () => {
        const dub = MASTER.replace(`GROUP-ID="low",LANGUAGE="ja",NAME="Japanese"`, `GROUP-ID="low",LANGUAGE="de",NAME="German"`)
        expect(playedPlaylist(dub, "https://cdn.example/a/master.m3u8")).toBeNull()
    })
    it("is only for master playlists", () => {
        expect(playedPlaylist(MEDIA, "https://cdn.example/a.m3u8")).toBeNull()
        expect(playedPlaylist("<html>", "https://cdn.example/a.m3u8")).toBeNull()
    })
})

describe("playlistAddress", () => {
    it("always has the = ffmpeg stops at, before the ending mpv looks for", () => {
        for (const text of ["#EXTM3U", "#EXTM3U\n", "#EXTM3U\né"]) expect(textOf(playlistAddress(text))).toBe(text.trimEnd())
    })
})

describe("streamAddress", () => {
    afterEach(() => vi.unstubAllGlobals())
    const answering = (answer: () => Response) => {
        const fetch = vi.fn(async (_url: string, _init?: RequestInit) => answer())
        vi.stubGlobal("fetch", fetch)
        return fetch
    }

    it("asks once, with the source's headers, and gives the shortened playlist", async () => {
        const fetch = answering(() => new Response(MASTER))
        const url = "https://cdn.example/a/master.m3u8"
        const headers = { Referer: "https://site.example/" }
        const [first, second] = await Promise.all([streamAddress(url, headers, 0), streamAddress(url, headers, 1000)])
        expect(textOf(first)).toBe(SHORT.trimEnd())
        expect(second).toBe(first)
        expect(fetch).toHaveBeenCalledTimes(1)
        expect(fetch.mock.calls[0]![1]).toMatchObject({ headers, credentials: "omit" })
        await streamAddress(url, headers, 6 * 60_000)
        expect(fetch).toHaveBeenCalledTimes(2)
    })
    it("asks nobody for a file or a playlist that stands in the address", async () => {
        const fetch = answering(() => new Response(MASTER))
        for (const url of ["https://cdn.example/a.mp4", "data:application/vnd.apple.mpegurl,x#.m3u8"]) expect(await streamAddress(url, {})).toBe(url)
        expect(fetch).not.toHaveBeenCalled()
    })
    it("opens the stream's own address when the playlist cannot be had or sets a cookie", async () => {
        const answers = [() => new Response("", { status: 403 }), () => new Response(MASTER, { headers: { "set-cookie": "a=b" } }), () => { throw new TypeError("offline") }]
        for (const [at, answer] of answers.entries()) {
            answering(answer)
            expect(await streamAddress(`https://no.example/${at}.m3u8`, {})).toBe(`https://no.example/${at}.m3u8`)
        }
    })
    it("asks a host no more once it gave a plain playlist or a shortened one did not play", async () => {
        const fetch = answering(() => new Response(MEDIA))
        await streamAddress("https://plain.example/1.m3u8", {})
        await streamAddress("https://plain.example/2.m3u8", {})
        openAsWritten("https://refused.example/1.m3u8")
        expect(await streamAddress("https://refused.example/2.m3u8", {})).toBe("https://refused.example/2.m3u8")
        expect(fetch).toHaveBeenCalledTimes(1)
    })
})

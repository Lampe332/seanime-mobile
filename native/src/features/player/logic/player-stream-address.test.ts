import { afterEach, describe, expect, it, vi } from "vitest"
import { hlsBitrate, hurryStream, openAsWritten, playedPlaylist, startFiles, streamAddress, streamHeights, watchStreamHeights, wholePlaylist, withStartFiles } from "./player-stream-address"

const kept = vi.hoisted(() => new Map<string, string>())
/** What keepStart loads; a stream's own test says what the web answers */
const loadStart = vi.hoisted(() => vi.fn(async (_address: string, _signal: AbortSignal): Promise<void> => {}))
vi.mock("./player-stream-files", () => ({
    keepPlaylist: (name: string, text: string) => {
        kept.set(`/kept/${name}.m3u8`, text)
        return `/kept/${name}.m3u8`
    },
    keepStart: async (stream: string, name: string, address: string, _headers: unknown, signal: AbortSignal) => {
        await loadStart(address, signal)
        return `/kept/start/${name}`
    },
}))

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

describe("playedPlaylist", () => {
    it("keeps the stream mpv plays with its tracks, every address whole", () => {
        expect(playedPlaylist(MASTER, "https://cdn.example/a/master.m3u8")).toBe(SHORT)
    })
    it("leaves a master alone whose other streams bring a track of their own", () => {
        const dub = MASTER.replace(`GROUP-ID="low",LANGUAGE="ja",NAME="Japanese"`, `GROUP-ID="low",LANGUAGE="de",NAME="German"`)
        expect(playedPlaylist(dub, "https://cdn.example/a/master.m3u8")).toBeNull()
    })
    it("keeps the stream of the wanted height, else the next lower one, else the lowest", () => {
        const address = (height: number) => playedPlaylist(MASTER, "https://cdn.example/a/master.m3u8", height)?.trim().split("\n").at(-1)
        expect(address(360)).toBe("https://cdn.example/a/360/index.m3u8")
        expect(address(720)).toBe("https://cdn.example/a/360/index.m3u8")
        expect(address(240)).toBe("https://cdn.example/a/360/index.m3u8")
        expect(address(1080)).toBe("https://cdn.example/v/1080.m3u8?t=1")
        expect(playedPlaylist(MASTER, "https://cdn.example/a/master.m3u8", 360)).toContain("audio/low.m3u8")
    })
    it("is only for master playlists", () => {
        expect(playedPlaylist(MEDIA, "https://cdn.example/a.m3u8")).toBeNull()
        expect(playedPlaylist("<html>", "https://cdn.example/a.m3u8")).toBeNull()
    })
})

describe("wholePlaylist", () => {
    it("names every segment, key and start section by its whole address", () => {
        const text = `#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXT-X-KEY:METHOD=AES-128,URI="/key"\n#EXTINF:4,\na.ts?t=1\n#EXTINF:4,\nhttps://b.example/b.ts\n#EXT-X-ENDLIST\n`
        expect(wholePlaylist(text, "https://cdn.example/v/i.m3u8")).toBe(`#EXTM3U\n#EXT-X-MAP:URI="https://cdn.example/v/init.mp4"\n#EXT-X-KEY:METHOD=AES-128,URI="https://cdn.example/key"\n#EXTINF:4,\nhttps://cdn.example/v/a.ts?t=1\n#EXTINF:4,\nhttps://b.example/b.ts\n#EXT-X-ENDLIST\n`)
    })
    it("takes no file of the device from a playlist", () => {
        expect(() => wholePlaylist(MEDIA.replace("a.ts", "file:///data/a.ts"), "https://cdn.example/i.m3u8")).toThrow()
    })
    it("is not for a live one, which has to be read again", () => {
        expect(wholePlaylist(MEDIA.replace("#EXT-X-ENDLIST\n", ""), "https://cdn.example/i.m3u8")).toBeNull()
    })
})

describe("streamAddress", () => {
    afterEach(() => {
        vi.unstubAllGlobals()
        kept.clear()
    })
    const answering = (answer: (url: string) => Response) => {
        const fetch = vi.fn(async (url: string, _init?: RequestInit) => answer(url))
        vi.stubGlobal("fetch", fetch)
        return fetch
    }

    it("reads the playlists once, with the source's headers, and keeps them as files", async () => {
        const fetch = answering(url => new Response(url.endsWith("master.m3u8") ? MASTER : MEDIA))
        const url = "https://cdn.example/a/master.m3u8"
        const headers = { Referer: "https://site.example/" }
        const [first, second] = await Promise.all([streamAddress(url, headers, undefined, 0, 0), streamAddress(url, headers, undefined, 0, 1000)])
        expect(second).toBe(first)
        const master = kept.get(first)!
        const files = [...master.matchAll(/\/kept\/[^"\s]+/g)].map(([path]) => path)
        expect(files).toHaveLength(3)
        expect(master).not.toContain("https://")
        expect(kept.get(files[2]!)).toContain("\nhttps://cdn.example/v/a.ts\n")
        expect(fetch.mock.calls.map(([address]) => address)).toEqual([url, "https://cdn.example/a/audio/high.m3u8", "https://subs.example/de.m3u8", "https://cdn.example/v/1080.m3u8?t=1"])
        for (const [, init] of fetch.mock.calls) expect(init).toMatchObject({ headers, credentials: "omit" })
        await streamAddress(url, headers, undefined, 0, 11 * 60_000)
        expect(fetch).toHaveBeenCalledTimes(8)
    })
    it("leaves a playlist that can't be read at its address", async () => {
        answering(url => url.endsWith("master.m3u8") ? new Response(MASTER) : new Response("", { status: 403 }))
        expect(kept.get(await streamAddress("https://cdn.example/b/master.m3u8", {}))).toBe(SHORT.replaceAll("/a/", "/b/"))
    })
    it("takes a playlist by the source's word when its address does not show it, also for the player that only knows the address", async () => {
        const fetch = answering(() => new Response(MEDIA))
        const url = "https://hidden.example/m3u8/AccUU6"
        expect(await streamAddress(url, {})).toBe(url)
        const address = await streamAddress(url, {}, "m3u8")
        expect(kept.get(address)).toContain("https://hidden.example/m3u8/a.ts")
        expect(await streamAddress(url, {})).toBe(address)
        expect(fetch).toHaveBeenCalledTimes(1)
    })
    it("keeps a plain playlist too", async () => {
        answering(() => new Response(MEDIA))
        expect(kept.get(await streamAddress("https://plain.example/1.m3u8", {}))).toContain("https://plain.example/a.ts")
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
    it("asks a host no more once it gave a live playlist or a kept one did not play", async () => {
        const fetch = answering(() => new Response("#EXTM3U\n#EXTINF:4,\na.ts\n"))
        await streamAddress("https://live.example/1.m3u8", {})
        await streamAddress("https://live.example/2.m3u8", {})
        openAsWritten("https://refused.example/1.m3u8")
        expect(await streamAddress("https://refused.example/2.m3u8", {})).toBe("https://refused.example/2.m3u8")
        expect(fetch).toHaveBeenCalledTimes(1)
    })

    it("opens each height on its own, reads the master once and tells its heights", async () => {
        const fetch = answering(url => new Response(url.endsWith("master.m3u8") ? MASTER : MEDIA))
        const url = "https://heights.example/a/master.m3u8"
        const told = vi.fn(() => streamHeights(url))
        const stop = watchStreamHeights(told)
        expect(streamHeights(url)).toBeUndefined()
        const small = await streamAddress(url, {}, undefined, 480, 0)
        expect(told).toHaveReturnedWith([1080, 360])
        expect(fetch.mock.calls.map(([address]) => address)).toEqual([url, "https://heights.example/a/audio/low.m3u8", "https://subs.example/de.m3u8", "https://heights.example/a/360/index.m3u8"])
        // the height it turned out to have is the same opening
        expect(await streamAddress(url, {}, undefined, 360, 1000)).toBe(small)
        expect(fetch).toHaveBeenCalledTimes(4)
        const large = await streamAddress(url, {}, undefined, 1080, 2000)
        expect(large).not.toBe(small)
        expect(fetch.mock.calls.filter(([address]) => address === url)).toHaveLength(1)
        expect(told).toHaveBeenCalledTimes(1)
        stop()
    })
    it("hands mpv the data rate of the wanted height where the stream opens at its own address", async () => {
        const dub = MASTER.replace(`GROUP-ID="low",LANGUAGE="ja",NAME="Japanese"`, `GROUP-ID="low",LANGUAGE="de",NAME="German"`)
        answering(() => new Response(dub))
        const url = "https://tracks.example/master.m3u8"
        expect(hlsBitrate(url, 360)).toBe("max")
        expect(await streamAddress(url, {}, undefined, 360)).toBe(url)
        expect([hlsBitrate(url, 360), hlsBitrate(url, 1080), hlsBitrate(url, 0)]).toEqual(["800000", "5000000", "max"])
    })
    it("still learns the heights from a host whose kept playlists do not play", async () => {
        answering(url => new Response(url.endsWith("master.m3u8") ? MASTER : MEDIA))
        openAsWritten("https://picky.example/1.m3u8")
        expect(await streamAddress("https://picky.example/master.m3u8", {}, undefined, 360)).toBe("https://picky.example/master.m3u8")
        expect(hlsBitrate("https://picky.example/master.m3u8", 360)).toBe("800000")
        expect(await streamAddress("https://picky.example/2.m3u8", {}, undefined, 360)).toBe("https://picky.example/2.m3u8")
    })
})

describe("what a stream starts with", () => {
    const FMP4 = ["#EXTM3U", `#EXT-X-MAP:URI="https://cdn.example/init.mp4"`, "#EXTINF:4,", "https://cdn.example/1.m4s", "#EXTINF:4,", "https://cdn.example/2.m4s", "#EXT-X-ENDLIST", ""].join("\n")

    it("is the start section and the first segment", () => {
        expect(startFiles(FMP4, true)).toEqual([{ address: "https://cdn.example/init.mp4", file: "start.mp4" }, { address: "https://cdn.example/1.m4s", file: "first.m4s" }])
        expect(startFiles(FMP4, false)).toEqual([{ address: "https://cdn.example/init.mp4", file: "start.mp4" }])
        expect(startFiles("#EXTM3U\n#EXTINF:4,\nhttps://a.example/1.aac?t=1\n#EXTINF:4,\nhttps://a.example/2.aac\n", true)).toEqual([{ address: "https://a.example/1.aac?t=1", file: "first.aac" }])
    })

    it("is left alone where it is encrypted, a piece of one file or the whole track", () => {
        expect(startFiles(FMP4.replace("#EXTINF", `#EXT-X-KEY:METHOD=AES-128,URI="https://cdn.example/key"\n#EXTINF`), true)).toEqual([])
        expect(startFiles(FMP4.replace("#EXTINF", "#EXT-X-BYTERANGE:100@0\n#EXTINF"), true)).toEqual([])
        expect(startFiles("#EXTM3U\n#EXTINF:1400,\nhttps://a.example/de.vtt\n#EXT-X-ENDLIST\n", true)).toEqual([])
        expect(startFiles(FMP4.replace("#EXTINF", "#EXT-X-KEY:METHOD=NONE\n#EXTINF"), true)).toHaveLength(2)
    })

    it("is read from the device, everything after it from the web", () => {
        const text = withStartFiles(FMP4, new Map([["https://cdn.example/init.mp4", "/k/start.mp4"], ["https://cdn.example/1.m4s", "/k/first.m4s"]]))
        expect(text).toBe(FMP4.replace("https://cdn.example/init.mp4", "/k/start.mp4").replace("https://cdn.example/1.m4s", "/k/first.m4s"))
    })

    const TWO = "#EXTM3U\n#EXTINF:4,\na.ts\n#EXTINF:4,\nb.ts\n#EXT-X-ENDLIST\n"
    const answers = () => vi.stubGlobal("fetch", vi.fn(async (address: string) => ({ ok: true, url: address, headers: new Headers(), text: async () => address.includes("master") ? MASTER : TWO })))
    const textsOf = (master: string) => [...kept.get(master)!.matchAll(/\/kept\/[^"\s]+\.m3u8/g)].map(([path]) => kept.get(path)!)

    it("is loaded for every sound track, for the picture only when the stream is sure to play", async () => {
        answers()
        const [sound, , picture] = textsOf(await streamAddress("https://start.example/master.m3u8", {}))
        expect(sound).toContain("/kept/start/")
        expect(picture).not.toContain("/kept/start/")
        const next = textsOf(await streamAddress("https://start.example/2/master.m3u8", {}, undefined, 0, Date.now(), true))
        expect(next[2]).toContain("/kept/start/")
        expect(next[2]).toContain("b.ts")
    })

    it("stays on the web when it can't be loaded or the player waits for it", async () => {
        answers()
        loadStart.mockRejectedValue(new Error("404"))
        expect(textsOf(await streamAddress("https://start.example/3/master.m3u8", {})).join()).not.toContain("/kept/start/")
        loadStart.mockImplementation(() => new Promise(() => {}))
        const waiting = streamAddress("https://start.example/4/master.m3u8", {})
        setTimeout(() => hurryStream("https://start.example/4/master.m3u8"), 20)
        expect(textsOf(await waiting).join()).not.toContain("/kept/start/")
        loadStart.mockReset()
    })
})

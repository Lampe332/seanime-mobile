import { describe, expect, it } from "vitest"

import { hostMangaProvider, hostMangaProviders } from "@/aniyomi"
import { CoreError } from "@/core/errors"

import { NEEDS_USER_TEXT, failureOf } from "@/core/streams/onlinestream"
import { type AniyomiSource, CLOUDFLARE_FAILED_TEXT, type RecordedCall, recordedClient } from "./bridge"
import {
    KEY_HEADER,
    MANGA_PREFIX,
    base64url,
    endingOf,
    fromBase64url,
    hostManga,
    imageFailureText,
    isMangaId,
    mangaProviderIdOf,
    mangaSourceIdOf,
    pageKeyOf,
} from "./manga-provider"

// made-up source, ids and addresses (no real source)
const SOURCE = "9223372036854775001"
const ID = MANGA_PREFIX + SOURCE
const PORT = 41234

function bytes(count: number): Uint8Array {
    return new Uint8Array(count).map((_, place) => place * 7 + 1)
}

const KEY = Array.from(bytes(32), byte => byte.toString(16).padStart(2, "0")).join("")

function sourceOf(id: string, kind?: "anime" | "manga"): AniyomiSource {
    return { id, name: `Made-up ${id}`, lang: "en", pkg: "p", configurable: false, ...(kind ? { kind } : {}) }
}

function mangaOf(recording: RecordedCall[]) {
    let asked = 0
    const manga = hostManga(recordedClient(recording), count => {
        asked += 1
        return bytes(count)
    })
    return { manga, keysMade: () => asked }
}

const SERVER: RecordedCall = { method: "imageServer", sourceId: "", args: { key: KEY }, answer: { port: PORT, key: KEY } }

describe("host manga provider", () => {
    it("ids: prefix and source id there and back; anime ids and other ids are not manga ids", () => {
        expect(mangaProviderIdOf(SOURCE)).toBe(ID)
        expect(mangaSourceIdOf(mangaProviderIdOf(SOURCE))).toBe(SOURCE)
        expect(isMangaId(ID)).toBe(true)
        expect(isMangaId("aniyomi-" + SOURCE)).toBe(false)
        expect(isMangaId("manga")).toBe(false)
        expect(() => mangaSourceIdOf("manga")).toThrow(CoreError)
        const { manga } = mangaOf([])
        expect(manga.provider("manga")).toBeNull()
        expect(manga.provider(ID)?.id).toBe(ID)
    })

    it("base64url there and back, without padding, also for non-ASCII text", () => {
        for (const text of ["", "a", "ab", "abc", '{"u":"/c/1?x=ä&y=€","n":0}', "日本語"]) {
            const code = base64url(text)
            expect(code).toMatch(/^[A-Za-z0-9_-]*$/)
            expect(fromBase64url(code)).toBe(text)
        }
        expect(base64url("ab?>")).toBe(Buffer.from("ab?>").toString("base64url"))
        expect(() => fromBase64url("a+b")).toThrow("not a base64url text")
    })

    it("lists only the manga sources; an empty host list gives no providers", () => {
        const { manga } = mangaOf([])
        expect(manga.providers([])).toEqual([])
        expect(manga.providers([sourceOf("1"), sourceOf("2", "anime")])).toEqual([])
        expect(manga.providers([sourceOf("1"), sourceOf(SOURCE, "manga")])).toEqual([
            { id: ID, name: `Made-up ${SOURCE}`, lang: "en", settings: { supportsMultiLanguage: false, supportsMultiScanlator: false } },
        ])
    })

    it("without the native module the gate has no manga providers", async () => {
        expect(await hostMangaProviders(() => Promise.reject(new Error("no store")))).toEqual([])
        expect(await hostMangaProvider(ID)).toBeNull()
    })

    it("chapters: the host's order (oldest first), index kept, chapter as text, fallback index + 1", async () => {
        const { manga } = mangaOf([{
            method: "mangaChapters", sourceId: SOURCE, args: { mangaId: "bWFuZ2E" },
            answer: [
                { id: "YzE", url: "/c/1", title: "Ch. 1", chapter: 1, index: 0, updatedAt: "2026-01-02T03:04:05Z" },
                { id: "YzI", url: "/c/2", title: "Ch. 1.5", chapter: 1.5, index: 1, scanlator: "group" },
                { id: "YzM", url: "/c/3", title: "Extra", index: 2 },
                { id: "", url: "/c/4", title: "no id", index: 3 },
            ],
        }])
        const chapters = await manga.provider(ID)!.call<Record<string, unknown>[]>("findChapters", "bWFuZ2E")
        expect(chapters.map(chapter => chapter.id)).toEqual(["YzE", "YzI", "YzM"])
        expect(chapters.map(chapter => chapter.index)).toEqual([0, 1, 2])
        expect(chapters.map(chapter => chapter.chapter)).toEqual(["1", "1.5", "3"])
        expect(chapters[0]).toEqual({ id: "YzE", url: "/c/1", title: "Ch. 1", chapter: "1", index: 0, updatedAt: "2026-01-02T03:04:05Z" })
        expect(chapters[1].scanlator).toBe("group")
    })

    it("pages: stable keys from the host's pages, then addresses on 127.0.0.1 with the port and the key in the header only", async () => {
        const { manga, keysMade } = mangaOf([
            {
                method: "mangaPages", sourceId: SOURCE, args: { chapterId: "YzE" },
                answer: [{ index: 0, url: "/r/0", imageUrl: "https://img.example/0.PNG?t=1" }, { index: 1, url: "/r/1" }, { index: 2, url: "" }],
            },
            SERVER,
        ])
        const provider = manga.provider(ID)!
        const kept = await provider.call<{ url: string, index: number, headers: Record<string, string> }[]>("findChapterPages", "YzE")
        expect(kept.map(page => page.index)).toEqual([0, 1])
        expect(kept[0].url).toBe(pageKeyOf(SOURCE, "YzE", { index: 0, url: "/r/0", imageUrl: "https://img.example/0.PNG?t=1" }))
        const [, , token, file] = kept[0].url.split("/")
        expect(JSON.parse(fromBase64url(token))).toEqual({ u: "/r/0", n: 0, c: "YzE", i: "https://img.example/0.PNG?t=1" })
        expect(file).toBe("0.png")
        expect(kept[1].url.endsWith("/1.jpg")).toBe(true)

        const pages = await provider.resolvePages(kept.map(page => ({ provider: ID, ...page })))
        expect(pages[0].url).toBe(`http://127.0.0.1:${PORT}/${kept[0].url}`)
        expect(pages[0].url).toMatch(new RegExp(`^http://127\\.0\\.0\\.1:${PORT}/p/${SOURCE}/[A-Za-z0-9_-]+/0\\.png$`))
        expect(pages.every(page => page.headers[KEY_HEADER] === KEY)).toBe(true)
        expect(KEY).toMatch(/^[0-9a-f]{64}$/)
        expect(pages.some(page => page.url.includes(KEY))).toBe(false)
        // the key is made once per process
        await provider.resolvePages(pages)
        expect(keysMade()).toBe(1)
        expect(await provider.resolvePages([])).toEqual([])
    })

    it("search: the list comes without covers when the image server fails", async () => {
        const { manga } = mangaOf([
            { method: "mangaSearch", sourceId: SOURCE, args: { query: "sky", page: 1 }, answer: [{ id: "bTE", title: "Sky", image: "https://img.example/c.webp" }] },
            { method: "imageServer", sourceId: "", args: { key: KEY }, failure: { kind: "timeout", message: "late" } },
        ])
        expect(await manga.provider(ID)!.call("search", { query: "sky" })).toEqual([{ id: "bTE", title: "Sky" }])
    })

    it("search: covers through the image server with the key header, none for an address that is not http", async () => {
        const { manga } = mangaOf([
            { method: "mangaSearch", sourceId: SOURCE, args: { query: "sky", page: 1 }, answer: [{ id: "bTE", title: "Sky", image: "https://img.example/c.webp" }, { id: "bTI", title: "Other", image: "data:x" }, { id: "", title: "none" }] },
            SERVER,
        ])
        const results = await manga.provider(ID)!.call<Record<string, unknown>[]>("search", { query: "sky", year: 2019 })
        expect(results).toEqual([
            { id: "bTE", title: "Sky", image: `http://127.0.0.1:${PORT}/t/${SOURCE}/${base64url("https://img.example/c.webp")}/cover.webp`, imageHeaders: { [KEY_HEADER]: KEY } },
            { id: "bTI", title: "Other" },
        ])
        expect(await manga.provider(ID)!.call("getSettings")).toEqual({ supportsMultiLanguage: false, supportsMultiScanlator: false })
    })

    it("failures of the host and of the image server become understandable errors", async () => {
        const { manga } = mangaOf([
            { method: "mangaChapters", sourceId: SOURCE, args: { mangaId: "a" }, failure: { kind: "not-loaded", message: "gone" } },
            { method: "mangaChapters", sourceId: SOURCE, args: { mangaId: "b" }, failure: { kind: "timeout", message: "late" } },
            { method: "mangaChapters", sourceId: SOURCE, args: { mangaId: "c" }, failure: { kind: "source", message: "the site changed" } },
            { method: "mangaChapters", sourceId: SOURCE, args: { mangaId: "d" }, failure: { kind: "cloudflare", message: "Failed to bypass Cloudflare" } },
            { method: "imageServer", sourceId: "", args: { key: KEY }, answer: { port: PORT, key: "0".repeat(64) } },
        ])
        const provider = manga.provider(ID)!
        await expect(provider.call("findChapters", "a")).rejects.toThrow(`${ID}: the source is not loaded`)
        await expect(provider.call("findChapters", "b")).rejects.toThrow(`${ID}: findChapters took too long`)
        await expect(provider.call("findChapters", "c")).rejects.toThrow("findChapters failed (source): the site changed")
        // a check the host could not pass: its own sentence, kept as it is by failureOf, never the JS one for the user
        const cloudflare = await provider.call("findChapters", "d").catch((error: unknown) => error)
        expect(cloudflare).toBeInstanceOf(CoreError)
        expect(failureOf(ID, "findChapters", cloudflare)).toBe(cloudflare)
        expect((cloudflare as CoreError).message).toBe(`${ID}: ${CLOUDFLARE_FAILED_TEXT}`)
        expect((cloudflare as CoreError).message).not.toContain(NEEDS_USER_TEXT)
        await expect(provider.call("findEpisodes", "c")).rejects.toThrow("is not a method of the source")
        await expect(provider.resolvePages([{ provider: ID, url: "p/1/x/0.jpg", index: 0, headers: {} }])).rejects.toThrow("the host holds another key")
        expect(imageFailureText(403)).toBe("the image server refused the app's key")
        expect(imageFailureText(404)).toContain("no such picture")
        expect(imageFailureText(405)).toContain("only answers GET")
        expect(imageFailureText(409)).toContain("not loaded")
        expect(imageFailureText(503)).toContain("busy")
        expect(imageFailureText(504)).toContain("too long")
        expect(imageFailureText(502, "http")).toBe("the source could not load the picture (http)")
        expect(endingOf(undefined, "/a/b")).toBe("jpg")
    })
})

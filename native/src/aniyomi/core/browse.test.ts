import { describe, expect, it } from "vitest"

import { HostCallError, type RecordedCall, hostBridge, recordedClient } from "./bridge"
import { KEY_HEADER, base64url, hostManga } from "./manga-provider"

const ANIME = "9223372036854775101"
const MANGA = "9223372036854775102"
const PORT = 41234

function bytes(count: number): Uint8Array {
    return new Uint8Array(count).map((_, place) => place * 5 + 3)
}

const KEY = Array.from(bytes(32), byte => byte.toString(16).padStart(2, "0")).join("")
const SERVER: RecordedCall = { method: "imageServer", sourceId: "", args: { key: KEY }, answer: { port: PORT, key: KEY } }

async function failureOf(promise: Promise<unknown>): Promise<HostCallError> {
    const error = await promise.then(() => null, (failure: unknown) => failure)
    expect(error).toBeInstanceOf(HostCallError)
    return error as HostCallError
}

describe("anime popular and latest", () => {
    const recording: RecordedCall[] = [
        {
            method: "popular",
            sourceId: ANIME,
            args: { page: 2 },
            answer: {
                animes: [
                    { url: "/a/1", title: "Sky", thumbnail: "https://img.example/1.jpg", fetchType: "episodes" },
                    { url: "/a/2", title: "Sea", thumbnail: "", fetchType: "seasons" },
                    { url: "", title: "no url" },
                ],
                hasNextPage: true,
            },
        },
        { method: "latest", sourceId: ANIME, args: { page: 1 }, answer: { animes: [{ url: "/a/3", title: "New" }], hasNextPage: false } },
        { method: "latest", sourceId: "7", args: { page: 1 }, failure: { kind: "unsupported", message: "Quelle 7 hat keine neuesten Eintraege" } },
        { method: "popular", sourceId: "8", args: { page: 1 }, failure: { kind: "timeout", message: "Beliebt-Liste nach 30 s abgebrochen" } },
        { method: "popular", sourceId: "9", args: { page: 1 }, answer: [] },
    ]
    const bridge = hostBridge(recordedClient(recording))

    it("popular: hits like search with cover, entries without url dropped, hasNextPage passed on", async () => {
        expect(await bridge.popular(ANIME, 2)).toEqual({
            animes: [
                { url: "/a/1", title: "Sky", thumbnail: "https://img.example/1.jpg", fetchType: "episodes" },
                { url: "/a/2", title: "Sea", fetchType: "seasons" },
            ],
            hasNextPage: true,
        })
    })

    it("latest: one page", async () => {
        expect(await bridge.latest(ANIME, 1)).toEqual({ animes: [{ url: "/a/3", title: "New" }], hasNextPage: false })
    })

    it("a source without latest answers unsupported, a slow one timeout, a wrong answer host", async () => {
        expect((await failureOf(bridge.latest("7", 1))).kind).toBe("unsupported")
        expect((await failureOf(bridge.popular("8", 1))).kind).toBe("timeout")
        const wrong = await failureOf(bridge.popular("9", 1))
        expect(wrong.kind).toBe("host")
        expect(wrong.message).toContain("popular")
    })
})

describe("manga popular and latest", () => {
    const manga = hostManga(
        recordedClient([
            {
                method: "mangaPopular",
                sourceId: MANGA,
                args: { page: 1 },
                answer: { mangas: [{ id: "bTE", title: "Sky", image: "https://img.example/c.webp" }, { id: "bTI", title: "Plain" }, { id: "", title: "none" }], hasNextPage: true },
            },
            { method: "mangaLatest", sourceId: MANGA, args: { page: 3 }, answer: { mangas: [{ id: "bTM", title: "No cover" }], hasNextPage: false } },
            { method: "mangaLatest", sourceId: "7", args: { page: 1 }, failure: { kind: "unsupported", message: "Quelle 7 hat keine neuesten Eintraege" } },
            { method: "mangaPopular", sourceId: "8", args: { page: 1 }, failure: { kind: "source", message: "the site changed" } },
            { method: "mangaPopular", sourceId: "9", args: { page: 1 }, answer: "nothing" },
            SERVER,
        ]),
        bytes,
    )

    it("popular: covers through the image server like search, hasNextPage passed on", async () => {
        expect(await manga.popular(MANGA, 1)).toEqual({
            results: [
                { id: "bTE", title: "Sky", image: `http://127.0.0.1:${PORT}/t/${MANGA}/${base64url("https://img.example/c.webp")}/cover.webp`, imageHeaders: { [KEY_HEADER]: KEY } },
                { id: "bTI", title: "Plain" },
            ],
            hasNextPage: true,
        })
    })

    it("latest: a page without covers needs no image server", async () => {
        expect(await manga.latest(MANGA, 3)).toEqual({ results: [{ id: "bTM", title: "No cover" }], hasNextPage: false })
    })

    it("a source without latest answers unsupported, other failures keep their kind, a wrong answer is host", async () => {
        expect((await failureOf(manga.latest("7", 1))).kind).toBe("unsupported")
        expect((await failureOf(manga.popular("8", 1))).kind).toBe("source")
        const wrong = await failureOf(manga.popular("9", 1))
        expect(wrong.kind).toBe("host")
        expect(wrong.message).toContain("mangaPopular")
    })
})

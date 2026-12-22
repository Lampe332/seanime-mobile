// geschrieben nach: Aniyomi-Plan 11.2 (Bild-Weg, Schlüssel) und 11.3 (Andocken); Antwortformen wie MangaCalls.kt/ImageServer.kt
// The host's manga sources as manga providers of the app: ids, the mapping of search, chapters and pages onto the
// contract, and the addresses of the host's image server. The key for the image server is made here once per app
// process and kept only in memory; it travels in the header X-Host-Key, never in an address or a log.
import { CoreError } from "@/core/errors"

import type { HostClient } from "../client"
import { type AniyomiSource, HostCallError, cloudflareFailure, parsedOf } from "./bridge"

export const MANGA_PREFIX = "aniyomi-manga-"
export const KEY_HEADER = "X-Host-Key"
export const HOST_ADDRESS = "127.0.0.1"

/** Search 30 s, chapters 45 s, pages 45 s, image server 15 s */
export const MANGA_SEARCH_MS = 30_000
export const MANGA_CHAPTERS_MS = 45_000
export const MANGA_PAGES_MS = 45_000
export const IMAGE_SERVER_MS = 15_000

export type MangaPage = { provider: string; url: string; index: number; headers: Record<string, string> }
export type MangaSettings = { supportsMultiLanguage: boolean; supportsMultiScanlator: boolean }
export type MangaListing = { id: string; name: string; lang: string; settings: MangaSettings }
export type HostMangaProvider = {
    id: string
    call: <T>(method: string, ...args: unknown[]) => Promise<T>
    /** the kept pages (stable page keys) as addresses of the image server with the key header, port and key fresh */
    resolvePages: (pages: MangaPage[]) => Promise<MangaPage[]>
}
export type MangaSearchResult = { id: string; title: string; image?: string; imageHeaders?: Record<string, string> }
/** One page of a source's popular or latest list, hits like search */
export type MangaBrowsePage = { results: MangaSearchResult[]; hasNextPage: boolean }
export type MangaChapter = { id: string; url: string; title: string; chapter: string; index: number; scanlator?: string; updatedAt?: string }

const SETTINGS: MangaSettings = { supportsMultiLanguage: false, supportsMultiScanlator: false }

// ---- ids ----

export function isMangaId(id: string): boolean {
    return id.startsWith(MANGA_PREFIX) && /^\d+$/.test(id.slice(MANGA_PREFIX.length))
}

/** The source's id is text: the number can be larger than 2^53 */
export function mangaProviderIdOf(sourceId: string): string {
    return MANGA_PREFIX + sourceId
}

export function mangaSourceIdOf(id: string): string {
    if (!isMangaId(id)) throw new CoreError(`manga provider not found: ${id}`, 404)
    return id.slice(MANGA_PREFIX.length)
}

export function mangaListingOf(source: Pick<AniyomiSource, "id" | "name" | "lang">): MangaListing {
    return { id: mangaProviderIdOf(source.id), name: source.name, lang: source.lang, settings: { ...SETTINGS } }
}

// ---- base64url (UTF-8, without padding; the host reads it with okio decodeBase64) ----

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

export function base64url(text: string): string {
    const bytes = new TextEncoder().encode(text)
    let out = ""
    for (let i = 0; i < bytes.length; i += 3) {
        const chunk = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
        const count = Math.min(3, bytes.length - i)
        for (let j = 0; j <= count; j++) out += ALPHABET[(chunk >> (18 - 6 * j)) & 63]
    }
    return out
}

export function fromBase64url(code: string): string {
    const bytes: number[] = []
    let buffer = 0
    let bits = 0
    for (const sign of code.replace(/=+$/, "")) {
        const value = ALPHABET.indexOf(sign)
        if (value < 0) throw new CoreError("not a base64url text", 400)
        buffer = ((buffer << 6) | value) & 0xffff
        bits += 6
        if (bits >= 8) {
            bits -= 8
            bytes.push((buffer >> bits) & 255)
        }
    }
    return new TextDecoder().decode(new Uint8Array(bytes))
}

// ---- addresses of the image server ----

/** The ending of the picture's address, else jpg (downloads.ts pageFile reads it from the address) */
export function endingOf(...urls: (string | undefined)[]): string {
    for (const url of urls) {
        const path = (url ?? "").split(/[?#]/)[0]
        const found = /\.([A-Za-z0-9]{1,5})$/.exec(path.slice(path.lastIndexOf("/") + 1))
        if (found) return found[1].toLowerCase()
    }
    return "jpg"
}

/** The stable part of a page's address (kept with the page list): p/<sourceId>/<base64url {"u","i","n","c"}>/<n>.<ending> */
export function pageKeyOf(sourceId: string, chapterId: string, page: { index: number; url: string; imageUrl?: string }): string {
    const token: Record<string, string | number> = { u: page.url, n: page.index, c: chapterId }
    if (page.imageUrl) token.i = page.imageUrl
    return `p/${sourceId}/${base64url(JSON.stringify(token))}/${page.index}.${endingOf(page.imageUrl, page.url)}`
}

export function coverKeyOf(sourceId: string, imageUrl: string): string | null {
    if (!/^https?:\/\//.test(imageUrl)) return null
    return `t/${sourceId}/${base64url(imageUrl)}/cover.${endingOf(imageUrl)}`
}

export type ImageServer = { port: number; key: string }

export function addressOf(server: ImageServer, path: string): string {
    return `http://${HOST_ADDRESS}:${server.port}/${path}`
}

/** What a failed answer of the image server means (ImageServer.kt: status and X-Host-Failure) */
export function imageFailureText(status: number, failure?: string | null): string {
    switch (status) {
        case 403: return "the image server refused the app's key"
        case 404: return "the image server knows no such picture"
        case 405: return "the image server only answers GET"
        case 409: return "the source is not loaded in the extension host"
        case 503: return "the source is busy with other pictures, try again"
        case 504: return "the source took too long for the picture"
        case 502: return `the source could not load the picture${failure ? ` (${failure})` : ""}`
        default: return `the image server answered HTTP ${status}${failure ? ` (${failure})` : ""}`
    }
}

// ---- wire ----

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
    return typeof value === "string" ? value : ""
}

function records(value: unknown): Json[] {
    return Array.isArray(value) ? value.filter(isRecord) : []
}

function numberText(value: unknown): string {
    if (typeof value === "number" && Number.isFinite(value)) return String(value)
    return typeof value === "string" ? value : ""
}

/** One chapter of mangaChapters in the contract's form; the host's order (oldest first) stays */
export function chapterOfWire(value: Json, place: number): MangaChapter | null {
    const id = text(value.id)
    if (id === "") return null
    const index = typeof value.index === "number" && Number.isInteger(value.index) ? value.index : place
    const chapter: MangaChapter = { id, url: text(value.url), title: text(value.title), chapter: numberText(value.chapter) || String(index + 1), index }
    const scanlator = text(value.scanlator)
    if (scanlator) chapter.scanlator = scanlator
    if (typeof value.updatedAt === "string" && value.updatedAt !== "") chapter.updatedAt = value.updatedAt
    else if (typeof value.updatedAt === "number" && value.updatedAt > 0) chapter.updatedAt = new Date(value.updatedAt).toISOString()
    return chapter
}

function serverOf(answer: unknown, key: string): ImageServer {
    const port = isRecord(answer) ? answer.port : undefined
    if (typeof port !== "number" || !Number.isInteger(port) || port <= 0 || port > 65535) throw new HostCallError("host", "imageServer: no port in the host's answer")
    if (!isRecord(answer) || answer.key !== key) throw new HostCallError("host", "imageServer: the host holds another key")
    return { port, key }
}

function failureOfHost(id: string, method: string, error: unknown): unknown {
    if (!(error instanceof HostCallError)) return error
    switch (error.kind) {
        case "cloudflare": return cloudflareFailure(id)
        case "timeout": return new CoreError(`${id}: ${method} took too long`)
        case "not-loaded": return new CoreError(`${id}: the source is not loaded, open the extensions to load it again`)
        case "crashed":
        case "restarted": return new CoreError(`${id}: the extension host stopped during ${method}, try again`)
        case "unsupported": return new CoreError(`${id}: the source cannot do ${method}`)
        default: return new CoreError(`${id}: ${method} failed (${error.kind}): ${error.message}`)
    }
}

let calls = 0

function callIdOf(method: string): string {
    calls += 1
    return `manga-${method}-${calls}`
}

export type HostManga = {
    providers(sources: Pick<AniyomiSource, "id" | "name" | "lang" | "kind">[]): MangaListing[]
    provider(id: string): HostMangaProvider | null
    imageServer(): Promise<ImageServer>
    /** the popular list of the host source `sourceId` (the id without MANGA_PREFIX) */
    popular(sourceId: string, page: number): Promise<MangaBrowsePage>
    /** the latest updates; a source without them fails with HostCallError kind "unsupported" */
    latest(sourceId: string, page: number): Promise<MangaBrowsePage>
}

/** `randomBytes(32)` from a secure source; the key is made on first need and kept for the life of the process */
export function hostManga(client: HostClient, randomBytes: (count: number) => Uint8Array): HostManga {
    let key: string | null = null
    const keyOf = () => {
        if (key) return key
        const bytes = randomBytes(32)
        if (bytes.length !== 32) throw new HostCallError("host", "no secure random bytes for the image server")
        key = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
        return key
    }
    const ask = async (sourceId: string, method: string, args: unknown, timeoutMs: number) =>
        parsedOf(await client.call(callIdOf(method), sourceId, method, JSON.stringify(args), timeoutMs))
    const imageServer = async () => {
        const own = keyOf()
        return serverOf(await ask("", "imageServer", { key: own }, IMAGE_SERVER_MS), own)
    }
    const headersOf = (server: ImageServer) => ({ [KEY_HEADER]: server.key })
    /** search hits from the host's WireManga list; covers go through the image server */
    const resultsOf = async (sourceId: string, list: unknown): Promise<MangaSearchResult[]> => {
        const found = records(list).filter(item => text(item.id) !== "")
        // without the image server the list comes without covers
        const covers = found.some(item => coverKeyOf(sourceId, text(item.image)) !== null) ? await imageServer().catch(error => {
            console.warn("covers of a manga extension:", error instanceof Error ? error.message : String(error))
            return null
        }) : null
        return found.map(item => {
            const result: MangaSearchResult = { id: text(item.id), title: text(item.title) }
            const cover = coverKeyOf(sourceId, text(item.image))
            if (cover && covers) {
                result.image = addressOf(covers, cover)
                result.imageHeaders = headersOf(covers)
            }
            return result
        })
    }
    const browse = async (sourceId: string, method: "mangaPopular" | "mangaLatest", page: number): Promise<MangaBrowsePage> => {
        const answer = await ask(sourceId, method, { page }, MANGA_SEARCH_MS)
        if (!isRecord(answer)) throw new HostCallError("host", `${method}: the host's answer is no page`)
        return { results: await resultsOf(sourceId, answer.mangas), hasNextPage: answer.hasNextPage === true }
    }

    const provider = (id: string): HostMangaProvider | null => {
        if (!isMangaId(id)) return null
        const sourceId = mangaSourceIdOf(id)
        const methods: Record<string, (...args: unknown[]) => Promise<unknown>> = {
            search: async options => {
                const query = isRecord(options) ? text(options.query) : ""
                return resultsOf(sourceId, await ask(sourceId, "mangaSearch", { query, page: 1 }, MANGA_SEARCH_MS))
            },
            findChapters: async mangaId => {
                const list = records(await ask(sourceId, "mangaChapters", { mangaId: String(mangaId) }, MANGA_CHAPTERS_MS))
                return list.map(chapterOfWire).filter((chapter): chapter is MangaChapter => chapter !== null)
            },
            findChapterPages: async chapterId => {
                const chapter = String(chapterId)
                return records(await ask(sourceId, "mangaPages", { chapterId: chapter }, MANGA_PAGES_MS))
                    .map((page, place) => ({ index: typeof page.index === "number" && Number.isInteger(page.index) ? page.index : place, url: text(page.url), imageUrl: text(page.imageUrl) || undefined }))
                    .filter(page => page.url !== "" || page.imageUrl !== undefined)
                    .map(page => ({ url: pageKeyOf(sourceId, chapter, page), index: page.index, headers: {} }))
            },
            getSettings: async () => ({ ...SETTINGS }),
        }
        return {
            id,
            call: async <T>(method: string, ...args: unknown[]): Promise<T> => {
                const run = methods[method]
                if (!run) throw new CoreError(`${id}: ${method} is not a method of the source`, 400)
                try {
                    return (await run(...args)) as T
                } catch (error) {
                    throw failureOfHost(id, method, error)
                }
            },
            resolvePages: async pages => {
                if (pages.length === 0) return pages
                let server: ImageServer
                try {
                    server = await imageServer()
                } catch (error) {
                    throw failureOfHost(id, "imageServer", error)
                }
                return pages.map(page => ({ ...page, url: addressOf(server, page.url), headers: { ...page.headers, ...headersOf(server) } }))
            },
        }
    }

    return {
        providers: sources => sources.filter(source => source.kind === "manga").map(mangaListingOf),
        provider,
        imageServer,
        popular: (sourceId, page) => browse(sourceId, "mangaPopular", page),
        latest: (sourceId, page) => browse(sourceId, "mangaLatest", page),
    }
}

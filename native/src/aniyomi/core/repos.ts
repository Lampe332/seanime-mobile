// geschrieben nach: Aniyomi-Plan 2.5 (Repo-Formate), 4.3 (Schutzstufe 1), Phase 2 (repos.ts, Regeln), 10.4 Phase 2;
// Feldnamen nach NetworkAnimeExtensionStore.kt, NetworkLegacyAnimeExtension.kt, NetworkLegacyAnimeExtensionRepo.kt,
// Erkennung nach AnimeExtensionStoreService.kt
// Repo addresses and repo lists in both formats: check and normalize an address, read the metadata (with the
// signing key fingerprint), read the list of extensions, compare the fingerprint on refresh. Pure functions; the
// protobuf form is decoded by the host (call "decodeStore") and handed in as `decodeStore`.
import { gunzipSync } from "fflate"

import { CoreError } from "@/core/errors"
import { decodeStoreProto } from "./store-proto"

export type RepoFormat = "legacy" | "store"

export type AniyomiRepo = { id: string; baseUrl: string; format: RepoFormat; name: string; website?: string; fingerprint: string }

export type AniyomiListing = {
    pkg: string
    name: string
    lang: string
    versionCode: number
    versionName: string
    libVersion: number
    nsfw: boolean
    torrent: boolean
    apkUrl: string
    iconUrl: string
    sources: { id: string; name: string; lang: string }[]
    /** false: torrent or an unsupported lib version; shown, never installable */
    compatible: boolean
    /** anime or manga, from the lib version (plan 11.4) */
    kind: ExtensionKind
}

export type RepoMeta = { format: RepoFormat; name: string; website?: string; fingerprint: string; listUrl?: string; indexV2?: string }

export type DecodeStore = (base64: string) => Promise<string>

export const SUPPORTED_LIB_VERSIONS = [14, 16, 17]
export const SUPPORTED_MANGA_LIB_VERSIONS = [1.4, 1.5, 1.6]

export type ExtensionKind = "anime" | "manga"

/** Anime extension libs count from 12, manga libs are 1.x: under 10 is manga */
export function libKind(lib: number): ExtensionKind {
    return lib > 0 && lib < 10 ? "manga" : "anime"
}

export function libSupported(lib: number): boolean {
    return (libKind(lib) === "manga" ? SUPPORTED_MANGA_LIB_VERSIONS : SUPPORTED_LIB_VERSIONS).includes(lib)
}

const LEGACY_LIST = "/index.min.json"
const LEGACY_META = "/repo.json"
const MAX_UNPACKED = 32 * 1024 * 1024

// ---- addresses ----

type ParsedUrl = { scheme: string; host: string; port: string; path: string; query: string }

function parseUrl(input: string): ParsedUrl | null {
    const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(input)
    if (!m) return null
    const authority = m[2]
    if (authority.includes("@")) return null
    const hp = /^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::(\d{1,5}))?$/i.exec(authority)
    if (!hp) return null
    return { scheme: m[1].toLowerCase(), host: hp[1].toLowerCase(), port: hp[2] ?? "", path: m[3], query: m[4] ?? "" }
}

/** Home network and the emulator's host (like the stream addons): 10/8, 172.16/12, 192.168/16, 127/8, localhost */
export function isLocalHost(host: string): boolean {
    const h = host.toLowerCase()
    if (h === "localhost" || h === "[::1]") return true
    const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
    if (!ip) return false
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    if (ip.slice(1).some((part) => Number(part) > 255)) return false
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

function formatUrl(u: ParsedUrl): string {
    const defaultPort = (u.scheme === "https" && u.port === "443") || (u.scheme === "http" && u.port === "80")
    const port = u.port && !defaultPort ? `:${u.port}` : ""
    return `${u.scheme}://${u.host}${port}${u.path}${u.query}`
}

/**
 * Checks and normalizes a repo address: https only (http only with `allowCleartext` and a home-network host), no
 * user info, no `..`, lowercase host, no default port, no fragment, no trailing slash; a legacy `/repo.json` becomes
 * `/index.min.json`.
 */
export function normalizeRepoUrl(input: string, allowCleartext: boolean): string {
    const text = input.trim()
    if (!text || /\s/.test(text)) throw new CoreError("repo address is empty or contains spaces", 400)
    const u = parseUrl(text)
    if (!u || !u.host) throw new CoreError("repo address is not a valid http(s) address", 400)
    if (u.scheme !== "https") {
        if (u.scheme !== "http") throw new CoreError("repo address must use https", 400)
        if (!allowCleartext || !isLocalHost(u.host)) throw new CoreError("repo address must use https", 400)
    }
    let path = u.path
    if (path.split("/").some((segment) => segment === ".." || segment === ".")) throw new CoreError("repo address contains dot segments", 400)
    path = path.replace(/\/{2,}/g, "/").replace(/\/+$/, "")
    if (path.endsWith(LEGACY_META)) path = path.slice(0, -LEGACY_META.length) + LEGACY_LIST
    return formatUrl({ ...u, path })
}

/** The addresses to fetch for a normalized repo address. Legacy: base directory, repo.json, index.min.json. */
export function repoAddresses(url: string): { format?: RepoFormat; baseUrl: string; metaUrl: string; listUrl: string } {
    const u = parseUrl(url)
    if (u && !u.query && u.path.endsWith(LEGACY_LIST)) {
        const baseUrl = formatUrl({ ...u, path: u.path.slice(0, -LEGACY_LIST.length) })
        return { format: "legacy", baseUrl, metaUrl: baseUrl + LEGACY_META, listUrl: url }
    }
    return { baseUrl: url, metaUrl: url, listUrl: url }
}

/**
 * The addresses to try for a normalized repo address. A bare directory (last segment without a dot, no query), as
 * people often paste it, is tried as a legacy repo (its index.min.json next to repo.json) and then as itself.
 */
export function repoCandidates(url: string): string[] {
    const u = parseUrl(url)
    if (!u || u.query) return [url]
    const last = u.path.split("/").pop() ?? ""
    if (last.includes(".")) return [url]
    return [formatUrl({ ...u, path: u.path + LEGACY_LIST }), url]
}

// ---- bytes ----

export type Sniffed = "legacy-list" | "json" | "protobuf"

/** By the first byte, as Aniyomi does: `[` legacy list, `{` JSON object, anything else protobuf */
export function sniff(bytes: Uint8Array): Sniffed {
    if (bytes.length === 0) throw new CoreError("repo answered with an empty body", 400)
    if (bytes[0] === 0x5b) return "legacy-list"
    if (bytes[0] === 0x7b) return "json"
    return "protobuf"
}

/** Unpacks gzip (magic 1f 8b), refusing more than 32 MB unpacked */
export function unpack(bytes: Uint8Array): Uint8Array {
    if (bytes.length < 2 || bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes
    if (bytes.length < 18) throw new CoreError("repo answered with a broken gzip body", 400)
    const n = bytes.length
    const size = (bytes[n - 4] | (bytes[n - 3] << 8) | (bytes[n - 2] << 16) | (bytes[n - 1] << 24)) >>> 0
    if (size > MAX_UNPACKED) throw new CoreError("repo list is too large", 400)
    try {
        const out = gunzipSync(bytes)
        if (out.length > MAX_UNPACKED) throw new Error("too large")
        return out
    } catch {
        throw new CoreError("repo answered with a broken gzip body", 400)
    }
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

export function bytesToBase64(bytes: Uint8Array): string {
    let out = ""
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i]
        const b = i + 1 < bytes.length ? bytes[i + 1] : 0
        const c = i + 2 < bytes.length ? bytes[i + 2] : 0
        out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)]
        out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : "="
        out += i + 2 < bytes.length ? B64[c & 63] : "="
    }
    return out
}

/** JSON.parse that keeps 64-bit source ids exact (as strings) */
function parseJson(text: string): unknown {
    try {
        return JSON.parse(text.replace(/("id"\s*:\s*)(-?\d+)(?=\s*[,}\]])/g, '$1"$2"'))
    } catch {
        throw new CoreError("repo answered with invalid JSON", 400)
    }
}

async function readObject(bytes: Uint8Array, decodeStore: DecodeStore): Promise<Record<string, unknown>> {
    const kind = sniff(bytes)
    if (kind === "legacy-list") throw new CoreError("expected a repo object, got a legacy list", 400)
    let value: unknown
    if (kind === "json") value = parseJson(new TextDecoder().decode(bytes))
    else {
        try {
            value = decodeStoreProto(bytes)
        } catch {
            value = parseJson(await decodeStore(bytesToBase64(bytes)))
        }
    }
    if (!isRecord(value)) throw new CoreError("repo answered with an unexpected shape", 400)
    return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

function str(value: unknown): string {
    return typeof value === "string" ? value.trim() : ""
}

// ---- metadata ----

/** SHA-256 fingerprint as 64 lowercase hex digits (colons and spaces dropped), or "" */
export function normalizeFingerprint(value: unknown): string {
    const text = str(value).toLowerCase().replace(/[:\s]/g, "")
    return /^[0-9a-f]{64}$/.test(text) ? text : ""
}

function website(value: unknown): string | undefined {
    const text = str(value)
    const u = parseUrl(text)
    return u && (u.scheme === "https" || u.scheme === "http") ? text : undefined
}

/**
 * Reads repo.json (legacy, `{ meta: {...} }`, with `index_v2` when it names a store index) or a store object (JSON or
 * protobuf; `decodeStore` only for protobuf this side cannot read), gzip or not.
 * A repo without a valid fingerprint is refused.
 */
export async function readRepoMeta(bytes: Uint8Array, decodeStore: DecodeStore): Promise<RepoMeta> {
    const obj = await readObject(unpack(bytes), decodeStore)
    let meta: RepoMeta
    if (isRecord(obj.meta)) {
        const m = obj.meta
        meta = { format: "legacy", name: str(m.name), website: website(m.website), fingerprint: normalizeFingerprint(m.signingKeyFingerprint) }
        const indexV2 = str(obj.index_v2)
        if (indexV2) meta.indexV2 = indexV2
    } else {
        const contact = isRecord(obj.contact) ? obj.contact : {}
        meta = { format: "store", name: str(obj.name), website: website(contact.website), fingerprint: normalizeFingerprint(obj.signingKey) }
        const listUrl = str(obj.extensionListUrl)
        if (listUrl) meta.listUrl = listUrl
    }
    if (!meta.fingerprint) throw new CoreError("repo has no valid signing key fingerprint", 400)
    if (!meta.name) throw new CoreError("repo has no name", 400)
    if (!meta.website) delete meta.website
    return meta
}

/** "changed" also when the fresh fingerprint is missing or invalid */
export function pinCheck(saved: AniyomiRepo, fresh: { fingerprint: string }): "same" | "changed" {
    const a = normalizeFingerprint(saved.fingerprint)
    const b = normalizeFingerprint(fresh.fingerprint)
    return a !== "" && a === b ? "same" : "changed"
}

// ---- listings ----

const PKG = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/
const APK_FILE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.apk$/

/** Absolute URL for a list entry: https anywhere, http only on the repo's own host; other schemes refused */
function entryUrl(value: string, repo: ParsedUrl): string {
    if (!value) return ""
    let u = parseUrl(value)
    if (!u && /^[^:]*$/.test(value)) {
        if (value.startsWith("//")) u = parseUrl(`${repo.scheme}:${value}`)
        else {
            const dir = value.startsWith("/") ? "" : repo.path.replace(/\/[^/]*$/, "")
            u = parseUrl(formatUrl({ ...repo, path: `${dir}/${value.replace(/^\/+/, "")}`, query: "" }))
        }
    }
    if (!u || u.path.split("/").includes("..")) return ""
    if (u.scheme === "https") return formatUrl(u)
    if (u.scheme === "http" && u.host === repo.host && u.port === repo.port) return formatUrl(u)
    return ""
}

function libOf(value: unknown): number {
    const n = typeof value === "number" ? value : parseFloat(str(value))
    return Number.isFinite(n) ? n : 0
}

function finish(entry: Omit<AniyomiListing, "compatible" | "kind">): AniyomiListing {
    return { ...entry, kind: libKind(entry.libVersion), compatible: !entry.torrent && libSupported(entry.libVersion) }
}

function sourceList(value: unknown, langKey: "lang" | "language"): AniyomiListing["sources"] {
    if (!Array.isArray(value)) return []
    return value.filter(isRecord).map((s) => ({ id: String(s.id ?? "0"), name: str(s.name), lang: str(s[langKey]) }))
}

function legacyEntry(e: Record<string, unknown>, base: string, repo: ParsedUrl): AniyomiListing | null {
    const pkg = str(e.pkg)
    const apk = str(e.apk)
    const version = str(e.version)
    const code = e.code
    if (!PKG.test(pkg) || !APK_FILE.test(apk) || !version || typeof code !== "number" || !Number.isSafeInteger(code)) return null
    const apkUrl = entryUrl(`${base}/apk/${apk}`, repo)
    if (!apkUrl) return null
    const name = str(e.name).replace(/^.*?Aniyomi: /, "")
    const lang = str(e.lang)
    let sources = sourceList(e.sources, "lang")
    if (sources.length === 0) sources = [{ id: "0", name, lang }]
    return finish({
        pkg,
        name,
        lang,
        versionCode: code,
        versionName: version,
        libVersion: libOf(version.replace(/\.[^.]*$/, "")),
        nsfw: e.nsfw === 1,
        torrent: false,
        apkUrl,
        iconUrl: entryUrl(`${base}/icon/${pkg}.png`, repo),
        sources,
    })
}

const WARNINGS = ["UNSPECIFIED", "SAFE", "MIXED", "NSFW"]

function warningLevel(value: unknown): number {
    if (typeof value === "number") return value
    const text = str(value).toUpperCase().replace(/^CONTENT_WARNING_/, "")
    return Math.max(0, WARNINGS.indexOf(text))
}

function storeEntry(e: Record<string, unknown>, repo: ParsedUrl): AniyomiListing | null {
    const pkg = str(e.packageName)
    const versionCode = typeof e.versionCode === "string" ? Number(e.versionCode) : e.versionCode
    if (!PKG.test(pkg) || typeof versionCode !== "number" || !Number.isSafeInteger(versionCode)) return null
    const resources = isRecord(e.resources) ? e.resources : {}
    const apkUrl = entryUrl(str(resources.apkUrl), repo)
    if (!apkUrl) return null
    const sources = sourceList(e.sources, "language")
    const langs = [...new Set(sources.map((s) => s.lang))]
    return finish({
        pkg,
        name: str(e.name),
        lang: langs.length === 1 ? langs[0] : "all",
        versionCode,
        versionName: str(e.versionName),
        libVersion: libOf(e.extensionLib),
        nsfw: warningLevel(e.contentWarning) >= 2,
        torrent: e.isTorrent === true,
        apkUrl,
        iconUrl: entryUrl(str(resources.iconUrl), repo),
        sources,
    })
}

/**
 * Reads the list of extensions. Legacy: index.min.json (`baseUrl` the repo's address or base directory).
 * Store: the store object or its separate extension list (`{ extensions }`), JSON or protobuf, gzip or not.
 * Entries with an invalid package, version or APK address are dropped; torrent or unsupported lib → compatible false.
 */
export async function readListings(format: RepoFormat, bytes: Uint8Array, baseUrl: string, decodeStore: DecodeStore): Promise<AniyomiListing[]> {
    const repo = parseUrl(baseUrl)
    if (!repo) throw new CoreError("repo address is not a valid http(s) address", 400)
    const data = unpack(bytes)
    if (format === "legacy") {
        if (sniff(data) !== "legacy-list") throw new CoreError("legacy repo list must be a JSON array", 400)
        const list = parseJson(new TextDecoder().decode(data))
        if (!Array.isArray(list)) throw new CoreError("legacy repo list must be a JSON array", 400)
        const base = repoAddresses(baseUrl).baseUrl
        return list.filter(isRecord).flatMap((e) => legacyEntry(e, base, repo) ?? [])
    }
    const obj = await readObject(data, decodeStore)
    const holder = isRecord(obj.extensionList) ? obj.extensionList : obj
    if (!Array.isArray(holder.extensions)) throw new CoreError("store has no extension list", 400)
    return holder.extensions.filter(isRecord).flatMap((e) => storeEntry(e, repo) ?? [])
}

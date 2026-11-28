// geschrieben nach: Seanime_Source_Checker_Plan.md §1-§3, manage.ts (loaderOf, preferencesOf, savedUserConfig) und onlinestream.ts (failureOf); the source check: a marketplace extension is loaded in a temporary sandbox, searched once and closed (nothing is installed)

import { type Found, chooseEntry } from "../../streams/choose"
import { NEEDS_USER_TEXT, failureOf, streamMediaOf } from "../../streams/onlinestream"
import { type ExtensionManifest, fetchExtensionManifest } from "../fetch-manifest"
import { SandboxError } from "../sandbox/sandbox"
import { PROVIDER } from "./loader"
import { type ManageEnvironment, loaderOf, preferencesOf, savedUserConfig } from "./manage"

/** The manifest's download */
export const MANIFEST_MS = 15_000
/** One call in the check's sandbox */
export const SANDBOX_MS = 20_000
/** The whole check */
export const TOTAL_MS = 40_000

export type CheckLimits = { manifestMs: number, sandboxMs: number, totalMs: number }

const DEFAULT_LIMITS: CheckLimits = { manifestMs: MANIFEST_MS, sandboxMs: SANDBOX_MS, totalMs: TOTAL_MS }

export type CheckOutcome = "works" | "partial" | "no-results" | "failed" | "timeout" | "needs-setup" | "not-checkable" | "human-check"

export type CheckAnswer = { outcome: CheckOutcome, query?: string, found?: string, count?: number, detail?: string, ms: number }

/** A test title, as the screen takes it from AniList */
export type CheckMedia = {
    id: number
    title: { romaji?: string | null, english?: string | null }
    synonyms?: string[]
    startDate?: { year?: number | null }
    format?: string | null
    episodes?: number | null
    isAdult?: boolean
    status?: string | null
}

export type CheckBody = { manifestUri: string, media: CheckMedia[] }

type Kind = "onlinestream-provider" | "manga-provider" | "anime-torrent-provider"

const KINDS: readonly string[] = ["onlinestream-provider", "manga-provider", "anime-torrent-provider"]

/** What a probe found: the answer without the time */
export type Probe = Pick<CheckAnswer, "outcome" | "query" | "found" | "count">

/** A call of the extension's provider */
export type ProbeCall = <T>(method: string, ...args: unknown[]) => Promise<T>

/** The check's own time limit ran out (the manifest's download) */
class CheckTimeout extends Error {}

const running = new Map<string, Promise<CheckAnswer>>()

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
}

function requestOf(body: unknown): CheckBody | null {
    if (!isRecord(body) || typeof body.manifestUri !== "string" || !/^https?:\/\//i.test(body.manifestUri)) return null
    const media = body.media
    if (!Array.isArray(media) || media.length < 1 || media.length > 3 || !media.every(isRecord)) return null
    return { manifestUri: body.manifestUri, media: media as CheckMedia[] }
}

/** The first line of an error's text, short */
function detailOf(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error)
    return (message.replace(/^Error: /, "").split("\n")[0] ?? "").slice(0, 160)
}

/** What went wrong, as the check's answer (the kinds of failureOf in onlinestream.ts) */
function failedAs(id: string, error: unknown): Omit<CheckAnswer, "ms"> {
    if (error instanceof CheckTimeout) return { outcome: "timeout" }
    if (error instanceof SandboxError && error.kind === "time") return { outcome: "timeout" }
    if (failureOf(id, "search", error).message.includes(NEEDS_USER_TEXT)) return { outcome: "human-check" }
    return { outcome: "failed", detail: detailOf(error) }
}

/** The titles to ask for: the first title's romaji and english names, then the second's ... */
function queriesOf(media: CheckMedia[]): { media: CheckMedia, query: string }[] {
    const list: { media: CheckMedia, query: string }[] = []
    for (const item of media) {
        for (const query of [item.title?.romaji, item.title?.english]) {
            const text = typeof query === "string" ? query.trim() : ""
            if (text && !list.some(entry => entry.query === text)) list.push({ media: item, query: text })
        }
    }
    return list
}

function foundOf(value: unknown): Found | null {
    if (!isRecord(value) || value.id === undefined || value.id === null || value.id === "") return null
    const subOrDub = value.subOrDub === "dub" || value.subOrDub === "both" ? value.subOrDub : "sub"
    return { id: String(value.id), title: typeof value.title === "string" ? value.title : "", url: typeof value.url === "string" ? value.url : "", subOrDub }
}

/** A step after the search that may fail without the search being wrong: a failure of the extension is "partial" */
async function andThen(call: ProbeCall, method: string, id: string, query: string, found: string): Promise<Probe> {
    let list: unknown
    try {
        list = await call<unknown>(method, id)
    }
    catch (error) {
        if (error instanceof SandboxError && error.kind !== "thrown") throw error
        if (failureOf("check", method, error).message.includes(NEEDS_USER_TEXT)) throw error
        return { outcome: "partial", query, found, count: 0 }
    }
    const count = Array.isArray(list) ? list.length : 0
    return { outcome: count > 0 ? "works" : "partial", query, found, count }
}

/**
 * The search of one kind with the test titles, stopping at the first title with a result. Apart from the loading, so
 * that other providers (answering the same `search`) can be asked the same way.
 */
export async function searchProbe(call: ProbeCall, kind: Kind, media: CheckMedia[]): Promise<Probe> {
    for (const { media: item, query } of queriesOf(media)) {
        const year = typeof item.startDate?.year === "number" ? item.startDate.year : undefined
        const stream = streamMediaOf(item as never)
        if (kind === "anime-torrent-provider") {
            const results = await call<unknown>("search", { media: stream, query })
            const count = Array.isArray(results) ? results.length : 0
            if (count > 0) return { outcome: "works", query, count }
            continue
        }
        const options = kind === "onlinestream-provider" ? { media: stream, query, dub: false, year } : { query, year }
        const results = await call<unknown>("search", JSON.parse(JSON.stringify(options)))
        const list = (Array.isArray(results) ? results : []).map(foundOf).filter((entry): entry is Found => entry !== null)
        const best = chooseEntry(stream, list, false)
        if (!best) continue
        return andThen(call, kind === "onlinestream-provider" ? "findEpisodes" : "findChapters", best.id, query, best.title)
    }
    return { outcome: "no-results" }
}

async function manifestOf(environment: ManageEnvironment, manifestUri: string, ms: number): Promise<ExtensionManifest> {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
        return await Promise.race([
            fetchExtensionManifest(manifestUri, environment.fetch),
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new CheckTimeout("the manifest did not arrive")), ms)
            }),
        ])
    }
    finally {
        clearTimeout(timer)
    }
}

async function check(environment: ManageEnvironment, request: CheckBody, limits: CheckLimits): Promise<Omit<CheckAnswer, "ms">> {
    let manifest: ExtensionManifest
    try {
        manifest = await manifestOf(environment, request.manifestUri, limits.manifestMs)
    }
    catch (error) {
        if (error instanceof CheckTimeout) return { outcome: "timeout" }
        return { outcome: "failed", detail: detailOf(error) }
    }
    if (!KINDS.includes(manifest.type)) return { outcome: "not-checkable" }
    const kind = manifest.type as Kind
    const saved = await savedUserConfig(environment, manifest.id)
    if (manifest.userConfig?.requiresConfig && (saved === null || Object.keys(saved.values).length === 0)) return { outcome: "needs-setup" }

    const loader = loaderOf(environment)
    const id = `${manifest.id}#check`
    const sandboxed = { ...manifest, id }
    let timer: ReturnType<typeof setTimeout> | undefined
    const work = loader.use(sandboxed, preferencesOf(manifest, saved), sandbox => {
        return searchProbe(<T>(method: string, ...args: unknown[]) => sandbox.call<T>(`${PROVIDER}.${method}`, ...args), kind, request.media)
    }, { timeMs: limits.sandboxMs }).catch((error): Omit<CheckAnswer, "ms"> => failedAs(manifest.id, error))
    const timeout = new Promise<Omit<CheckAnswer, "ms">>(resolve => {
        timer = setTimeout(() => {
            void loader.close(id).catch(() => undefined)
            resolve({ outcome: "timeout" })
        }, limits.totalMs)
    })
    try {
        return await Promise.race([work, timeout])
    }
    finally {
        clearTimeout(timer)
        await loader.close(id).catch(() => undefined)
    }
}

/**
 * POST /api/v1/extensions/external/check: loads the extension of `manifestUri` for the time of one search and says if it
 * works. Nothing is installed or written; a second call for the same address gets the running one's answer.
 */
export function checkExtension(environment: ManageEnvironment, body: unknown, limits: Partial<CheckLimits> = {}): Promise<CheckAnswer> {
    const started = Date.now()
    const request = requestOf(body)
    if (!request) return Promise.resolve({ outcome: "failed", detail: "the request needs a manifest address and 1 to 3 test titles", ms: 0 })
    const known = running.get(request.manifestUri)
    if (known) return known
    const work = check(environment, request, { ...DEFAULT_LIMITS, ...limits })
        .catch((error): Omit<CheckAnswer, "ms"> => ({ outcome: "failed", detail: detailOf(error) }))
        .then((answer): CheckAnswer => ({ ...answer, ms: Date.now() - started }))
        .finally(() => running.delete(request.manifestUri))
    running.set(request.manifestUri, work)
    return work
}

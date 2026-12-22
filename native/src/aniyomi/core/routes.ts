// geschrieben nach: Aniyomi-Plan Phase 2 (Routen-Tabelle, Schalter), 4.3 (Schutzstufe 1: Bestätigung, Fingerabdruck-
// Pflicht), 10.4 Phase 2 (routes.ts, registerHostRoutes)
// The core's routes of the extension host: the switch, the repos (preview without saving, saving with the previewed
// fingerprint), the available and installed extensions, install and remove. Mounted by registry.ts through @/aniyomi.
import { eq } from "drizzle-orm"

import { type CoreDatabase, inOrder } from "@/core/database/database"
import { apkxSettings, settingsSections } from "@/core/database/schema"
import { CoreError } from "@/core/errors"
import type { CoreEnvironment, CoreRequest, CoreRoute } from "@/core/registry"

import type { HostClient } from "../client"
import type { ListedSource } from "./bridge"
import { HOST_ENDPOINTS as E } from "../endpoints"
import { type ApkCache, installExtension, removeExtension, updatesFor } from "./install"
import { type AniyomiListing, type AniyomiRepo, type DecodeStore, type ExtensionKind, libKind, libSupported, normalizeFingerprint, normalizeRepoUrl, pinCheck, readListings, readRepoMeta, repoAddresses, repoCandidates } from "./repos"
import { type HostPreference, readPreferences, writePreference } from "./settings"
import { type StoredExtension, type StoredRepo, allowOneMoreTry, deleteRepo, getExtension, getRepo, listExtensions, listRepos, markRepoChecked, saveRepo } from "./store"

export type HostRouteDeps = {
    /** null: the build has the host's code, but the device has no native module */
    host: HostClient | null
    /** fetches an address; a status other than 2xx throws */
    fetchBytes(url: string): Promise<Uint8Array>
    cache: ApkCache
    /** SHA-256 of a text as 64 lowercase hex digits */
    sha256Hex(text: string): Promise<string>
    /** runs before the installed extensions are listed (retryBroken) */
    beforeList?(database: CoreDatabase): Promise<void>
}

/** `acknowledged`: the warning was confirmed once; turning on again needs no new warning */
export type HostState = { available: boolean; enabled: boolean; acknowledged: boolean }
export type RepoPreview = { id: string; url: string; format: AniyomiRepo["format"]; name: string; website?: string; fingerprint: string; count: number }
export type AvailableExtension = AniyomiListing & { repoId: string; installed: boolean; hasUpdate: boolean }
/** `broken`: the extension crashed CRASH_LIMIT times since it was installed */
export type InstalledExtension = Omit<StoredExtension, "apkPath"> & { hasUpdate: boolean; kind: ExtensionKind; broken?: boolean }
/** The settings of one source of an installed extension; `error` when the host could not read them */
export type SourceSettings = { sourceId: string; name: string; preferences: HostPreference[]; error?: string }

export const CRASH_LIMIT = 3

/** Once per run of the app: extensions marked broken get one more try, as their crashes may have been another one's */
export function retryBroken(): (database: CoreDatabase) => Promise<void> {
    let done: Promise<void> | null = null
    return database => (done ??= inOrder(database, () => allowOneMoreTry(database, CRASH_LIMIT)).catch((error: unknown) => {
        console.warn("another try for broken extensions:", error instanceof Error ? error.message : String(error))
    }))
}

export type HostExtensions = { available: AvailableExtension[]; installed: InstalledExtension[]; failures: { repoId: string; message: string }[] }

const DECODE_MS = 20_000
type Env = Pick<CoreEnvironment, "database" | "now">

function field(body: unknown, name: string): unknown {
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined
}

function text(body: unknown, name: string): string {
    const value = field(body, name)
    if (typeof value !== "string" || !value.trim()) throw new CoreError(`${name} is missing`, 400)
    return value.trim()
}

async function settingsOf(database: CoreDatabase): Promise<{ enabled: boolean; acknowledged: boolean }> {
    const [row] = await inOrder(database, () => database.select().from(apkxSettings).where(eq(apkxSettings.id, 1)))
    return { enabled: row?.enabled === 1, acknowledged: row?.acknowledgedAt != null }
}

async function stateOf(database: CoreDatabase): Promise<boolean> {
    return (await settingsOf(database)).enabled
}

/**
 * The sources of the provider lists from the store alone, without a host call (the host loads the installed
 * extensions itself on its next bind): extensions turned on, compatible and not broken; none while the switch is off
 */
export async function storedSources(database: CoreDatabase): Promise<ListedSource[]> {
    if (!(await stateOf(database))) return []
    const installed = await inOrder(database, () => listExtensions(database))
    return installed.flatMap(extension => {
        const lib = parseFloat(extension.libVersion)
        if (!extension.enabled || extension.crashes >= CRASH_LIMIT || !libSupported(lib)) return []
        const kind = libKind(lib)
        return extension.sources
            .map(source => ({ id: String(source.id ?? ""), name: source.name, lang: source.lang, pkg: extension.pkg, kind }))
            .filter(source => source.id !== "")
    })
}

/** The host's call "decodeStore": a protobuf store object (base64) as its JSON text; a failure ("incompatible") throws */
export function hostDecodeStore(host: Pick<HostClient, "call"> | null): DecodeStore {
    let calls = 0
    return async base64 => {
        if (!host) throw new CoreError("the extension host is not available", 503)
        const result = await host.call(`store-${++calls}`, "", "decodeStore", JSON.stringify({ data: base64 }), DECODE_MS)
        if (!result.ok) throw new CoreError(`decodeStore: ${result.kind}${result.message ? ` (${result.message})` : ""}`, result.kind === "incompatible" ? 422 : 502)
        return result.json
    }
}

/** The app's adult content setting (Settings › AniList), as the other extension lists follow it */
async function adultShown(database: CoreDatabase): Promise<boolean> {
    const [row] = await inOrder(database, () => database.select().from(settingsSections).where(eq(settingsSections.section, "anilist")))
    return row?.content?.enableAdultContent === true
}

function withoutPath({ apkPath: _apkPath, ...rest }: StoredExtension): Omit<StoredExtension, "apkPath"> & { kind: ExtensionKind } {
    return { ...rest, kind: libKind(parseFloat(rest.libVersion)), ...(rest.crashes >= CRASH_LIMIT ? { broken: true } : {}) }
}

export function createHostRoutes(deps: HostRouteDeps): CoreRoute[] {
    const decodeStore = hostDecodeStore(deps.host)

    async function fetched(url: string): Promise<Uint8Array> {
        try {
            return await deps.fetchBytes(url)
        } catch (error) {
            throw new CoreError(`repo could not be fetched: ${error instanceof Error ? error.message : String(error)}`, 502)
        }
    }

    /** Reads a repo from its address: meta (name, fingerprint) and its list, nothing saved */
    async function readRepo(input: string): Promise<{ repo: AniyomiRepo; listings: AniyomiListing[]; url: string }> {
        const candidates = repoCandidates(normalizeRepoUrl(input, true))
        let firstError: unknown
        for (const candidate of candidates) {
            try {
                return await readRepoAt(candidate)
            } catch (error) {
                firstError ??= error
            }
        }
        throw firstError
    }

    /** A legacy repo.json that names a store index (`index_v2`) is read as that store, as Mihon does; followed once */
    async function readRepoAt(url: string, followed = false): Promise<{ repo: AniyomiRepo; listings: AniyomiListing[]; url: string }> {
        const addresses = repoAddresses(url)
        const meta = await readRepoMeta(await fetched(addresses.metaUrl), decodeStore)
        if (meta.indexV2 && !followed) return readRepoAt(normalizeRepoUrl(meta.indexV2, true), true)
        const format = addresses.format ?? meta.format
        let listUrl = format === "legacy" ? addresses.listUrl : url
        if (format === "store" && meta.listUrl) listUrl = normalizeRepoUrl(meta.listUrl, true)
        const listBytes = format === "legacy" ? await fetched(listUrl) : listUrl === url ? await fetched(url) : await fetched(listUrl)
        const listings = await readListings(format, listBytes, addresses.baseUrl, decodeStore)
        const baseUrl = addresses.baseUrl
        const repo: AniyomiRepo = { id: await deps.sha256Hex(baseUrl), baseUrl, format, name: meta.name, fingerprint: meta.fingerprint, ...(meta.website ? { website: meta.website } : {}) }
        return { repo, listings, url }
    }

    /** The saved repo's address to read it again (legacy: its list next to repo.json) */
    const addressOf = (repo: StoredRepo) => (repo.format === "legacy" ? `${repo.baseUrl}/index.min.json` : repo.baseUrl)

    /** Reads a saved repo again; a changed fingerprint blocks it for good */
    async function refresh(database: CoreDatabase, now: number, repo: StoredRepo): Promise<AniyomiListing[]> {
        if (repo.blocked) throw new CoreError("the repo's signing key changed; it is blocked", 409)
        const fresh = await readRepo(addressOf(repo))
        const changed = pinCheck(repo, fresh.repo) === "changed"
        await inOrder(database, () => markRepoChecked(database, repo.id, now, changed))
        if (changed) throw new CoreError("the repo's signing key changed; it is blocked", 409)
        return fresh.listings
    }

    async function usable(environment: Env, needsHost: boolean): Promise<CoreDatabase> {
        const database = await environment.database()
        if (needsHost && !deps.host) throw new CoreError("the extension host is not available", 503)
        if (!(await stateOf(database))) throw new CoreError("APK extensions are turned off", 403)
        return database
    }

    async function state(_request: CoreRequest, environment: Env): Promise<HostState> {
        return { available: deps.host !== null, ...(await settingsOf(await environment.database())) }
    }

    async function setState(request: CoreRequest, environment: Env): Promise<HostState> {
        const enabled = field(request.body, "enabled")
        if (typeof enabled !== "boolean") throw new CoreError("enabled must be yes or no", 400)
        if (enabled && field(request.body, "acknowledged") !== true) throw new CoreError("turning on needs the confirmation (acknowledged: true)", 400)
        if (enabled && !deps.host) throw new CoreError("the extension host is not available", 503)
        const database = await environment.database()
        const now = environment.now()
        const values = { enabled: enabled ? 1 : 0, changedAt: now, ...(enabled ? { acknowledgedAt: now } : {}) }
        await inOrder(database, () => database.insert(apkxSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: apkxSettings.id, set: values }))
        return { available: deps.host !== null, ...(await settingsOf(database)) }
    }

    async function repos(_request: CoreRequest, environment: Env): Promise<StoredRepo[]> {
        const database = await environment.database()
        return inOrder(database, () => listRepos(database))
    }

    async function preview(request: CoreRequest, environment: Env): Promise<RepoPreview> {
        await usable(environment, false)
        const { repo, listings, url } = await readRepo(text(request.body, "url"))
        return { id: repo.id, url, format: repo.format, name: repo.name, ...(repo.website ? { website: repo.website } : {}), fingerprint: repo.fingerprint, count: listings.length }
    }

    async function addRepo(request: CoreRequest, environment: Env): Promise<StoredRepo> {
        const database = await usable(environment, false)
        const previewed = normalizeFingerprint(text(request.body, "fingerprint"))
        const { repo } = await readRepo(text(request.body, "url"))
        if (!previewed || previewed !== normalizeFingerprint(repo.fingerprint)) throw new CoreError("the repo's signing key is not the one of the preview", 409)
        const known = await inOrder(database, () => getRepo(database, repo.id))
        // `replace`: trusting a blocked repo again; the new key overwrites the old one in a single write, so a failure keeps it
        const retrust = field(request.body, "replace") === true
        if (known && pinCheck(known, repo) === "changed" && !retrust) throw new CoreError("the repo is saved with another signing key", 409)
        return inOrder(database, () => saveRepo(database, repo, environment.now(), retrust))
    }

    async function removeRepo(request: CoreRequest, environment: Env): Promise<{ id: string; extensions: string[] }> {
        const database = await environment.database()
        const id = request.path.id ?? ""
        const repo = await inOrder(database, () => getRepo(database, id))
        if (!repo) throw new CoreError("no such repo", 404)
        await inOrder(database, () => deleteRepo(database, id))
        const extensions = (await inOrder(database, () => listExtensions(database))).filter(e => e.repoId === id).map(e => e.pkg)
        return { id, extensions }
    }

    async function extensions(_request: CoreRequest, environment: Env): Promise<HostExtensions> {
        const database = await environment.database()
        await deps.beforeList?.(database)
        const installed = await inOrder(database, () => listExtensions(database))
        const answer: HostExtensions = { available: [], installed: [], failures: [] }
        const updates = new Set<string>()
        if (deps.host && (await stateOf(database))) {
            const adult = await adultShown(database)
            const installedPkgs = new Set(installed.map(e => e.pkg))
            for (const repo of await inOrder(database, () => listRepos(database))) {
                try {
                    const listings = await refresh(database, environment.now(), repo)
                    const newer = new Set(updatesFor(installed, repo, listings).map(l => l.pkg))
                    newer.forEach(pkg => updates.add(pkg))
                    for (const listing of listings) {
                        if (listing.nsfw && !adult) continue
                        answer.available.push({ ...listing, repoId: repo.id, installed: installedPkgs.has(listing.pkg), hasUpdate: newer.has(listing.pkg) })
                    }
                } catch (error) {
                    answer.failures.push({ repoId: repo.id, message: error instanceof Error ? error.message : String(error) })
                }
            }
        }
        answer.installed = installed.map(e => ({ ...withoutPath(e), hasUpdate: updates.has(e.pkg) }))
        return answer
    }

    async function install(request: CoreRequest, environment: Env): Promise<InstalledExtension> {
        const database = await usable(environment, true)
        const pkg = text(request.body, "pkg")
        const repo = await inOrder(database, () => getRepo(database, text(request.body, "repoId")))
        if (!repo) throw new CoreError("no such repo", 404)
        const listing = (await refresh(database, environment.now(), repo)).find(l => l.pkg === pkg)
        if (!listing) throw new CoreError(`${pkg} is not in the repo`, 404)
        if (listing.nsfw && !(await adultShown(database))) throw new CoreError(`${pkg} is adult content, which is hidden`, 403)
        const row = await installExtension({ database, host: deps.host!, cache: deps.cache, now: environment.now }, repo, listing)
        return { ...withoutPath(row), hasUpdate: false }
    }

    async function remove(request: CoreRequest, environment: Env): Promise<{ pkg: string }> {
        const database = await environment.database()
        if (!deps.host) throw new CoreError("the extension host is not available", 503)
        const pkg = text(request.body, "pkg")
        await removeExtension({ database, host: deps.host }, pkg)
        return { pkg }
    }

    /** The settings of each source of an installed extension (anime or manga), read from the host */
    async function settings(request: CoreRequest, environment: Env): Promise<SourceSettings[]> {
        const database = await usable(environment, true)
        const pkg = request.path.pkg ?? ""
        const extension = await inOrder(database, () => getExtension(database, pkg))
        if (!extension) throw new CoreError(`${pkg} is not installed`, 404)
        const answer: SourceSettings[] = []
        for (const source of extension.sources) {
            try {
                answer.push({ sourceId: source.id, name: source.name, preferences: await readPreferences(deps.host!, source.id) })
            } catch (error) {
                // "unsupported" (400): the source has no settings screen; that is no load error
                if (error instanceof CoreError && error.status === 400) {
                    answer.push({ sourceId: source.id, name: source.name, preferences: [] })
                    continue
                }
                const message = error instanceof Error ? error.message : String(error)
                console.warn(`settings of ${source.id}:`, message)
                answer.push({ sourceId: source.id, name: source.name, preferences: [], error: message })
            }
        }
        return answer
    }

    async function setSetting(request: CoreRequest, environment: Env): Promise<{ key: string; value: unknown }> {
        const database = await usable(environment, true)
        const sourceId = text(request.body, "sourceId")
        const installed = await inOrder(database, () => listExtensions(database))
        if (!installed.some(extension => extension.sources.some(source => source.id === sourceId))) throw new CoreError("no installed source has this id", 404)
        return writePreference(deps.host!, sourceId, text(request.body, "key"), field(request.body, "value"))
    }

    const route = (method: CoreRoute["method"], endpoint: string, answer: (request: CoreRequest, environment: Env) => Promise<unknown>): CoreRoute => ({ area: "extensions", method, endpoint, answer })
    return [
        route("GET", E.GetHostState.endpoint, state),
        route("POST", E.SetHostState.endpoint, setState),
        route("GET", E.GetHostRepos.endpoint, repos),
        route("POST", E.PreviewHostRepo.endpoint, preview),
        route("POST", E.SaveHostRepo.endpoint, addRepo),
        route("DELETE", E.DeleteHostRepo.endpoint, removeRepo),
        route("GET", E.GetHostExtensions.endpoint, extensions),
        route("POST", E.InstallHostExtension.endpoint, install),
        route("POST", E.RemoveHostExtension.endpoint, remove),
        route("GET", E.GetHostSettings.endpoint, settings),
        route("POST", E.SetHostSetting.endpoint, setSetting),
    ]
}

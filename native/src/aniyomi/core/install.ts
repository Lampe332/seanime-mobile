// geschrieben nach: Aniyomi-Plan Phase 2 (install.ts, Regeln), 4.3 (Schutzstufe 1: Fingerabdruck-Pflicht,
// schreibgeschützte Kopie), 10.1 (ExtensionFiles.kt inspect/install), 10.4 Phase 2
// Installing, updating and removing an extension from a repo list entry: the APK is fetched into the cache from the
// entry's checked address, inspected by the host, compared with the entry and the repo's pinned fingerprint, then
// copied read-only by the host (install) and written to the store. The cache file is removed whatever happens.
import { File, Paths } from "expo-file-system"

import type { CoreDatabase } from "@/core/database/database"
import { CoreError } from "@/core/errors"
import { inTurn } from "@/core/extensions/in-turn"

import type { HostClient } from "../client"
import { type HostResult, type HostErrorKind, INCOMPATIBLE_PREFIX, UPDATE_KEPT_PREFIX } from "../types"
import { type AniyomiListing, libSupported, normalizeFingerprint } from "./repos"
import { type StoredExtension, type StoredRepo, deleteExtension, getExtension, saveExtension } from "./store"

/** Where a fetched APK waits until it is installed */
export type ApkCache = {
    /** fetches `url` into the cache as `name`; returns the file's path */
    download(url: string, name: string): Promise<string>
    /** copies the host's file of an installed extension into the cache as `name`; returns the copy's path */
    keep(path: string, name: string): Promise<string>
    remove(path: string): void
}

export type InstallDeps = {
    database: CoreDatabase
    host: Pick<HostClient, "inspect" | "install" | "load" | "unload" | "removeCopy">
    cache: ApkCache
    now(): number
}

type Archive = { pkg: string; versionCode: number; versionName: string; fingerprint: string }

const DOWNLOAD_MS = 120_000

/** A download with a time limit; however it fails, `discard` removes what was written so far */
export async function limitedDownload<T>(run: (signal: AbortSignal) => Promise<T>, discard: () => void, ms = DOWNLOAD_MS): Promise<T> {
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), ms)
    try {
        return await run(abort.signal)
    } catch (error) {
        try {
            discard()
        } catch (left) {
            console.warn("part of a download not removed:", left instanceof Error ? left.message : String(left))
        }
        throw abort.signal.aborted ? new CoreError("the download of the extension took too long", 504) : error
    } finally {
        clearTimeout(timer)
    }
}

/** The app's cache folder through expo-file-system */
export function deviceApkCache(): ApkCache {
    const pathOf = (file: File) => decodeURIComponent(file.uri.replace(/^file:\/\//, ""))
    return {
        async download(url, name) {
            const target = new File(Paths.cache, name)
            if (target.exists) target.delete()
            const discard = () => {
                if (target.exists) target.delete()
            }
            return pathOf(await limitedDownload(signal => File.downloadFileAsync(url, target, { signal }), discard))
        },
        async keep(path, name) {
            const target = new File(Paths.cache, name)
            if (target.exists) target.delete()
            await new File(`file://${path}`).copy(target)
            return pathOf(target)
        },
        remove(path) {
            const file = new File(`file://${path}`)
            if (file.exists) file.delete()
        },
    }
}

function hostJson<T>(result: HostResult, what: string): T {
    if (!result.ok) throw new CoreError(`${what}: ${result.kind}${result.message ? ` (${result.message})` : ""}`, result.kind === "untrusted" ? 409 : 502)
    try {
        return JSON.parse(result.json) as T
    } catch {
        throw new CoreError(`${what}: no JSON from the host`, 502)
    }
}

function archiveOf(result: HostResult): Archive {
    const a = hostJson<Partial<Archive>>(result, "inspect")
    if (typeof a.pkg !== "string" || typeof a.versionCode !== "number" || typeof a.fingerprint !== "string") throw new CoreError("inspect: incomplete answer from the host", 502)
    return { pkg: a.pkg, versionCode: a.versionCode, versionName: typeof a.versionName === "string" ? a.versionName : "", fingerprint: a.fingerprint }
}

function hostOf(url: string): string {
    return /^https?:\/\/([^/?#]*)/i.exec(url)?.[1]?.toLowerCase() ?? ""
}

/** The rules that need no download: repo usable, entry installable, no downgrade, no package of another repo */
export function checkListing(repo: StoredRepo, listing: AniyomiListing, installed: StoredExtension | null): void {
    if (repo.blocked) throw new CoreError("the repo's signing key changed; it is blocked", 409)
    if (!normalizeFingerprint(repo.fingerprint)) throw new CoreError("the repo has no signing key fingerprint", 409)
    if (listing.torrent) throw new CoreError("torrent extensions cannot be installed", 400)
    if (!libSupported(listing.libVersion)) throw new CoreError(`extension lib version ${listing.libVersion} is not supported`, 400)
    const url = listing.apkUrl
    if (!/^https:\/\//i.test(url) && !(/^http:\/\//i.test(url) && hostOf(url) === hostOf(repo.baseUrl))) throw new CoreError("the list entry has no checked APK address", 400)
    if (installed && installed.repoId !== repo.id) throw new CoreError(`${listing.pkg} is installed from another repo`, 409)
    if (installed && listing.versionCode < installed.versionCode) throw new CoreError(`${listing.pkg}: version ${listing.versionCode} is older than the installed ${installed.versionCode}`, 409)
}

/** The rules on the fetched file: same package and version as the entry, signed with the repo's key */
export function checkArchive(repo: StoredRepo, listing: AniyomiListing, archive: Archive, installed: StoredExtension | null): void {
    if (archive.pkg !== listing.pkg) throw new CoreError(`the APK is ${archive.pkg}, the list entry ${listing.pkg}`, 409)
    if (normalizeFingerprint(archive.fingerprint) !== normalizeFingerprint(repo.fingerprint)) throw new CoreError(`${listing.pkg} is not signed with the repo's key`, 409)
    if (archive.versionCode !== listing.versionCode) throw new CoreError(`the APK has version ${archive.versionCode}, the list entry ${listing.versionCode}`, 409)
    if (installed && archive.versionCode < installed.versionCode) throw new CoreError(`${listing.pkg}: version ${archive.versionCode} is older than the installed ${installed.versionCode}`, 409)
}

/** Installs the entry, or updates the installed package to it (same or newer version). Returns the stored row. */
export function installExtension(deps: InstallDeps, repo: StoredRepo, listing: AniyomiListing): Promise<StoredExtension> {
    return inTurn(listing.pkg, () => install(deps, repo, listing))
}

async function install(deps: InstallDeps, repo: StoredRepo, listing: AniyomiListing): Promise<StoredExtension> {
    const installed = await getExtension(deps.database, listing.pkg)
    checkListing(repo, listing, installed)
    const name = `${listing.pkg}-${listing.versionCode}.apk`
    let cached: string | null = null
    let kept: string | null = null
    try {
        cached = await deps.cache.download(listing.apkUrl, name)
        const archive = archiveOf(await deps.host.inspect(cached))
        checkArchive(repo, listing, archive, installed)
        if (installed) {
            // the host keeps one version of a package only; without the copy the update still goes on (it may repair a broken one)
            kept = await deps.cache.keep(installed.apkPath, `${listing.pkg}-${installed.versionCode}-kept.apk`).catch(error => {
                console.warn("the old version of an extension could not be kept:", error instanceof Error ? error.message : String(error))
                return null
            })
            await deps.host.unload(listing.pkg)
        }
        let apkPath = ""
        try {
            apkPath = await copyOf(deps, cached, listing.pkg, repo.fingerprint)
            // probe load: a package the app cannot run is not installed
            const probe = await deps.host.load(apkPath, `${listing.pkg}#${listing.kind}`, normalizeFingerprint(repo.fingerprint))
            if (!probe.ok) throw probeFailure(listing.pkg, probe.kind, probe.message)
        } catch (error) {
            if (installed && kept && await putBack(deps, installed, kept)) {
                throw new CoreError(`${UPDATE_KEPT_PREFIX}${error instanceof Error ? error.message : String(error)}`, error instanceof CoreError ? error.status : 502)
            }
            // nothing to go back to: the new copy goes, and an older row with it
            if (apkPath) {
                await deps.host.removeCopy(listing.pkg).catch(() => 0)
                if (installed) await deleteExtension(deps.database, listing.pkg)
            }
            throw error
        }
        const row: StoredExtension = {
            pkg: listing.pkg,
            repoId: repo.id,
            name: listing.name,
            lang: listing.lang,
            versionCode: archive.versionCode,
            versionName: archive.versionName || listing.versionName,
            libVersion: String(listing.libVersion),
            fingerprint: normalizeFingerprint(archive.fingerprint),
            nsfw: listing.nsfw,
            sources: listing.sources,
            apkPath,
            enabled: installed?.enabled ?? true,
            crashes: 0,
            installedAt: deps.now(),
        }
        await saveExtension(deps.database, row)
        return row
    } finally {
        for (const file of [cached, kept]) {
            if (!file) continue
            try {
                deps.cache.remove(file)
            } catch (error) {
                console.warn("cache file of an extension:", error instanceof Error ? error.message : String(error))
            }
        }
    }
}

/** Has the host take the file as the package's copy; returns the copy's path */
async function copyOf(deps: InstallDeps, file: string, pkg: string, fingerprint: string): Promise<string> {
    const copy = hostJson<{ path?: unknown }>(await deps.host.install(file, pkg, normalizeFingerprint(fingerprint)), "install")
    if (typeof copy.path !== "string" || !copy.path) throw new CoreError("install: the host named no file", 502)
    return copy.path
}

/** Installs the kept old version again after a failed update; false when that failed too */
async function putBack(deps: InstallDeps, installed: StoredExtension, kept: string): Promise<boolean> {
    try {
        await deps.host.unload(installed.pkg)
        const apkPath = await copyOf(deps, kept, installed.pkg, installed.fingerprint)
        if (apkPath !== installed.apkPath) await saveExtension(deps.database, { ...installed, apkPath })
        return true
    } catch (error) {
        console.warn("the old version of an extension did not come back:", error instanceof Error ? error.message : String(error))
        return false
    }
}

/** Updates an installed package to a newer entry */
export async function updateExtension(deps: InstallDeps, repo: StoredRepo, listing: AniyomiListing): Promise<StoredExtension> {
    const installed = await getExtension(deps.database, listing.pkg)
    if (!installed) throw new CoreError(`${listing.pkg} is not installed`, 404)
    if (listing.versionCode <= installed.versionCode) throw new CoreError(`${listing.pkg}: no newer version`, 409)
    return installExtension(deps, repo, listing)
}

/** The entries newer than what is installed from the same repo */
export function updatesFor(installed: StoredExtension[], repo: StoredRepo, listings: AniyomiListing[]): AniyomiListing[] {
    const byPkg = new Map(installed.filter(e => e.repoId === repo.id).map(e => [e.pkg, e]))
    return listings.filter(l => l.compatible && (byPkg.get(l.pkg)?.versionCode ?? Infinity) < l.versionCode)
}

/** Removes an installed extension: the host lets go of it and deletes its read-only copies, the row goes */
export function removeExtension(deps: Pick<InstallDeps, "database" | "host">, pkg: string): Promise<void> {
    return inTurn(pkg, async () => {
        const installed = await getExtension(deps.database, pkg)
        if (!installed) throw new CoreError(`${pkg} is not installed`, 404)
        await deps.host.removeCopy(pkg)
        await deleteExtension(deps.database, pkg)
    })
}

/** A failed probe load: "incompatible" names the class the app lacks, anything else is the host's failure */
function probeFailure(pkg: string, kind: HostErrorKind, message: string): CoreError {
    if (kind === "incompatible") return new CoreError(`${pkg}: ${INCOMPATIBLE_PREFIX}${message}`, 422)
    return new CoreError(`load: ${kind}${message ? ` (${message})` : ""}`, kind === "untrusted" ? 409 : 502)
}

// The decisions of the extensions screen's section (ui/extensions-section.tsx), kept apart so the tests reach them.
import type { Translate } from "@/lib/app-language"
import { languageChips, type LanguageChip, type SourceEntry, sourceLanguage } from "@/main/extensions/_lib/source-picker"

import type { ExtensionKind } from "../core/repos"
import type { HostExtensions, HostState, InstalledExtension, RepoPreview } from "../core/routes"
import type { StoredRepo } from "../core/store"

export type StateBody = { enabled: boolean; acknowledged?: boolean }

/** Turning on shows the warning once (until it was confirmed); turning off and turning on again go straight through */
export function switchStep(next: boolean, acknowledged: boolean): { kind: "warn" } | { kind: "set"; body: StateBody } {
    if (!next) return { kind: "set", body: { enabled: false } }
    if (!acknowledged) return { kind: "warn" }
    return { kind: "set", body: { enabled: true, acknowledged: true } }
}

/** The warning was confirmed: on, and remembered */
export function confirmBody(): StateBody {
    return { enabled: true, acknowledged: true }
}

/** No host in this build (or not on this device): no section */
export function sectionShown(state: HostState | undefined): boolean {
    return state?.available === true
}

/** Saving takes the fingerprint the preview showed, so a key that changed in between is refused */
export function saveBody(preview: RepoPreview, replaceId?: string): { url: string; fingerprint: string; replace?: true } {
    // trusting again overwrites the saved repo in one step, so a failed save leaves it as it was
    return replaceId ? { url: preview.url, fingerprint: preview.fingerprint, replace: true } : { url: preview.url, fingerprint: preview.fingerprint }
}

/** The old repo to remove once the save went through: only when it now lives under another address (another id) */
export function replacedAfterSave(preview: RepoPreview, replaceId?: string): string | undefined {
    return replaceId && replaceId !== preview.id ? replaceId : undefined
}

/** The address a repo was added with (core/routes.ts addressOf) */
export function repoAddress(repo: Pick<StoredRepo, "baseUrl" | "format">): string {
    return repo.format === "legacy" ? `${repo.baseUrl}/index.min.json` : repo.baseUrl
}

/** A blocked repo (its key changed) can be trusted again or removed; any other only removed */
export function repoActions(repo: Pick<StoredRepo, "blocked">): ("retrust" | "remove")[] {
    return repo.blocked ? ["retrust", "remove"] : ["remove"]
}

/** The fingerprint in groups of four, easier to compare by eye */
export function formatFingerprint(fingerprint: string): string {
    return (fingerprint.replace(/[^0-9a-f]/gi, "").toUpperCase().match(/.{1,4}/g) ?? []).join(" ")
}

export function hostOf(url: string): string {
    const match = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url.trim())
    return match ? match[1] : url
}

/** The reason under the address field for an answer the screen can name */
export function previewProblem(status: number | undefined, t: Translate): string | undefined {
    if (status === 409) return t("This repo is already added.", "Dieses Repo ist schon hinzugefügt.")
    if (status === 422 || status === 400) return t("No repo found at this address.", "Unter dieser Adresse ist kein Repo.")
    if (status === 503) return t("This device cannot run APK extensions.", "Dieses Gerät kann keine APK-Erweiterungen ausführen.")
    return undefined
}

/** One line of the extension list: a repo's listing, the installed copy, or both */
export type ExtensionRow = {
    pkg: string
    name: string
    lang: string
    kind: ExtensionKind
    versionName: string
    iconUrl: string
    /** the repo to install from; none for an installed extension no repo lists any more */
    repoId?: string
    installed: boolean
    hasUpdate: boolean
    compatible: boolean
    torrent: boolean
}

/** Listings and installed extensions merged by package; the repo an extension was installed from wins over the others */
export function extensionRows(data: HostExtensions | undefined): ExtensionRow[] {
    if (!data) return []
    const installed = new Map(data.installed.map(extension => [extension.pkg, extension]))
    const rows = new Map<string, ExtensionRow>()
    for (const listing of data.available) {
        const own = installed.get(listing.pkg)
        if (rows.has(listing.pkg) && !(own && own.repoId === listing.repoId)) continue
        rows.set(listing.pkg, {
            pkg: listing.pkg, name: listing.name, lang: listing.lang, kind: listing.kind, iconUrl: listing.iconUrl,
            versionName: own?.versionName ?? listing.versionName, repoId: listing.repoId, installed: !!own,
            hasUpdate: own?.hasUpdate ?? false, compatible: listing.compatible, torrent: listing.torrent,
        })
    }
    for (const own of data.installed) {
        if (rows.has(own.pkg)) continue
        rows.set(own.pkg, {
            pkg: own.pkg, name: own.name, lang: own.lang, kind: own.kind, iconUrl: "", versionName: own.versionName,
            installed: true, hasUpdate: false, compatible: true, torrent: false,
        })
    }
    return [...rows.values()]
}

export type RowAction = "install" | "update" | "remove"

/** What a row offers: an incompatible extension is never installed or updated, only removed */
export function rowActions(row: ExtensionRow): RowAction[] {
    if (!row.installed) return row.compatible && row.repoId ? ["install"] : []
    return row.hasUpdate && row.compatible && row.repoId ? ["update", "remove"] : ["remove"]
}

export function incompatibleReason(row: ExtensionRow, t: Translate): string | undefined {
    if (row.compatible) return undefined
    if (row.torrent) return t("Torrent extensions are not supported.", "Torrent-Erweiterungen werden nicht unterstützt.")
    return t("This version is not supported yet.", "Diese Version wird noch nicht unterstützt.")
}

export function kindLabel(kind: ExtensionKind, t: Translate) {
    return kind === "manga" ? t("Manga", "Manga") : t("Anime", "Anime")
}

const KINDS: ExtensionKind[] = ["anime", "manga"]

/** The kinds the list has entries for, anime first */
export function hostKindChips(rows: ExtensionRow[]): ExtensionKind[] {
    return KINDS.filter(kind => rows.some(row => row.kind === kind))
}

export function defaultHostKind(kinds: ExtensionKind[]): ExtensionKind {
    return kinds[0] ?? "anime"
}

/** A sources-sheet entry with the fields the sheet reads; the rest stays empty */
function entryOf(fields: { id: string; name: string; lang: string; type: SourceEntry["type"]; icon: string; version: string }): SourceEntry {
    return {
        ...fields, manifestURI: fields.id, language: "javascript", description: "", author: "", website: "", readme: "", payload: "",
        kind: "apk",
    }
}

/** The language chips of one kind, counted and ordered like the sources sheet's ("all" is several languages) */
export function hostLanguageChips(rows: ExtensionRow[], kind: ExtensionKind, appLanguage: string): LanguageChip[] {
    const entries = rows.filter(row => row.kind === kind).map(iconEntry)
    return languageChips(entries, "onlinestream-provider", appLanguage)
}

/** The rows of one kind in one language, those in several languages after; updates first, the rest in the repo's order */
export function rowsFor(rows: ExtensionRow[], kind: ExtensionKind, language: string): ExtensionRow[] {
    const ofKind = rows.filter(row => row.kind === kind)
    const exact = ofKind.filter(row => sourceLanguage(row.lang) === language)
    const multi = language === "multi" ? [] : ofKind.filter(row => sourceLanguage(row.lang) === "multi")
    const list = [...exact, ...multi]
    return [...list.filter(row => row.hasUpdate), ...list.filter(row => !row.hasUpdate)]
}

export function installProblem(status: number | undefined, t: Translate): string {
    if (status === 409) return t("The repo's signing key changed. Trust it again first.", "Der Signaturschlüssel des Repos hat sich geändert. Vertraue ihm zuerst neu.")
    if (status === 400 || status === 422) return t("This extension cannot be installed.", "Diese Erweiterung kann nicht installiert werden.")
    if (status === 503) return t("This device cannot run APK extensions.", "Dieses Gerät kann keine APK-Erweiterungen ausführen.")
    return t("That did not work. Try again.", "Das hat nicht geklappt. Versuch es noch mal.")
}

/** The installed, turned-on extensions as sources-sheet entries, marked "APK"; manga ones go under reading */
export function pickerSources(installed: InstalledExtension[]): SourceEntry[] {
    return installed.filter(extension => extension.enabled).map(extension => entryOf({
        id: `apk:${extension.pkg}`, name: extension.name, lang: extension.lang, icon: "", version: extension.versionName,
        type: extension.kind === "manga" ? "manga-provider" : "onlinestream-provider",
    }))
}

/** A row as a sources-sheet entry, for the sheets' icon and language chips */
export function iconEntry(row: ExtensionRow): SourceEntry {
    return entryOf({ id: row.pkg, name: row.name, lang: row.lang, type: "onlinestream-provider", icon: row.iconUrl, version: row.versionName })
}

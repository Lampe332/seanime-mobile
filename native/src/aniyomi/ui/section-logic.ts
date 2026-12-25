// The decisions of the extensions screen's section (ui/extensions-section.tsx), kept apart so the tests reach them.
import type { SourceSettings } from "../core/routes"
import type { HostPreference, PreferenceValue } from "../core/settings"
import { INCOMPATIBLE_PREFIX, UPDATE_KEPT_PREFIX } from "../types"
import type { Translate } from "@/lib/language/app-language"
import { languageChips, type LanguageChip, type SourceEntry, sourceLanguage } from "@/features/extensions/logic/source-picker"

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
/** What the extension list shows: a refetch (after an install or a removal) keeps the list on screen, even when it fails,
 * so the page does not shrink and jump to the top */
export function listView(query: { data?: unknown; isLoading: boolean; isError: boolean }): "loading" | "error" | "list" {
    if (query.data) return "list"
    if (query.isError) return "error"
    return "loading"
}

export function sectionShown(state: HostState | undefined): boolean {
    return state?.available === true
}

/** Saving takes the fingerprint the preview showed, so a key that changed in between is refused */
export function saveBody(preview: RepoPreview, replaceId?: string): { url: string; fingerprint: string; replace?: true } {
    // trusting again overwrites the saved repo in one step, so a failed save leaves it as it was
    return replaceId ? { url: preview.url, fingerprint: preview.fingerprint, replace: true } : { url: preview.url, fingerprint: preview.fingerprint }
}

/** The old repo to remove once the save went through: only when it now lives under another address (another id) */
/** The preview is a repo that is saved already (and not blocked): adding it again would change nothing */
export function alreadyAdded(preview: RepoPreview | undefined, saved: StoredRepo[] | undefined, replaceId?: string): boolean {
    if (!preview || replaceId) return false
    return (saved ?? []).some(repo => repo.id === preview.id && !repo.blocked)
}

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
    if (status === 422 || status === 400) return t("No repo found at this address. Check the link.", "Unter dieser Adresse ist kein Repo. Prüf den Link.")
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
    /** crashed too often (routes CRASH_LIMIT): no settings, the list says so */
    broken?: boolean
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
            hasUpdate: own?.hasUpdate ?? false, compatible: listing.compatible, torrent: listing.torrent, ...(own?.broken ? { broken: true } : {}),
        })
    }
    for (const own of data.installed) {
        if (rows.has(own.pkg)) continue
        rows.set(own.pkg, {
            pkg: own.pkg, name: own.name, lang: own.lang, kind: own.kind, iconUrl: "", versionName: own.versionName,
            installed: true, hasUpdate: false, compatible: true, torrent: false, ...(own.broken ? { broken: true } : {}),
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

/** The language the list opens with: the app's own when it has rows, else English, else the first that has any */
export function startLanguage(rows: ExtensionRow[], kind: ExtensionKind, chips: LanguageChip[], own: string): string {
    return [own, "en", ...chips.map(chip => chip.language)].find(language => rowsFor(rows, kind, language).length > 0) ?? own
}

export function installProblem(status: number | undefined, t: Translate): string {
    if (status === 409) return t("The repo's signing key changed. Trust it again first.", "Der Signaturschlüssel des Repos hat sich geändert. Vertraue dem Repo zuerst erneut.")
    if (status === 400 || status === 422) return t("This extension cannot be installed.", "Diese Erweiterung kann nicht installiert werden.")
    if (status === 503) return t("This device cannot run APK extensions.", "Dieses Gerät kann keine APK-Erweiterungen ausführen.")
    return t("That did not work. Try again.", "Das hat nicht geklappt. Versuch es noch einmal.")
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

/** An install failure for the list; the probe load's "incompatible" names the class the app lacks */
export function installProblemOf(error: unknown, t: Translate): string {
    const response = (error as { response?: { status?: number; data?: { error?: unknown } } } | null)?.response
    const message = typeof response?.data?.error === "string" ? response.data.error : ""
    if (message.startsWith(UPDATE_KEPT_PREFIX)) return t("The update did not work. The old version is still installed.", "Das Update hat nicht geklappt. Die alte Version ist weiter installiert.")
    const at = message.indexOf(INCOMPATIBLE_PREFIX)
    if (at >= 0) {
        const name = message.slice(at + INCOMPATIBLE_PREFIX.length).trim()
        // the host's reason for an extension whose kind does not match its repo entry (ExtensionLoader.kt)
        const kinds = /^Kennzeichen (\w+), erwartet (\w+)$/.exec(name)
        if (kinds) {
            return kinds[1] === "manga"
                ? t("This is a manga extension, but the repo lists it as anime. It was not installed.", "Das ist eine Manga-Erweiterung, das Repo führt sie aber als Anime. Sie wurde nicht installiert.")
                : t("This is an anime extension, but the repo lists it as manga. It was not installed.", "Das ist eine Anime-Erweiterung, das Repo führt sie aber als Manga. Sie wurde nicht installiert.")
        }
        return name ? t(`Not compatible with this app version (${name})`, `Passt nicht zu dieser App-Version (${name})`) : t("Not compatible with this app version", "Passt nicht zu dieser App-Version")
    }
    if (message.includes("is not signed with the repo's key") || message.includes(": untrusted")) {
        return t("This APK is not signed with the repo's key. It was not installed.", "Diese APK ist nicht mit dem Schlüssel des Repos signiert. Sie wurde nicht installiert.")
    }
    return installProblem(response?.status, t)
}

export const preferenceKey = (sourceId: string, key: string) => `${sourceId}/${key}`

export function preferenceValues(data: SourceSettings[]): Record<string, PreferenceValue> {
    const values: Record<string, PreferenceValue> = {}
    for (const source of data) for (const pref of source.preferences) values[preferenceKey(source.sourceId, pref.key)] = pref.value
    return values
}

/** The settings whose value differs from what the host sent, in the order of the sheet */
export function changedPreferences(data: SourceSettings[], values: Record<string, PreferenceValue>): { sourceId: string; key: string; value: PreferenceValue }[] {
    const changes: { sourceId: string; key: string; value: PreferenceValue }[] = []
    for (const source of data) {
        for (const pref of source.preferences) {
            const value = values[preferenceKey(source.sourceId, pref.key)]
            if (value !== undefined && JSON.stringify(value) !== JSON.stringify(pref.value)) changes.push({ sourceId: source.sourceId, key: pref.key, value })
        }
    }
    return changes
}

/** The source's summary; "%s" (Android) becomes the names of the chosen entries */
export function summaryOf(pref: HostPreference, value: PreferenceValue): string | undefined {
    if (!pref.summary) return undefined
    if (!pref.summary.includes("%s")) return pref.summary
    const labels = (Array.isArray(value) ? value : [String(value)]).map(item => {
        const at = pref.entryValues?.indexOf(item) ?? -1
        return at >= 0 && pref.entries ? pref.entries[at] : item
    })
    return pref.summary.replace(/%s/g, labels.join(", "))
}

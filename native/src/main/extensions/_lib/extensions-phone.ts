import { Extension_Extension, Extension_InvalidExtension, ExtensionRepo_AllExtensions } from "@/api/generated/types"
import { LANGUAGES_LIST } from "@/main/manga/_lib/language-map"
import type { Translate } from "@/lib/app-language"
import orderBy from "lodash/orderBy"

/** Extension types the phone app can use. */
export type PhoneExtensionType = "onlinestream-provider" | "manga-provider" | "anime-torrent-provider" | "plugin" | "custom-source"

/** Content sources first: on a phone they are what extensions are installed for. */
export const PHONE_EXTENSION_TYPES: {
    type: PhoneExtensionType
    /** Name of the desktop marketplace tab; the first-run tutorial finds the filter by it */
    tabName: string
    en: string, de: string
    chipEn: string, chipDe: string
    oneEn: string, oneDe: string
    noneEn: string, noneDe: string
}[] = [
    { type: "onlinestream-provider", tabName: "Online Streaming", en: "Online streaming", de: "Online-Streaming", chipEn: "Streaming", chipDe: "Streaming", oneEn: "Streaming source", oneDe: "Streaming-Quelle", noneEn: "No streaming sources", noneDe: "Keine Streaming-Quellen" },
    { type: "manga-provider", tabName: "Manga", en: "Manga", de: "Manga", chipEn: "Manga", chipDe: "Manga", oneEn: "Manga source", oneDe: "Manga-Quelle", noneEn: "No manga sources", noneDe: "Keine Manga-Quellen" },
    { type: "anime-torrent-provider", tabName: "Anime Torrents", en: "Anime torrents", de: "Anime-Torrents", chipEn: "Torrents", chipDe: "Torrents", oneEn: "Torrent source", oneDe: "Torrent-Quelle", noneEn: "No torrent sources", noneDe: "Keine Torrent-Quellen" },
    { type: "plugin", tabName: "Plugins", en: "Plugins", de: "Plugins", chipEn: "Plugins", chipDe: "Plugins", oneEn: "Plugin", oneDe: "Plugin", noneEn: "No plugins", noneDe: "Keine Plugins" },
    { type: "custom-source", tabName: "Custom Sources", en: "Custom sources", de: "Eigene Quellen", chipEn: "Custom sources", chipDe: "Eigene Quellen", oneEn: "Custom source", oneDe: "Eigene Quelle", noneEn: "No custom sources", noneDe: "Keine eigenen Quellen" },
]

const phoneTypes = new Set<string>(PHONE_EXTENSION_TYPES.map(item => item.type))

export function isPhoneExtension(extension: Extension_Extension | undefined) {
    return !!extension && phoneTypes.has(extension.type)
}

/** What a marketplace may offer: 4.0 runs no plugins, so they are left out (installed ones stay listed to be removed). */
export const MARKETPLACE_EXTENSION_TYPES = PHONE_EXTENSION_TYPES.filter(item => item.type !== "plugin")

export function isMarketplaceExtension(extension: Extension_Extension | undefined) {
    return !!extension && extension.type !== "plugin" && phoneTypes.has(extension.type)
}

export function extensionTypeLabel(type: string, t: Translate) {
    const item = PHONE_EXTENSION_TYPES.find(item => item.type === type)
    return item ? t(item.oneEn, item.oneDe) : t("Anime torrents", "Anime-Torrents")
}

/** Language of the content an extension provides, in that language's own name. */
export function extensionLanguageLabel(lang: string | undefined, t: Translate) {
    if (!lang || lang.toLowerCase() === "multi") return t("Multiple languages", "Mehrere Sprachen")
    return LANGUAGES_LIST[lang.toLowerCase()]?.nativeName || lang.toUpperCase()
}

/** One line under the name: version, author and content language, or "Built-in". A plugin for no one language leaves it out. */
export function extensionMeta(extension: Extension_Extension | undefined, t: Translate) {
    if (!extension) return ""
    if (extension.manifestURI === "builtin") return t("Built-in", "Eingebaut")
    const several = !extension.lang || extension.lang.toLowerCase() === "multi"
    const lang = several && extension.type === "plugin" ? "" : extensionLanguageLabel(extension.lang, t)
    return [extension.version, extension.author, lang].filter(Boolean).join(" · ")
}

export function invalidReasonLabel(code: string | undefined, t: Translate) {
    switch (code) {
        case "invalid_manifest":
            return t("Manifest error", "Fehler im Manifest")
        case "invalid_semver_constraint":
            return t("Incompatible with this Seanime version", "Passt nicht zu dieser Seanime-Version")
        case "invalid_payload":
            return t("Invalid or incompatible code", "Code ungültig oder inkompatibel")
        case "plugin_permissions_not_granted":
            return t("Waiting for your permission", "Wartet auf deine Erlaubnis")
        default:
            return t("Could not be loaded", "Konnte nicht geladen werden")
    }
}

export type PermissionLine = { kind: "item", label: string, value: string } | { kind: "warning" | "text", text: string }

/** The server's permission text: "• Name: detail" lines are permissions, "* ..." lines are warnings. */
export function parsePermissionDescription(text: string | undefined): PermissionLine[] {
    return (text ?? "").split("\n").map(line => line.trim()).filter(Boolean).map((line): PermissionLine => {
        if (line.startsWith("•")) {
            const item = line.replace(/^•\s*/, "")
            const colon = item.indexOf(":")
            return colon > 0 ? { kind: "item", label: item.slice(0, colon).trim(), value: item.slice(colon + 1).trim() } : { kind: "item", label: item, value: "" }
        }
        if (line.startsWith("*")) return { kind: "warning", text: line.replace(/^\*\s*/, "") }
        return { kind: "text", text: line }
    })
}

/** Icons are shown from image files only, as on the desktop cards; anything else gets the first letter. */
export function isExtensionIconUrl(url: string | undefined) {
    return !!url && /\.(png|jpe?g|avif|webp|ico)(\?.*)?$/i.test(url) && hasPlainHost(url)
}

/** The host holds only letters, digits, dots and hyphens (or an IPv6 literal), an optional port, no user info */
export function hasPlainHost(url: string) {
    return /^https?:\/\/(?:[a-z0-9.-]+|\[[0-9a-f:.]+\])(?::\d{1,5})?(?:[/?#]|$)/i.test(url.trim())
}

function matchesExtensionSearch(extension: Extension_Extension | undefined, term: string) {
    const needle = term.trim().toLowerCase()
    if (!needle) return true
    return [extension?.name, extension?.description, extension?.id].some(value => value?.toLowerCase().includes(needle))
}

export function sortExtensions<T extends Extension_Extension>(extensions: T[]) {
    return orderBy(extensions, [extension => extension.name?.toLowerCase(), "id"])
}

export type InstalledGroup = { key: PhoneExtensionType | "disabled", en: string, de: string, items: Extension_Extension[] }

export type InstalledOverview = {
    /** Plugins waiting for the user to grant their permissions */
    permissions: Extension_InvalidExtension[]
    /** Extensions that failed to load */
    broken: Extension_InvalidExtension[]
    groups: InstalledGroup[]
    /** Every installed extension the phone can use, before the search */
    total: number
    /** Installed extensions with an update, before the search */
    updates: number
    /** Updates "Update all" may install (the others use unsafe flags) */
    safeUpdates: NonNullable<ExtensionRepo_AllExtensions["hasUpdate"]>
    /** Extensions that failed to load, wait for permissions or need their preferences filled in, before the search */
    attention: number
}

/** Types the app needs to stream and to read; their groups stay on the Installed tab when empty, with a way to add one. */
const CORE_EXTENSION_TYPES: string[] = ["onlinestream-provider", "manga-provider"]

/**
 * The phone Installed tab: what needs attention, then one group per type and the disabled ones, each sorted by name.
 * Streaming and manga keep their (empty) group unless a search is running or an installed APK source (`hostTypes`, the
 * type of each one) covers it; those count in `total` too. `coveredTypes` are types an APK source covered earlier on this
 * visit: their empty group stays away, so removing that source does not push the list down (tablet run 4.5.0 R1).
 */
export function getInstalledOverview(all: ExtensionRepo_AllExtensions | undefined, term: string, hostTypes: readonly string[] = [],
    coveredTypes: readonly string[] = []): InstalledOverview {
    const enabled = (all?.extensions ?? []).filter(isPhoneExtension)
    const disabled = (all?.disabledExtensions ?? []).filter(isPhoneExtension)
    const invalid = (all?.invalidExtensions ?? []).filter(item => !item.extension?.type || isPhoneExtension(item.extension))
    const ids = new Set([...enabled, ...disabled].map(extension => extension.id))
    const updates = (all?.hasUpdate ?? []).filter(update => ids.has(update.extensionID))
    const byId = (a: Extension_InvalidExtension, b: Extension_InvalidExtension) => a.id.localeCompare(b.id)
    const found = invalid.filter(item => matchesExtensionSearch(item.extension, term))

    return {
        permissions: found.filter(item => item.code === "plugin_permissions_not_granted").sort(byId),
        broken: found.filter(item => item.code !== "plugin_permissions_not_granted").sort(byId),
        groups: [
            ...PHONE_EXTENSION_TYPES.map(({ type, en, de }) => ({ key: type, en, de, items: sortExtensions(enabled.filter(extension => extension.type === type)) })),
            { key: "disabled" as const, en: "Turned off", de: "Ausgeschaltet", items: sortExtensions(disabled) },
        ].map(group => ({ ...group, items: group.items.filter(extension => matchesExtensionSearch(extension, term)) }))
            .filter(group => group.items.length > 0 || (!term.trim() && CORE_EXTENSION_TYPES.includes(group.key) && !hostTypes.includes(group.key) && !coveredTypes.includes(group.key))),
        total: enabled.length + disabled.length + invalid.length + hostTypes.length,
        updates: updates.length,
        safeUpdates: updates.filter(update => !all?.unsafeExtensions?.[update.extensionID]),
        attention: invalid.length + (all?.invalidUserConfigExtensions ?? []).filter(item => ids.has(item.id)).length,
    }
}

export type MarketplaceFilters = { type: string, language: string, search: string }

/**
 * Marketplace entries the phone can use, narrowed by type, content language and search. Extensions in the app's
 * language come first, then those with several languages, then the rest; each by name.
 */
export function filterMarketplace(extensions: Extension_Extension[] | undefined, filters: MarketplaceFilters, appLanguage = "en", adultLast = false) {
    return orderBy((extensions ?? []).filter(isPhoneExtension)
            .filter(extension => filters.type === "all" || extension.type === filters.type)
            .filter(extension => filters.language === "all" || languageKey(extension.lang) === languageKey(filters.language))
            .filter(extension => matchesExtensionSearch(extension, filters.search)),
        [extension => adultLast && isAdultExtension(extension) ? 1 : 0, extension => languageRank(extension.lang, appLanguage),
            extension => extension.name?.toLowerCase(), "id"])
}

/**
 * A language code reduced to its base, so regional and script variants compare equal: "pt-BR" and "pt" give "pt",
 * "zh-Hans" and "zh" give "zh". "kr" (the country code some sources use for Korean) gives "ko". "multi" (several
 * languages) stays as it is, no code gives "".
 */
export function languageKey(lang?: string | null) {
    const key = (lang ?? "").trim().toLowerCase().replace(/_/g, "-").split("-")[0]
    return key === "kr" ? "ko" : key
}

/** Where a source sorts for a user of the app language: 0 their language, 1 any or several languages, 2 another one */
export function languageRank(extensionLang: string | null | undefined, appLanguage: string) {
    const key = languageKey(extensionLang)
    if (!key || key === "multi") return 1
    return key === languageKey(appLanguage) ? 0 : 2
}

/** Entries marked as adult in their name ("(18+)"), the marketplace data has no field for it */
export function isAdultExtension(extension: Pick<Extension_Extension, "name">) {
    return /18\s?\+|\bnsfw\b|\badults? only\b/i.test(extension.name ?? "")
}

/** Short form of a repository URL: owner/repository on GitHub (its host says nothing), else the host and the file name. */
export function shortRepositoryUrl(url: string) {
    try {
        const parsed = new URL(url)
        const parts = parsed.pathname.split("/").filter(Boolean).map(decodeURIComponent)
        if (["raw.githubusercontent.com", "github.com"].includes(parsed.host) && parts.length >= 2) return `${parts[0]}/${parts[1]}`
        const file = parts.at(-1)
        return file ? `${parsed.host} · ${file}` : parsed.host
    } catch {
        return url
    }
}

/** What the page says is installed: the extensions and the stream addons, which it lists too */
export function installedCount(overview: Pick<InstalledOverview, "total">, addons: readonly unknown[] | undefined): number {
    return overview.total + (addons?.length ?? 0)
}

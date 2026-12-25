import { ExtensionRepo_MangaProviderExtensionItem, Manga_MangaEntryPreference, Manga_MangaPreferences } from "@/api/generated/types"

export type MangaEntryFilters = { scanlators: string[], language: string }

type Sources = ExtensionRepo_MangaProviderExtensionItem[] | undefined

const isInstalled = (extensions: Sources, provider: string | undefined) => !!extensions?.some(extension => extension.id === provider)

/** The app keeps one flat map ("mediaId$source"), the server one entry per manga. */
export function toMangaPreferences(providers: Record<string, string>, filters: Record<string, MangaEntryFilters>): Manga_MangaPreferences {
    const entries: Record<number, Manga_MangaEntryPreference> = {}
    for (const [mediaId, provider] of Object.entries(providers)) entries[Number(mediaId)] = { provider, filters: {} }

    for (const [key, filter] of Object.entries(filters)) {
        const split = key.indexOf("$")
        const mediaId = Number(key.slice(0, Math.max(split, 0)))
        const provider = key.slice(split + 1)
        if (!Number.isInteger(mediaId) || mediaId <= 0 || !provider) continue
        const entry = entries[mediaId] ??= { provider: "" }
        entry.filters = { ...entry.filters, [provider]: withFilterDefaults(filter) }
    }
    return { entries }
}

export function fromMangaPreferences(preferences: Manga_MangaPreferences) {
    const providers: Record<string, string> = {}
    const filters: Record<string, MangaEntryFilters> = {}
    for (const [mediaId, entry] of Object.entries(preferences.entries ?? {})) {
        if (entry.provider) providers[mediaId] = entry.provider
        for (const [provider, filter] of Object.entries(entry.filters ?? {})) filters[`${mediaId}$${provider}`] = withFilterDefaults(filter)
    }
    return { providers, filters }
}

function withFilterDefaults(filter: Partial<MangaEntryFilters> | null | undefined): MangaEntryFilters {
    return { scanlators: filter?.scanlators ?? [], language: filter?.language ?? "" }
}

/** Per manga the filter of its chosen source, if that source has translators or languages to pick from */
export function getActiveMangaFilters(
    storedFilters: Record<string, MangaEntryFilters>,
    selectedProviders: Record<string, string>,
    extensions: Sources,
): Record<string, MangaEntryFilters> {
    const filterable = new Set(extensions
        ?.filter(({ settings }) => settings?.supportsMultiScanlator || settings?.supportsMultiLanguage)
        .map(extension => extension.id))
    const active: Record<string, MangaEntryFilters> = {}
    for (const [mediaId, provider] of Object.entries(selectedProviders)) {
        const filter = storedFilters[`${mediaId}$${provider}`]
        if (filter && filterable.has(provider)) active[mediaId] = filter
    }
    return active
}

export function defaultMangaProvider(savedDefault: string | undefined, extensions: Sources): string | null {
    if (savedDefault && isInstalled(extensions, savedDefault)) return savedDefault
    return extensions?.[0]?.id ?? null
}

/**
 * The source a manga is read from. The stand-in for a missing source is only worked out, never saved: a source that is
 * turned off, removed or did not load once must not cost the choice, which counts again as soon as the source is back.
 */
export function activeMangaProvider(stored: string | undefined, savedDefault: string | undefined, extensions: Sources): string | null {
    if (!stored) return null
    if (!extensions?.length || isInstalled(extensions, stored)) return stored
    return defaultMangaProvider(savedDefault, extensions) ?? stored
}

/** The same for every manga; the given object itself while nothing needs a stand-in, so effects do not run again. */
export function activeMangaProviders(stored: Record<string, string>, savedDefault: string | undefined, extensions: Sources): Record<string, string> {
    const fallback = defaultMangaProvider(savedDefault, extensions)
    return (extensions && fallback && withInstalledProviders(stored, extensions, fallback)) || stored
}

/** Replaces sources that are not installed; null when all are. */
export function withInstalledProviders(
    stored: Record<string, string>,
    extensions: ExtensionRepo_MangaProviderExtensionItem[],
    fallback: string,
): Record<string, string> | null {
    const installed = new Set(extensions.map(extension => extension.id))
    const entries = Object.entries(stored)
    if (entries.every(([, provider]) => installed.has(provider))) return null
    return Object.fromEntries(entries.map(([mediaId, provider]) => [mediaId, installed.has(provider) ? provider : fallback]))
}

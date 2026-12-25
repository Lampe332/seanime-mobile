import { useSeaQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { ExtensionRepo_MangaProviderExtensionItem, Manga_MangaEntryPreference, Manga_MangaPreferences } from "@/api/generated/types"
import { useListMangaProviderExtensions } from "@/api/hooks/extensions.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { atomWithStorage } from "@/lib/storage"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"
import { atom, useAtom, useAtomValue, useStore } from "jotai"
import React from "react"
import { activeMangaProvider, activeMangaProviders, defaultMangaProvider, getActiveMangaFilters, MangaEntryFilters } from "./manga-preferences"

export type { MangaEntryFilters }

type Sources = ExtensionRepo_MangaProviderExtensionItem[] | undefined
type MangaId = Nullish<string | number>

/** media id → source id */
export const __manga_entryProviderAtom = atomWithStorage<Record<string, string>>("sea-manga-entry-provider", {})

/** "mediaId$source" → filters */
export const __manga_entryFiltersAtom = atomWithStorage<Record<string, MangaEntryFilters>>("sea-manga-entry-filters", {})

/** True once both maps above hold the server's state (manga-preferences-sync.tsx) */
export const __manga_preferencesHydratedAtom = atom(false)

const NO_FILTERS: MangaEntryFilters = { scanlators: [], language: "" }

type PreferenceChange = { provider?: string, filter?: MangaEntryFilters & { provider: string } }

/** Sends one manga's choice to the server; the callers have already set it locally. */
function useSavePreference() {
    const { seaFetch } = useSeaQuery()
    const queryClient = useQueryClient()

    return async (mediaId: string, change: PreferenceChange) => {
        const { endpoint, methods } = API_ENDPOINTS.MANGA.PatchMangaPreference
        const queryKey = [API_ENDPOINTS.MANGA.GetMangaPreferences.key]
        try {
            const saved = await seaFetch<Manga_MangaEntryPreference>(endpoint.replace("{mediaId}", mediaId), methods[0], change)
            if (!saved) return
            queryClient.setQueryData<Manga_MangaPreferences>(queryKey, current => ({
                ...current,
                entries: { ...current?.entries, [Number(mediaId)]: saved },
            }))
        }
        catch {
            toast.error(tr("Could not save your choice for this manga", "Deine Auswahl für diesen Manga konnte nicht gespeichert werden"))
            void queryClient.invalidateQueries({ queryKey })
        }
    }
}

/** The sources by name with the server's default. `sources` stays undefined until the default is known, so nothing is replaced too early. */
function useSources(extensions: Sources) {
    const serverStatus = useServerStatus()
    const byName = React.useMemo(() => extensions && [...extensions].sort((a, b) => a.name.localeCompare(b.name)), [extensions])
    return {
        sources: serverStatus ? byName : undefined,
        savedDefault: serverStatus?.settings?.manga?.defaultMangaProvider,
    }
}

/** The sources of all manga at once */
export function useStoredMangaProviders(extensions: Sources) {
    const [storedProviders, setStoredProviders] = useAtom(__manga_entryProviderAtom)
    const { sources, savedDefault } = useSources(extensions)
    const save = useSavePreference()

    const activeProviders = React.useMemo(() => activeMangaProviders(storedProviders, savedDefault, sources), [storedProviders, savedDefault, sources])

    function apply(next: Record<string, string>, changedIds: string[]) {
        setStoredProviders(next)
        for (const mediaId of changedIds) void save(mediaId, { provider: next[mediaId] })
    }

    return {
        storedProviders,
        activeProviders,
        overwriteStoredProviders: (providers: Record<string, string>) => apply(providers, Object.keys(providers)),
        overwriteStoredProvidersWith: (providerId: string) => {
            if (!extensions?.some(extension => extension.id === providerId)) return
            const mediaIds = Object.keys(storedProviders)
            apply(Object.fromEntries(mediaIds.map(id => [id, providerId])), mediaIds.filter(id => storedProviders[id] !== providerId))
        },
    }
}

/** The source of one manga; a manga opened for the first time gets the default one. */
export function useSelectedMangaProvider(mId: MangaId) {
    const store = useStore()
    const { data: extensions } = useListMangaProviderExtensions()
    const { sources, savedDefault } = useSources(extensions)
    const hydrated = useAtomValue(__manga_preferencesHydratedAtom)
    const stored = useAtomValue(__manga_entryProviderAtom)[String(mId)]
    const save = useSavePreference()

    function setSelectedProvider({ mId, provider }: { mId: MangaId, provider: string }) {
        if (!mId) return
        store.set(__manga_entryProviderAtom, current => ({ ...current, [String(mId)]: provider }))
        void save(String(mId), { provider })
    }

    // before the first paint, so the page does not flash "no source"
    React.useLayoutEffect(() => {
        const provider = hydrated ? defaultMangaProvider(savedDefault, sources) : null
        // read from the store: several components of a manga page use this hook, only the first one saves
        if (!mId || !provider || store.get(__manga_entryProviderAtom)[String(mId)]) return
        setSelectedProvider({ mId, provider })
    }, [mId, stored, hydrated, sources, savedDefault])

    const selectedProvider = activeMangaProvider(stored, savedDefault, sources)
    return {
        selectedExtension: extensions?.find(extension => extension.id === selectedProvider),
        selectedProvider,
        setSelectedProvider,
    }
}

/** Translator and language of one manga at its source */
export function useSelectedMangaFilters(
    mId: MangaId,
    selectedExtension: Nullish<ExtensionRepo_MangaProviderExtensionItem>,
    selectedProvider: Nullish<string>,
    isLoaded: boolean,
) {
    const store = useStore()
    const hydrated = useAtomValue(__manga_preferencesHydratedAtom)
    const storedFilters = useAtomValue(__manga_entryFiltersAtom)
    const save = useSavePreference()

    const key = mId && selectedProvider ? `${mId}$${selectedProvider}` : null
    const stored = key ? storedFilters[key] : undefined
    const filterable = !!(selectedExtension?.settings?.supportsMultiScanlator || selectedExtension?.settings?.supportsMultiLanguage)

    React.useLayoutEffect(() => {
        if (!isLoaded || !hydrated || !key || stored || !filterable) return
        store.set(__manga_entryFiltersAtom, current => ({ [key]: NO_FILTERS, ...current }))
    }, [isLoaded, hydrated, key, stored, filterable, store])

    function change(mediaId: MangaId, field: Partial<MangaEntryFilters>) {
        if (!mediaId || !selectedProvider) return
        const changedKey = `${mediaId}$${selectedProvider}`
        const filters = { ...NO_FILTERS, ...store.get(__manga_entryFiltersAtom)[changedKey], ...field }
        store.set(__manga_entryFiltersAtom, current => ({ ...current, [changedKey]: filters }))
        void save(String(mediaId), { filter: { provider: selectedProvider, ...filters } })
    }

    return {
        selectedFilters: stored ?? NO_FILTERS,
        setSelectedScanlator: ({ mId, scanlators }: { mId: MangaId, scanlators: string[] }) => change(mId, { scanlators }),
        setSelectedLanguage: ({ mId, language }: { mId: MangaId, language: string }) => change(mId, { language }),
    }
}

/** The filters of all manga at their sources, by media id */
export function useStoredMangaFilters(extensions: Sources, selectedProviders: Record<string, string>) {
    const filters = useAtomValue(__manga_entryFiltersAtom)
    const storedFilters = React.useMemo(() => getActiveMangaFilters(filters, selectedProviders, extensions), [filters, selectedProviders, extensions])
    return { storedFilters }
}

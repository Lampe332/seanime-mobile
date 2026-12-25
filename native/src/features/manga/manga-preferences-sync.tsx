import { API_ENDPOINTS } from "@/api/endpoints"
import { MangaPreferences, MangaSourceRefresh } from "@/api/types"
import { useStoredMangaPreferences, useMangaSourceRefresh, useImportMangaPreferences } from "@/api/hooks/manga.hooks"
import { WSEvents } from "@/lib/server/ws-events"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { useQueryClient } from "@tanstack/react-query"
import { useStore } from "jotai"
import React from "react"
import { mangaEntryFiltersAtom, mangaEntryProviderAtom, mangaPreferencesHydratedAtom } from "./logic/use-manga-selected-provider"
import { fromMangaPreferences, toMangaPreferences } from "./logic/manga-preferences"

const PREFERENCES_KEY = [API_ENDPOINTS.MANGA.GetMangaPreferences.key]

/**
 * Source and filters per manga live on the server (Seanime 3.10+). The app hands in what it had saved itself once, then
 * mirrors the server. "Continue reading" and the source refresh wait for the hydrated flag, so they never act on a
 * source the server has already changed.
 */
export function MangaPreferencesSync() {
    const store = useStore()
    const queryClient = useQueryClient()
    const { data } = useStoredMangaPreferences()
    const { mutate: importPreferences, isPending: isImporting } = useImportMangaPreferences()
    const [ownPreferences] = React.useState(() => toMangaPreferences(store.get(mangaEntryProviderAtom), store.get(mangaEntryFiltersAtom)))
    const importStarted = React.useRef(false)

    React.useEffect(() => {
        function apply(preferences: MangaPreferences) {
            const { providers, filters } = fromMangaPreferences(preferences)
            store.set(mangaEntryProviderAtom, providers)
            store.set(mangaEntryFiltersAtom, filters)
            store.set(mangaPreferencesHydratedAtom, true)
        }

        if (!data) return
        if (importStarted.current) {
            if (!isImporting) apply(data)
            return
        }
        importStarted.current = true
        importPreferences(ownPreferences, {
            onSuccess: merged => {
                queryClient.setQueryData(PREFERENCES_KEY, merged ?? data)
                apply(merged ?? data)
            },
            // the end of the import runs this effect again, which applies the server's state
            onError: () => store.set(mangaPreferencesHydratedAtom, false),
        })
    }, [data, isImporting])

    useWebsocketMessageListener({
        type: WSEvents.MANGA_PREFERENCES_UPDATED,
        onMessage: () => void queryClient.invalidateQueries({ queryKey: PREFERENCES_KEY }),
    })

    return null
}

/** Reloads what a finished source refresh changed. */
export function MangaSourceRefreshSync() {
    const queryClient = useQueryClient()
    const { data: job } = useMangaSourceRefresh()
    const handledJobId = React.useRef<string | null>(null)

    useWebsocketMessageListener<MangaSourceRefresh>({
        type: WSEvents.MANGA_SOURCE_REFRESH_UPDATED,
        onMessage: update => void queryClient.setQueryData([API_ENDPOINTS.MANGA.GetMangaSourceRefresh.key], update),
    })

    React.useEffect(() => {
        if (!job || !["completed", "cancelled", "failed"].includes(job.status) || handledJobId.current === job.id) return
        handledJobId.current = job.id
        const reload = (key: string) => queryClient.invalidateQueries({ queryKey: [key] })
        void (async () => {
            // the choices first: the chapter queries depend on them
            await reload(API_ENDPOINTS.MANGA.GetMangaPreferences.key)
            await Promise.all([
                reload(API_ENDPOINTS.MANGA.GetMangaLatestChapterNumbersMap.key),
                reload(API_ENDPOINTS.MANGA.GetMangaEntryChapters.key),
                reload(API_ENDPOINTS.MANGA.GetMangaEntryPages.key),
            ])
        })()
    }, [job, queryClient])

    return null
}

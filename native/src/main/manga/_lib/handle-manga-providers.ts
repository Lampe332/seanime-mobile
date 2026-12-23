import { useListMangaProviderExtensions } from "@/api/hooks/extensions.hooks"
import { useAppLanguage, useTr } from "@/lib/app-language"
import { mangaSourceOptions } from "@/main/manga/_lib/manga-source-name"
import React from "react"

export function useHandleMangaProviderExtensions() {

    const { data: providerExtensions, isLoading: providersLoading } = useListMangaProviderExtensions()
    const t = useTr()
    const language = useAppLanguage()
    const providerOptions = React.useMemo(() => mangaSourceOptions(providerExtensions, t, language), [providerExtensions, t, language])

    return {
        providerExtensions: providerExtensions,
        providerExtensionsLoading: providersLoading,
        providerOptions,
    }

}

import { useMangaSources } from "@/api/hooks/extensions.hooks"
import { useAppLanguage, useTr } from "@/lib/language/app-language"
import { mangaSourceOptions } from "@/features/manga/logic/manga-source-name"
import React from "react"

export function useHandleMangaProviderExtensions() {

    const { data: providerExtensions, isLoading: providersLoading } = useMangaSources()
    const t = useTr()
    const language = useAppLanguage()
    const providerOptions = React.useMemo(() => mangaSourceOptions(providerExtensions, t, language), [providerExtensions, t, language])

    return {
        providerExtensions: providerExtensions,
        providerExtensionsLoading: providersLoading,
        providerOptions,
    }

}

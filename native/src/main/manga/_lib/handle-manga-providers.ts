import { useListMangaProviderExtensions } from "@/api/hooks/extensions.hooks"

export function useHandleMangaProviderExtensions() {

    const { data: providerExtensions, isLoading: providersLoading } = useListMangaProviderExtensions()

    return {
        providerExtensions: providerExtensions,
        providerExtensionsLoading: providersLoading,
        providerOptions: (providerExtensions ?? []).map(provider => ({
            label: provider.name,
            value: provider.id,
        })).sort((a, b) => a.label.localeCompare(b.label)),

    }

}

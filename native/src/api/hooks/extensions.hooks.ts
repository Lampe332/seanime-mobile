import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type {
    FetchExternalExtensionData_Variables,
    GrantPluginPermissions_Variables,
    InstallExternalExtension_Variables,
    InstallExternalExtensionRepository_Variables,
    ReloadExternalExtension_Variables,
    SaveExtensionUserConfig_Variables,
    SetExternalExtensionDisabled_Variables,
    SetPluginSettingsPinnedTrays_Variables,
    UninstallExternalExtension_Variables,
    UpdateExtensionCode_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type {
    Extension_Extension,
    ExtensionRepo_AllExtensions,
    ExtensionRepo_AnimeTorrentProviderExtensionItem,
    ExtensionRepo_CustomSourceExtensionItem,
    ExtensionRepo_ExtensionInstallResponse,
    ExtensionRepo_ExtensionUserConfig,
    ExtensionRepo_MangaProviderExtensionItem,
    ExtensionRepo_OnlinestreamProviderExtensionItem,
    ExtensionRepo_PluginEpisodeTabExtensionItem,
    ExtensionRepo_RepositoryInstallResponse,
    ExtensionRepo_StoredPluginSettingsData,
    ExtensionRepo_UpdateData,
} from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import type { CheckAnswer, CheckBody } from "@/core/extensions/manage/check"
import { tr } from "@/lib/app-language"
import { onlyWithServer } from "@/lib/server/without-server"
import type { Nullish } from "@/types/common"
import { useQueryClient } from "@tanstack/react-query"

const { EXTENSIONS } = API_ENDPOINTS

/*
 * Lists
 */

export function useGetAllExtensions(withUpdates: boolean) {
    return useCoreQuery<ExtensionRepo_AllExtensions>(EXTENSIONS.GetAllExtensions, { key: [withUpdates], data: { withUpdates }, gcTime: 0 })
}

export function useListExtensionData() {
    return useCoreQuery<Extension_Extension[]>(EXTENSIONS.ListExtensionData)
}

export function useListMangaProviderExtensions() {
    return useCoreQuery<ExtensionRepo_MangaProviderExtensionItem[]>(EXTENSIONS.ListMangaProviderExtensions)
}

export function useListOnlinestreamProviderExtensions() {
    return useCoreQuery<ExtensionRepo_OnlinestreamProviderExtensionItem[]>(EXTENSIONS.ListOnlinestreamProviderExtensions)
}

export function useListCustomSourceExtensions() {
    return useCoreQuery<ExtensionRepo_CustomSourceExtensionItem[]>(EXTENSIONS.ListCustomSourceExtensions)
}

export function useAnimeListTorrentProviderExtensions(enabled = true) {
    return useCoreQuery<ExtensionRepo_AnimeTorrentProviderExtensionItem[]>(EXTENSIONS.ListAnimeTorrentProviderExtensions, { enabled })
}

export function useListAnimeEntryEpisodeTabExtensions() {
    return useCoreQuery<ExtensionRepo_PluginEpisodeTabExtensionItem[]>(EXTENSIONS.ListAnimeEntryEpisodeTabExtensions, { enabled: onlyWithServer() })
}

export function useListDevelopmentModeExtensions() {
    return useCoreQuery<Extension_Extension[]>(EXTENSIONS.ListDevelopmentModeExtensions, { enabled: onlyWithServer() })
}

export function useGetExtensionUpdateData() {
    return useCoreQuery<ExtensionRepo_UpdateData[]>(EXTENSIONS.GetExtensionUpdateData)
}

export function useGetMarketplaceExtensions(marketplaceUrl?: string, enabled = true) {
    const { endpoint, ...route } = EXTENSIONS.GetMarketplaceExtensions
    const query = marketplaceUrl ? `?marketplace=${encodeURIComponent(marketplaceUrl)}` : ""
    return useCoreQuery<Extension_Extension[]>({ ...route, endpoint: endpoint + query }, {
        key: [marketplaceUrl],
        enabled,
        // the host was already given the core's whole wait (MARKETPLACE_TIMEOUT_MS)
        retry: false,
        // the screens explain it themselves (finding S22 4.5.0 R3)
        muteError: true,
    })
}

/*
 * Install, update, remove. The lists follow through the core's events, not from here.
 */

export function useFetchExternalExtensionData(id: Nullish<string>) {
    return useCoreMutation<Extension_Extension, FetchExternalExtensionData_Variables>(EXTENSIONS.FetchExternalExtensionData, { key: [id] })
}

export function useInstallExternalExtension() {
    return useCoreMutation<ExtensionRepo_ExtensionInstallResponse, InstallExternalExtension_Variables>(EXTENSIONS.InstallExternalExtension)
}

/** Tries a source without installing it; the screen reports a failure itself */
export function useCheckExternalExtension() {
    return useCoreMutation<CheckAnswer, CheckBody>(EXTENSIONS.CheckExternalExtension, { onError: () => undefined })
}

export type RepositoryInstallAnswer = ExtensionRepo_RepositoryInstallResponse & { failed?: { name: string, reason: string }[] }

export function useInstallExternalExtensionRepository() {
    return useCoreMutation<RepositoryInstallAnswer, InstallExternalExtensionRepository_Variables>(EXTENSIONS.InstallExternalExtensionRepository)
}

/** No toast: the sheet names the extension itself */
export function useUninstallExternalExtension() {
    return useCoreMutation<boolean, UninstallExternalExtension_Variables>(EXTENSIONS.UninstallExternalExtension)
}

export function useReloadExternalExtension() {
    return useCoreMutation<boolean, ReloadExternalExtension_Variables>(EXTENSIONS.ReloadExternalExtension, {
        reload: [EXTENSIONS.ListDevelopmentModeExtensions, EXTENSIONS.GetPluginSettings],
        message: () => tr("Extension reloaded", "Erweiterung neu geladen"),
    })
}

export function useSetExternalExtensionDisabled() {
    return useCoreMutation<boolean, SetExternalExtensionDisabled_Variables>(EXTENSIONS.SetExternalExtensionDisabled, {
        message: ({ disabled }) => disabled
            ? tr("Extension disabled.", "Erweiterung ausgeschaltet.")
            : tr("Extension enabled.", "Erweiterung eingeschaltet."),
    })
}

/*
 * Code and settings of one extension
 */

export function useGetExtensionPayload(id: string) {
    return useCoreQuery<string>(EXTENSIONS.GetExtensionPayload, { id })
}

export function useUpdateExtensionCode() {
    return useCoreMutation<boolean, UpdateExtensionCode_Variables>(EXTENSIONS.UpdateExtensionCode, {
        message: () => tr("Extension updated", "Erweiterung aktualisiert"),
    })
}

export function useGetExtensionUserConfig(id: string) {
    return useCoreQuery<ExtensionRepo_ExtensionUserConfig>(EXTENSIONS.GetExtensionUserConfig, { id, gcTime: 0 })
}

export function useSaveExtensionUserConfig() {
    const queryClient = useQueryClient()
    return useCoreMutation<boolean, SaveExtensionUserConfig_Variables>(EXTENSIONS.SaveExtensionUserConfig, {
        onSuccess: (_data, { id, version, values }) => {
            // the core sends no event after saving: without this the form still counts as changed (finding D3-1, 4.6.1)
            queryClient.setQueryData<ExtensionRepo_ExtensionUserConfig>(
                [EXTENSIONS.GetExtensionUserConfig.key, id],
                old => old && { ...old, savedUserConfig: { version, values } },
            )
            toast.success(tr("Settings saved", "Einstellungen gespeichert"))
        },
    })
}

/*
 * Plugins
 */

export function useGetPluginSettings() {
    return useCoreQuery<ExtensionRepo_StoredPluginSettingsData>(EXTENSIONS.GetPluginSettings, { enabled: onlyWithServer() })
}

export function useSetPluginSettingsPinnedTrays() {
    return useCoreMutation<boolean, SetPluginSettingsPinnedTrays_Variables>(EXTENSIONS.SetPluginSettingsPinnedTrays, {
        reload: [EXTENSIONS.GetPluginSettings],
    })
}

export function useGrantPluginPermissions() {
    const reload = useReload()
    return useCoreMutation<boolean, GrantPluginPermissions_Variables>(EXTENSIONS.GrantPluginPermissions, {
        onSuccess: async granted => {
            if (!granted) return
            toast.success(tr("Plugin permissions granted", "Plugin-Berechtigungen erteilt"))
            await reload(EXTENSIONS.GetPluginSettings, EXTENSIONS.GetAllExtensions)
        },
    })
}

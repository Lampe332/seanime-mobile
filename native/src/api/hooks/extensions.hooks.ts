import { useServerMutation, useServerQuery } from "@/api/client/requests"
import {
    FetchExternalExtensionData_Variables,
    GetAllExtensions_Variables,
    GrantPluginPermissions_Variables,
    InstallExternalExtension_Variables,
    InstallExternalExtensionRepository_Variables,
    ReloadExternalExtension_Variables,
    RunExtensionPlaygroundCode_Variables,
    SaveExtensionUserConfig_Variables,
    SetExternalExtensionDisabled_Variables,
    SetPluginSettingsPinnedTrays_Variables,
    UninstallExternalExtension_Variables,
    UpdateExtensionCode_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import {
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
    Nullish,
    RunPlaygroundCodeResponse,
} from "@/api/generated/types"
import type { CheckAnswer, CheckBody } from "@/core/extensions/manage/check"
import { useQueryClient } from "@tanstack/react-query"
import { atom } from "jotai"
import { useAtom } from "jotai/react"
import React from "react"
import { toast } from "@/components/ui/toast/toast-store"
import { onlyWithServer } from "@/lib/server/without-server"
import { tr } from "@/lib/app-language"

const pluginWithIssuesCountAtom = atom(0)

export function usePluginWithIssuesCount() {
    const [count] = useAtom(pluginWithIssuesCountAtom)
    return count
}

export function useGetAllExtensions(withUpdates: boolean) {
    const { data, ...rest } = useServerQuery<ExtensionRepo_AllExtensions, GetAllExtensions_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.GetAllExtensions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.GetAllExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.GetAllExtensions.key, withUpdates],
        data: {
            withUpdates: withUpdates,
        },
        gcTime: 0,
        enabled: true,
    })

    const [, setCount] = useAtom(pluginWithIssuesCountAtom)
    React.useEffect(() => {
        setCount((data?.invalidExtensions ?? []).length + (data?.invalidUserConfigExtensions ?? []).length)
    }, [data])

    return { data, ...rest }
}

export function useFetchExternalExtensionData(id: Nullish<string>) {
    return useServerMutation<Extension_Extension, FetchExternalExtensionData_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.FetchExternalExtensionData.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.FetchExternalExtensionData.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.FetchExternalExtensionData.key, id],
        onSuccess: async () => {

        },
    })
}

export function useInstallExternalExtension() {
    return useServerMutation<ExtensionRepo_ExtensionInstallResponse, InstallExternalExtension_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.InstallExternalExtension.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.InstallExternalExtension.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.InstallExternalExtension.key],
        onSuccess: async () => {
            // DEVNOTE: No need to refetch, the websocket listener will do it
        },
    })
}

/**
 * Loads a marketplace extension for one search and says if it works (core/extensions/manage/check.ts); nothing is
 * installed, so no list is refreshed. The screen says what went wrong itself, so the mutation's own toast is off.
 */
export function useCheckExternalExtension() {
    return useServerMutation<CheckAnswer, CheckBody>({
        endpoint: API_ENDPOINTS.EXTENSIONS.CheckExternalExtension.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.CheckExternalExtension.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.CheckExternalExtension.key],
        onError: () => undefined,
    })
}

/** The core's answer also lists the extensions that could not be installed (core/extensions/manage/install.ts) */
export type RepositoryInstallAnswer = ExtensionRepo_RepositoryInstallResponse & { failed?: { name: string, reason: string }[] }

export function useInstallExternalExtensionRepository() {
    return useServerMutation<RepositoryInstallAnswer, InstallExternalExtensionRepository_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.InstallExternalExtensionRepository.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.InstallExternalExtensionRepository.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.InstallExternalExtensionRepository.key],
        onSuccess: async () => {

        },
    })
}

export function useUninstallExternalExtension() {
    return useServerMutation<boolean, UninstallExternalExtension_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.UninstallExternalExtension.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.UninstallExternalExtension.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.UninstallExternalExtension.key],
        // DEVNOTE: No need to refetch, the websocket listener will do it; the sheet names the extension in its toast
    })
}

export function useGetExtensionPayload(id: string) {
    return useServerQuery<string>({
        endpoint: API_ENDPOINTS.EXTENSIONS.GetExtensionPayload.endpoint.replace("{id}", id),
        method: API_ENDPOINTS.EXTENSIONS.GetExtensionPayload.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.GetExtensionPayload.key, id],
        enabled: true,
    })
}

export function useUpdateExtensionCode() {
    return useServerMutation<boolean, UpdateExtensionCode_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.UpdateExtensionCode.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.UpdateExtensionCode.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.UpdateExtensionCode.key],
        onSuccess: async () => {
            // DEVNOTE: No need to refetch, the websocket listener will do it
            toast.success(tr("Extension updated", "Erweiterung aktualisiert"))
        },
    })
}

export function useListExtensionData() {
    return useServerQuery<Array<Extension_Extension>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ListExtensionData.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ListExtensionData.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.ListExtensionData.key],
        enabled: true,
    })
}

export function useListMangaProviderExtensions() {
    return useServerQuery<Array<ExtensionRepo_MangaProviderExtensionItem>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ListMangaProviderExtensions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ListMangaProviderExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.ListMangaProviderExtensions.key],
        enabled: true,
    })
}

export function useListOnlinestreamProviderExtensions() {
    return useServerQuery<Array<ExtensionRepo_OnlinestreamProviderExtensionItem>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ListOnlinestreamProviderExtensions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ListOnlinestreamProviderExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.ListOnlinestreamProviderExtensions.key],
        enabled: true,
    })
}

export function useListCustomSourceExtensions() {
    return useServerQuery<Array<ExtensionRepo_CustomSourceExtensionItem>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ListCustomSourceExtensions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ListCustomSourceExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.ListCustomSourceExtensions.key],
        enabled: true,
    })
}

export function useAnimeListTorrentProviderExtensions(enabled = true) {
    return useServerQuery<Array<ExtensionRepo_AnimeTorrentProviderExtensionItem>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ListAnimeTorrentProviderExtensions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ListAnimeTorrentProviderExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.ListAnimeTorrentProviderExtensions.key],
        enabled,
    })
}

export function useListAnimeEntryEpisodeTabExtensions() {
    return useServerQuery<Array<ExtensionRepo_PluginEpisodeTabExtensionItem>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ListAnimeEntryEpisodeTabExtensions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ListAnimeEntryEpisodeTabExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.ListAnimeEntryEpisodeTabExtensions.key],
        // plugin tabs for the settings' episode source choice (plugins live in the server): no screen of its own
        enabled: onlyWithServer(),
    })
}

export function useRunExtensionPlaygroundCode() {
    return useServerMutation<RunPlaygroundCodeResponse, RunExtensionPlaygroundCode_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.RunExtensionPlaygroundCode.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.RunExtensionPlaygroundCode.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.RunExtensionPlaygroundCode.key],
        onSuccess: async () => {

        },
    })
}

export function useGetExtensionUserConfig(id: string) {
    return useServerQuery<ExtensionRepo_ExtensionUserConfig>({
        endpoint: API_ENDPOINTS.EXTENSIONS.GetExtensionUserConfig.endpoint.replace("{id}", id),
        method: API_ENDPOINTS.EXTENSIONS.GetExtensionUserConfig.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.GetExtensionUserConfig.key, id],
        enabled: true,
        gcTime: 0,
    })
}

export function useSaveExtensionUserConfig() {
    const queryClient = useQueryClient()
    return useServerMutation<boolean, SaveExtensionUserConfig_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.SaveExtensionUserConfig.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.SaveExtensionUserConfig.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.SaveExtensionUserConfig.key],
        onSuccess: async (_, { id, version, values }) => {
            // the core sends no event after saving: without this the open form still counts as changed ("Discard changes?")
            queryClient.setQueryData<ExtensionRepo_ExtensionUserConfig>([API_ENDPOINTS.EXTENSIONS.GetExtensionUserConfig.key, id],
                old => old && { ...old, savedUserConfig: { version, values } })
            toast.success(tr("Settings saved", "Einstellungen gespeichert"))
        },
    })
}

export function useListDevelopmentModeExtensions() {
    return useServerQuery<Array<Extension_Extension>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ListDevelopmentModeExtensions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ListDevelopmentModeExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.ListDevelopmentModeExtensions.key],
        // asked by the plugin button on every screen with a top bar: no screen of its own
        enabled: onlyWithServer(),
    })
}

export function useReloadExternalExtension() {
    const queryClient = useQueryClient()
    return useServerMutation<boolean, ReloadExternalExtension_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.ReloadExternalExtension.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.ReloadExternalExtension.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.ReloadExternalExtension.key],
        onSuccess: async () => {
            toast.success(tr("Extension reloaded", "Erweiterung neu geladen"))
            queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.ListDevelopmentModeExtensions.key] })
            queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.GetPluginSettings.key] })
            // DEVNOTE: No need to refetch, the websocket listener will do it
        },
    })
}

export function useSetExternalExtensionDisabled() {
    return useServerMutation<boolean, SetExternalExtensionDisabled_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.SetExternalExtensionDisabled.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.SetExternalExtensionDisabled.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.SetExternalExtensionDisabled.key],
        onSuccess: async (_data, variables) => {
            toast.success(variables.disabled ? tr("Extension disabled.", "Erweiterung ausgeschaltet.") : tr("Extension enabled.", "Erweiterung eingeschaltet."))
        },
    })
}

export function useGetPluginSettings() {
    return useServerQuery<ExtensionRepo_StoredPluginSettingsData>({
        endpoint: API_ENDPOINTS.EXTENSIONS.GetPluginSettings.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.GetPluginSettings.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.GetPluginSettings.key],
        // asked by the plugin button on every screen with a top bar: no screen of its own
        enabled: onlyWithServer(),
    })
}

export function useSetPluginSettingsPinnedTrays() {
    const queryClient = useQueryClient()
    return useServerMutation<boolean, SetPluginSettingsPinnedTrays_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.SetPluginSettingsPinnedTrays.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.SetPluginSettingsPinnedTrays.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.SetPluginSettingsPinnedTrays.key],
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.GetPluginSettings.key] })
        },
    })
}

export function useGrantPluginPermissions() {
    const queryClient = useQueryClient()
    return useServerMutation<boolean, GrantPluginPermissions_Variables>({
        endpoint: API_ENDPOINTS.EXTENSIONS.GrantPluginPermissions.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.GrantPluginPermissions.methods[0],
        mutationKey: [API_ENDPOINTS.EXTENSIONS.GrantPluginPermissions.key],
        onSuccess: async (data) => {
            if (data) {
                toast.success(tr("Plugin permissions granted", "Plugin-Berechtigungen erteilt"))
                queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.GetPluginSettings.key] })
                queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.EXTENSIONS.GetAllExtensions.key] })
            }
        },
    })
}

/** `enabled` false: nothing is fetched (the add-marketplace sheet previews a link only once it is one) */
export function useGetMarketplaceExtensions(marketplaceUrl?: string, enabled = true) {
    const url = marketplaceUrl ? `?marketplace=${encodeURIComponent(marketplaceUrl)}` : ""
    return useServerQuery<Array<Extension_Extension>>({
        endpoint: `${API_ENDPOINTS.EXTENSIONS.GetMarketplaceExtensions.endpoint}${url}`,
        method: API_ENDPOINTS.EXTENSIONS.GetMarketplaceExtensions.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.GetMarketplaceExtensions.key, marketplaceUrl],
        enabled,
        // a host that does not answer already took the core's whole wait (manage.ts MARKETPLACE_TIMEOUT_MS): no second one
        retry: false,
        // the screens say in their own words why it failed; the core's "failed to get marketplace extensions, timed out
        // after 12 s" is no message for a toast (S22 run 4.5.0 R3)
        muteError: true,
    })
}

export function useGetExtensionUpdateData() {
    return useServerQuery<Array<ExtensionRepo_UpdateData>>({
        endpoint: API_ENDPOINTS.EXTENSIONS.GetExtensionUpdateData.endpoint,
        method: API_ENDPOINTS.EXTENSIONS.GetExtensionUpdateData.methods[0],
        queryKey: [API_ENDPOINTS.EXTENSIONS.GetExtensionUpdateData.key],
        enabled: true,
    })
}

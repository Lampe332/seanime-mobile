import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type {
    ExtensionManifestInput,
    AllowPluginPermissionsInput,
    InstallExtensionInput,
    InstallRepositoryInput,
    ReloadExtensionInput,
    SaveExtensionUserConfigInput,
    SetExtensionDisabledInput,
    SetPinnedTraysInput,
    UninstallExtensionInput,
    UpdateExtensionCodeInput,
} from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type {
    ExtensionInfo,
    ExtensionOverview,
    TorrentSourceInfo,
    CustomSourceInfo,
    ExtensionInstallResult,
    ExtensionConfig,
    MangaSourceInfo,
    StreamSourceInfo,
    EpisodeTabPlugin,
    RepositoryInstallResult,
    PluginSettings,
    ExtensionUpdate,
} from "@/api/types"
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

export function useInstalledExtensions(withUpdates: boolean) {
    return useCoreQuery<ExtensionOverview>(EXTENSIONS.GetAllExtensions, { key: [withUpdates], data: { withUpdates }, gcTime: 0 })
}

export function useExtensionList() {
    return useCoreQuery<ExtensionInfo[]>(EXTENSIONS.ListExtensionData)
}

export function useMangaSources() {
    return useCoreQuery<MangaSourceInfo[]>(EXTENSIONS.ListMangaProviderExtensions)
}

export function useStreamSources() {
    return useCoreQuery<StreamSourceInfo[]>(EXTENSIONS.ListOnlinestreamProviderExtensions)
}

export function useCustomSources() {
    return useCoreQuery<CustomSourceInfo[]>(EXTENSIONS.ListCustomSourceExtensions)
}

export function useTorrentSources(enabled = true) {
    return useCoreQuery<TorrentSourceInfo[]>(EXTENSIONS.ListAnimeTorrentProviderExtensions, { enabled })
}

export function useEpisodeTabPlugins() {
    return useCoreQuery<EpisodeTabPlugin[]>(EXTENSIONS.ListAnimeEntryEpisodeTabExtensions, { enabled: onlyWithServer() })
}

export function useDevelopmentExtensions() {
    return useCoreQuery<ExtensionInfo[]>(EXTENSIONS.ListDevelopmentModeExtensions, { enabled: onlyWithServer() })
}

export function useExtensionUpdates() {
    return useCoreQuery<ExtensionUpdate[]>(EXTENSIONS.GetExtensionUpdateData)
}

export function useMarketplaceExtensions(marketplaceUrl?: string, enabled = true) {
    const { endpoint, ...route } = EXTENSIONS.GetMarketplaceExtensions
    const query = marketplaceUrl ? `?marketplace=${encodeURIComponent(marketplaceUrl)}` : ""
    return useCoreQuery<ExtensionInfo[]>({ ...route, endpoint: endpoint + query }, {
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

export function useExtensionManifest(id: Nullish<string>) {
    return useCoreMutation<ExtensionInfo, ExtensionManifestInput>(EXTENSIONS.FetchExternalExtensionData, { key: [id] })
}

export function useInstallExtension() {
    return useCoreMutation<ExtensionInstallResult, InstallExtensionInput>(EXTENSIONS.InstallExternalExtension)
}

/** Tries a source without installing it; the screen reports a failure itself */
export function useCheckExternalExtension() {
    return useCoreMutation<CheckAnswer, CheckBody>(EXTENSIONS.CheckExternalExtension, { onError: () => undefined })
}

type RepositoryInstallAnswer = RepositoryInstallResult & { failed?: { name: string, reason: string }[] }

export function useInstallRepository() {
    return useCoreMutation<RepositoryInstallAnswer, InstallRepositoryInput>(EXTENSIONS.InstallExternalExtensionRepository)
}

/** No toast: the sheet names the extension itself */
export function useUninstallExtension() {
    return useCoreMutation<boolean, UninstallExtensionInput>(EXTENSIONS.UninstallExternalExtension)
}

export function useReloadExtension() {
    return useCoreMutation<boolean, ReloadExtensionInput>(EXTENSIONS.ReloadExternalExtension, {
        reload: [EXTENSIONS.ListDevelopmentModeExtensions, EXTENSIONS.GetPluginSettings],
        message: () => tr("Extension reloaded", "Erweiterung neu geladen"),
    })
}

export function useSetExtensionDisabled() {
    return useCoreMutation<boolean, SetExtensionDisabledInput>(EXTENSIONS.SetExternalExtensionDisabled, {
        message: ({ disabled }) => disabled
            ? tr("Extension disabled.", "Erweiterung ausgeschaltet.")
            : tr("Extension enabled.", "Erweiterung eingeschaltet."),
    })
}

/*
 * Code and settings of one extension
 */

export function useExtensionCode(id: string) {
    return useCoreQuery<string>(EXTENSIONS.GetExtensionPayload, { id })
}

export function useUpdateExtensionCode() {
    return useCoreMutation<boolean, UpdateExtensionCodeInput>(EXTENSIONS.UpdateExtensionCode, {
        message: () => tr("Extension updated", "Erweiterung aktualisiert"),
    })
}

export function useExtensionUserConfig(id: string) {
    return useCoreQuery<ExtensionConfig>(EXTENSIONS.GetExtensionUserConfig, { id, gcTime: 0 })
}

export function useSaveExtensionUserConfig() {
    const queryClient = useQueryClient()
    return useCoreMutation<boolean, SaveExtensionUserConfigInput>(EXTENSIONS.SaveExtensionUserConfig, {
        onSuccess: (_data, { id, version, values }) => {
            // the core sends no event after saving: without this the form still counts as changed (finding D3-1, 4.6.1)
            queryClient.setQueryData<ExtensionConfig>(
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

export function usePluginSettings() {
    return useCoreQuery<PluginSettings>(EXTENSIONS.GetPluginSettings, { enabled: onlyWithServer() })
}

export function useSetPinnedTrays() {
    return useCoreMutation<boolean, SetPinnedTraysInput>(EXTENSIONS.SetPluginSettingsPinnedTrays, {
        reload: [EXTENSIONS.GetPluginSettings],
    })
}

export function useAllowPluginPermissions() {
    const reload = useReload()
    return useCoreMutation<boolean, AllowPluginPermissionsInput>(EXTENSIONS.GrantPluginPermissions, {
        onSuccess: async granted => {
            if (!granted) return
            toast.success(tr("Plugin permissions granted", "Plugin-Berechtigungen erteilt"))
            await reload(EXTENSIONS.GetPluginSettings, EXTENSIONS.GetAllExtensions)
        },
    })
}

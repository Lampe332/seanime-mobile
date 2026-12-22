// geschrieben nach: src/api/hooks/app-switches.hooks.ts (Form der Abfragen) und den Routen in core/routes.ts
// The app's calls to the extension host's routes.
import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { useCallback, useMemo } from "react"

import { useServerMutation, useServerQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/generated/endpoints"

import type { HostExtensions, HostState, InstalledExtension, RepoPreview, SourceSettings } from "./core/routes"
import type { StoredRepo } from "./core/store"
import { HOST_ENDPOINTS as E } from "./endpoints"
import type { PreferenceValue } from "./core/settings"
import { pickerSources } from "./ui/section-logic"

export type { AvailableExtension, HostExtensions, HostState, InstalledExtension, RepoPreview } from "./core/routes"
export type { StoredRepo as HostRepo } from "./core/store"

const X = API_ENDPOINTS.EXTENSIONS

function useRefreshHost() {
    const qc = useQueryClient()
    return () => {
        void qc.invalidateQueries({ queryKey: [E.GetHostRepos.key] })
        void qc.invalidateQueries({ queryKey: [E.GetHostExtensions.key] })
        // the pages' own lists of sources hold the extensions' sources too: switched on again they stayed away until a restart
        for (const { key } of [X.ListMangaProviderExtensions, X.ListOnlinestreamProviderExtensions]) void qc.invalidateQueries({ queryKey: [key] })
    }
}

export function useHostState() {
    return useServerQuery<HostState>({
        endpoint: E.GetHostState.endpoint,
        method: E.GetHostState.methods[0],
        queryKey: [E.GetHostState.key],
        enabled: true,
    })
}

/** Turning on needs `acknowledged: true` (the warning was confirmed); turning off does not */
export function useSetHostState() {
    const qc = useQueryClient()
    const refresh = useRefreshHost()
    return useServerMutation<HostState, { enabled: boolean; acknowledged?: boolean }>({
        endpoint: E.SetHostState.endpoint,
        method: E.SetHostState.methods[0],
        mutationKey: [E.SetHostState.key],
        onSuccess: data => {
            if (data) qc.setQueryData([E.GetHostState.key], data)
            refresh()
        },
    })
}

export function useHostRepos(enabled = true) {
    return useServerQuery<StoredRepo[]>({
        endpoint: E.GetHostRepos.endpoint,
        method: E.GetHostRepos.methods[0],
        queryKey: [E.GetHostRepos.key],
        enabled,
    })
}

/** Reads a repo's name, signing key and size; saves nothing */
export function usePreviewHostRepo() {
    return useServerMutation<RepoPreview, { url: string }>({
        endpoint: E.PreviewHostRepo.endpoint,
        method: E.PreviewHostRepo.methods[0],
        mutationKey: [E.PreviewHostRepo.key],
        // the sheet names every failed preview under the address field (previewProblem): no second, technical toast
        onError: () => undefined,
    })
}

/** Saves a repo; `fingerprint` is the one the preview showed */
export function useSaveHostRepo() {
    const refresh = useRefreshHost()
    return useServerMutation<StoredRepo, { url: string; fingerprint: string; replace?: boolean }>({
        endpoint: E.SaveHostRepo.endpoint,
        method: E.SaveHostRepo.methods[0],
        mutationKey: [E.SaveHostRepo.key],
        onSuccess: refresh,
    })
}

/** Removes a repo; the answer names its extensions, which stay installed */
export function useDeleteHostRepo(id: string) {
    const refresh = useRefreshHost()
    return useServerMutation<{ id: string; extensions: string[] }>({
        endpoint: E.DeleteHostRepo.endpoint.replace("{id}", encodeURIComponent(id)),
        method: E.DeleteHostRepo.methods[0],
        mutationKey: [E.DeleteHostRepo.key, id],
        onSuccess: refresh,
    })
}

/**
 * "Check for updates": reads all repos again exactly once (signing keys too, a changed one blocks the repo) and waits for
 * the answer; then the repo list, so a repo blocked by this check shows as blocked. Answers the number of updates.
 */
export async function checkHostUpdates(qc: QueryClient): Promise<number> {
    await qc.refetchQueries({ queryKey: [E.GetHostExtensions.key], exact: true }, { throwOnError: true })
    await qc.invalidateQueries({ queryKey: [E.GetHostRepos.key] })
    return qc.getQueryData<HostExtensions>([E.GetHostExtensions.key])?.installed.filter(e => e.hasUpdate).length ?? 0
}

export function useCheckHostUpdates(): () => Promise<number> {
    const qc = useQueryClient()
    return useCallback(() => checkHostUpdates(qc), [qc])
}

/** Available entries of all repos (read again) and the installed extensions */
export function useHostExtensions(enabled = true) {
    return useServerQuery<HostExtensions>({
        endpoint: E.GetHostExtensions.endpoint,
        method: E.GetHostExtensions.methods[0],
        queryKey: [E.GetHostExtensions.key],
        enabled,
    })
}

export function useInstallHostExtension() {
    const refresh = useRefreshHost()
    return useServerMutation<InstalledExtension, { repoId: string; pkg: string }>({
        endpoint: E.InstallHostExtension.endpoint,
        method: E.InstallHostExtension.methods[0],
        mutationKey: [E.InstallHostExtension.key],
        onSuccess: refresh,
    })
}

export function useRemoveHostExtension() {
    const refresh = useRefreshHost()
    return useServerMutation<{ pkg: string }, { pkg: string }>({
        endpoint: E.RemoveHostExtension.endpoint,
        method: E.RemoveHostExtension.methods[0],
        mutationKey: [E.RemoveHostExtension.key],
        onSuccess: refresh,
    })
}

/** The installed sources for the sources sheet, marked `kind: "apk"`; none while the switch is off */
export function useHostPickerSources() {
    const state = useHostState()
    const enabled = state.data?.available === true && state.data.enabled === true
    const { data } = useHostExtensions(enabled)
    return useMemo(() => (enabled ? pickerSources(data?.installed ?? []) : []), [enabled, data])
}

/** Whether the list above is known: an empty one before that says nothing */
export function useHostSourcesReady(): boolean {
    const state = useHostState()
    const enabled = state.data?.available === true && state.data.enabled === true
    const extensions = useHostExtensions(enabled)
    return !state.isPending && (!enabled || !extensions.isPending)
}

/** The settings of the installed extension's sources (anime or manga), read from the host while the sheet is open */
export function useHostSettings(pkg: string) {
    return useServerQuery<SourceSettings[]>({
        endpoint: E.GetHostSettings.endpoint.replace("{pkg}", encodeURIComponent(pkg)),
        method: "GET",
        queryKey: [E.GetHostSettings.key, pkg],
        enabled: !!pkg,
    })
}

export function useSetHostSetting(pkg: string) {
    return useServerMutation<{ key: string; value: PreferenceValue }, { sourceId: string; key: string; value: PreferenceValue }>({
        endpoint: E.SetHostSetting.endpoint,
        method: "POST",
        mutationKey: [E.SetHostSetting.key, pkg],
    })
}

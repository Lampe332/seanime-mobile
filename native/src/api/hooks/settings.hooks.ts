import { useServerMutation } from "@/api/client/requests"
import { GettingStarted_Variables, PatchSetting_Variables, SaveMediaPlayerSettings_Variables, SaveSettings_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { Status } from "@/api/generated/types"
import { anilistPromptPendingAtom } from "@/main/_atoms/server-status.atoms"
import { useSetServerStatus } from "@/main/_hooks/use-server-status"
import { useQueryClient } from "@tanstack/react-query"
import { useSetAtom } from "jotai/react"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"

export function useGettingStarted() {
    const queryClient = useQueryClient()
    const setAnilistPromptPending = useSetAtom(anilistPromptPendingAtom)

    return useServerMutation<Status, GettingStarted_Variables>({
        endpoint: API_ENDPOINTS.SETTINGS.GettingStarted.endpoint,
        method: API_ENDPOINTS.SETTINGS.GettingStarted.methods[0],
        mutationKey: [API_ENDPOINTS.SETTINGS.GettingStarted.key],
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.STATUS.GetStatus.key] })
            setAnilistPromptPending(true)
        },
    })
}

export function useSaveSettings() {
    const queryClient = useQueryClient()

    return useServerMutation<Status, SaveSettings_Variables>({
        endpoint: API_ENDPOINTS.SETTINGS.SaveSettings.endpoint,
        method: API_ENDPOINTS.SETTINGS.SaveSettings.methods[0],
        mutationKey: [API_ENDPOINTS.SETTINGS.SaveSettings.key],
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.STATUS.GetStatus.key] })
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key] })
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_ENTRIES.GetMissingEpisodes.key] })
            toast.success(tr("Settings saved", "Einstellungen gespeichert"))
        },
    })
}

export function usePatchSetting() {
    const queryClient = useQueryClient()
    const setServerStatus = useSetServerStatus()

    return useServerMutation<Status, PatchSetting_Variables>({
        endpoint: API_ENDPOINTS.SETTINGS.PatchSetting.endpoint,
        method: API_ENDPOINTS.SETTINGS.PatchSetting.methods[0],
        mutationKey: [API_ENDPOINTS.SETTINGS.PatchSetting.key],
        onSuccess: async data => {
            if (data) {
                setServerStatus(data)
                queryClient.setQueryData([API_ENDPOINTS.STATUS.GetStatus.key], data)
            }

            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.STATUS.GetStatus.key] })
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key] })
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_ENTRIES.GetMissingEpisodes.key] })
            toast.success(tr("Settings updated", "Einstellungen aktualisiert"))
        },
    })
}

export function useSaveMediaPlayerSettings() {
    const queryClient = useQueryClient()
    return useServerMutation<boolean, SaveMediaPlayerSettings_Variables>({
        endpoint: API_ENDPOINTS.SETTINGS.SaveMediaPlayerSettings.endpoint,
        method: API_ENDPOINTS.SETTINGS.SaveMediaPlayerSettings.methods[0],
        mutationKey: [API_ENDPOINTS.SETTINGS.SaveMediaPlayerSettings.key],
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.STATUS.GetStatus.key] })
        },
    })
}

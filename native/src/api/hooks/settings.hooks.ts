import { useCoreMutation, useReload } from "@/api/client/core-hooks"
import type { GettingStarted_Variables, PatchSetting_Variables, SaveSettings_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Status } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { anilistPromptPendingAtom } from "@/main/_atoms/server-status.atoms"
import { useSetServerStatus } from "@/main/_hooks/use-server-status"
import { useQueryClient } from "@tanstack/react-query"
import { useSetAtom } from "jotai"

const { ANIME_COLLECTION, ANIME_ENTRIES, SETTINGS, STATUS } = API_ENDPOINTS

/** What the settings change on screen */
const AFFECTED = [STATUS.GetStatus, ANIME_COLLECTION.GetLibraryCollection, ANIME_ENTRIES.GetMissingEpisodes]

export function useGettingStarted() {
    const reload = useReload()
    const setAnilistPromptPending = useSetAtom(anilistPromptPendingAtom)

    return useCoreMutation<Status, GettingStarted_Variables>(SETTINGS.GettingStarted, {
        onSuccess: async () => {
            await reload(STATUS.GetStatus)
            setAnilistPromptPending(true)
        },
    })
}

export function useSaveSettings() {
    return useCoreMutation<Status, SaveSettings_Variables>(SETTINGS.SaveSettings, {
        reload: AFFECTED,
        message: () => tr("Settings saved", "Einstellungen gespeichert"),
    })
}

export function usePatchSetting() {
    const queryClient = useQueryClient()
    const reload = useReload()
    const setServerStatus = useSetServerStatus()

    return useCoreMutation<Status, PatchSetting_Variables>(SETTINGS.PatchSetting, {
        onSuccess: async status => {
            if (status) {
                setServerStatus(status)
                queryClient.setQueryData([STATUS.GetStatus.key], status)
            }
            await reload(...AFFECTED)
            toast.success(tr("Settings updated", "Einstellungen aktualisiert"))
        },
    })
}

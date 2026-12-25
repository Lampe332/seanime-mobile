import { useCoreMutation, useReload } from "@/api/client/core-hooks"
import type { SeaError } from "@/api/client/requests"
import type { DebridAddTorrents_Variables, DebridStartStream_Variables, SaveDebridSettings_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Models_DebridSettings } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"

const { DEBRID, STATUS } = API_ENDPOINTS

export function useSaveDebridSettings() {
    return useCoreMutation<Models_DebridSettings, SaveDebridSettings_Variables>(DEBRID.SaveDebridSettings, { reload: [STATUS.GetStatus] })
}

export function useDebridAddTorrents(onSuccess: () => void) {
    const reload = useReload()
    return useCoreMutation<boolean, DebridAddTorrents_Variables>(DEBRID.DebridAddTorrents, {
        onSuccess: async () => {
            onSuccess()
            toast.success(tr("Torrent added", "Torrent hinzugefügt"))
            await reload(DEBRID.DebridGetTorrents)
        },
    })
}

export function useDebridStartStream(onError?: (error: SeaError) => void) {
    return useCoreMutation<boolean, DebridStartStream_Variables>(DEBRID.DebridStartStream, { onError })
}

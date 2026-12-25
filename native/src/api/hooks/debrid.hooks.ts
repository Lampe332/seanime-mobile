import { useCoreMutation, useReload } from "@/api/client/core-hooks"
import type { SeaError } from "@/api/client/requests"
import type { AddDebridTorrentsInput, StartDebridStreamInput, SaveDebridSettingsInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { DebridSettings } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"

const { DEBRID, STATUS } = API_ENDPOINTS

export function useSaveDebridSettings() {
    return useCoreMutation<DebridSettings, SaveDebridSettingsInput>(DEBRID.SaveDebridSettings, { reload: [STATUS.GetStatus] })
}

export function useAddDebridTorrents(onSuccess: () => void) {
    const reload = useReload()
    return useCoreMutation<boolean, AddDebridTorrentsInput>(DEBRID.DebridAddTorrents, {
        onSuccess: async () => {
            onSuccess()
            toast.success(tr("Torrent added", "Torrent hinzugefügt"))
            await reload(DEBRID.DebridGetTorrents)
        },
    })
}

export function useStartDebridStream(onError?: (error: SeaError) => void) {
    return useCoreMutation<boolean, StartDebridStreamInput>(DEBRID.DebridStartStream, { onError })
}

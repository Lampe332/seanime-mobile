import { useCoreMutation, useReload } from "@/api/client/core-hooks"
import type { ScanLibraryInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import { useReloadLibraryFileTree } from "@/api/hooks/library-explorer.hooks"
import type { LocalFile } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"

const { ANIME_COLLECTION, ANIME_ENTRIES, SCAN } = API_ENDPOINTS

export function useScanLibrary(onSuccess?: () => void) {
    const reload = useReload()
    const { mutate: refreshFileTree } = useReloadLibraryFileTree()

    return useCoreMutation<LocalFile[], ScanLibraryInput>(SCAN.ScanLocalFiles, {
        onSuccess: async () => {
            await reload(ANIME_COLLECTION.GetLibraryCollection)
            toast.success(tr("Library scanned", "Bibliothek gescannt"))
            refreshFileTree()
            await reload(ANIME_ENTRIES.GetMissingEpisodes, ANIME_ENTRIES.GetAnimeEntry)
            onSuccess?.()
        },
    })
}

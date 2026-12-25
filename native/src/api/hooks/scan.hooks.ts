import { useCoreMutation, useReload } from "@/api/client/core-hooks"
import type { ScanLocalFiles_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { useRefreshLibraryExplorerFileTree } from "@/api/generated/library_explorer.hooks"
import type { Anime_LocalFile } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"

const { ANIME_COLLECTION, ANIME_ENTRIES, SCAN } = API_ENDPOINTS

export function useScanLocalFiles(onSuccess?: () => void) {
    const reload = useReload()
    const { mutate: refreshFileTree } = useRefreshLibraryExplorerFileTree()

    return useCoreMutation<Anime_LocalFile[], ScanLocalFiles_Variables>(SCAN.ScanLocalFiles, {
        onSuccess: async () => {
            await reload(ANIME_COLLECTION.GetLibraryCollection)
            toast.success(tr("Library scanned", "Bibliothek gescannt"))
            refreshFileTree()
            await reload(ANIME_ENTRIES.GetMissingEpisodes, ANIME_ENTRIES.GetAnimeEntry)
            onSuccess?.()
        },
    })
}

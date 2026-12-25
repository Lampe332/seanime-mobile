import { type CoreRoute, useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type { DeleteMediaMetadataParent_Variables, SaveMediaMetadataParent_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Models_MediaMetadataParent } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"

const { ANIME, ANIME_ENTRIES, METADATA } = API_ENDPOINTS

export function useGetMediaMetadataParent(id: number) {
    return useCoreQuery<Models_MediaMetadataParent>(METADATA.GetMediaMetadataParent, { id })
}

function useParentMutation<R, V>(route: CoreRoute, message: () => string) {
    const reload = useReload()
    return useCoreMutation<R, V>(route, {
        onSuccess: async () => {
            void reload(METADATA.GetMediaMetadataParent)
            await reload(ANIME_ENTRIES.GetAnimeEntry)
            toast.success(message())
            await reload(ANIME.GetAnimeEpisodeCollection)
        },
    })
}

export function useSaveMediaMetadataParent() {
    return useParentMutation<Models_MediaMetadataParent, SaveMediaMetadataParent_Variables>(
        METADATA.SaveMediaMetadataParent,
        () => tr("Metadata updated", "Metadaten aktualisiert"),
    )
}

export function useDeleteMediaMetadataParent() {
    return useParentMutation<boolean, DeleteMediaMetadataParent_Variables>(
        METADATA.DeleteMediaMetadataParent,
        () => tr("Metadata removed", "Metadaten entfernt"),
    )
}

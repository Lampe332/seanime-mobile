import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type {
    DeleteMangaDownloadedChapters_Variables,
    DownloadMangaChapters_Variables,
    GetMangaDownloadData_Variables,
} from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Manga_MediaDownloadData } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import type { Nullish } from "@/types/common"

const { MANGA_DOWNLOAD } = API_ENDPOINTS
const { GetMangaDownloadData: DATA, GetMangaDownloadQueue: QUEUE } = MANGA_DOWNLOAD

export function useDownloadMangaChapters(id: Nullish<string | number>, provider: Nullish<string>) {
    return useCoreMutation<true | { missing: number }, DownloadMangaChapters_Variables>(MANGA_DOWNLOAD.DownloadMangaChapters, {
        key: [String(id), provider],
        reload: [DATA],
    })
}

export function useGetMangaDownloadData(variables: Partial<GetMangaDownloadData_Variables>) {
    const { mediaId, cached } = variables
    return useCoreQuery<Manga_MediaDownloadData>(DATA, { key: [String(mediaId), String(cached)], data: variables, enabled: !!mediaId })
}

export function useStartMangaDownloadQueue() {
    const reload = useReload()
    return useCoreMutation<boolean>(MANGA_DOWNLOAD.StartMangaDownloadQueue, {
        onSuccess: async () => {
            await reload(QUEUE, DATA)
            toast.info(tr("Downloading chapters", "Kapitel werden heruntergeladen"))
        },
    })
}

export function useStopMangaDownloadQueue() {
    return useCoreMutation<boolean>(MANGA_DOWNLOAD.StopMangaDownloadQueue, {
        reload: [QUEUE],
        message: () => tr("Download queue stopped", "Download-Warteschlange angehalten"),
    })
}

export function useClearAllChapterDownloadQueue() {
    return useCoreMutation<boolean>(MANGA_DOWNLOAD.ClearAllChapterDownloadQueue, {
        reload: [QUEUE],
        message: () => tr("Download queue cleared", "Download-Warteschlange geleert"),
    })
}

export function useResetErroredChapterDownloadQueue() {
    return useCoreMutation<boolean>(MANGA_DOWNLOAD.ResetErroredChapterDownloadQueue, {
        reload: [QUEUE, DATA],
        message: () => tr("Failed chapters reset", "Fehlgeschlagene Kapitel zurückgesetzt"),
    })
}

export function useDeleteMangaDownloadedChapters(id: Nullish<string | number>, provider: string | null) {
    return useCoreMutation<boolean, DeleteMangaDownloadedChapters_Variables>(MANGA_DOWNLOAD.DeleteMangaDownloadedChapters, {
        key: [String(id), provider],
        reload: [DATA],
        message: () => tr("Chapters deleted", "Kapitel gelöscht"),
    })
}

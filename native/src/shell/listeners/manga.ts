import { API_ENDPOINTS } from "@/api/endpoints"
import { useWebsocketMessageListener } from "@/state/handle-websockets"
import { useQueryClient } from "@tanstack/react-query"

const { GetMangaDownloadData, GetMangaDownloadQueue, GetMangaDownloadsList } = API_ENDPOINTS.MANGA_DOWNLOAD

/** Keeps the manga downloads up to date with the core. */
export function useMangaListener() {
    const queryClient = useQueryClient()

    async function reload(...endpoints: { key: string }[]) {
        for (const { key } of endpoints) await queryClient.invalidateQueries({ queryKey: [key] })
    }

    useWebsocketMessageListener({
        type: "refreshed-manga-download-data",
        // not GetMangaDownloadData: loading it sends this event again
        onMessage: () => void reload(GetMangaDownloadsList),
    })

    useWebsocketMessageListener({
        type: "chapter-download-queue-updated",
        onMessage: () => void reload(GetMangaDownloadData, GetMangaDownloadQueue, GetMangaDownloadsList),
    })
}

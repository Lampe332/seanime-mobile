import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { WSEvents } from "@/lib/server/ws-events"
import { useWebsocketMessageListener } from "@/main/_hooks/handle-websockets"
import { useQueryClient } from "@tanstack/react-query"

const { GetMangaDownloadData, GetMangaDownloadQueue, GetMangaDownloadsList } = API_ENDPOINTS.MANGA_DOWNLOAD

/** Keeps the manga downloads up to date with the core. */
export function useMangaListener() {
    const queryClient = useQueryClient()

    async function reload(...endpoints: { key: string }[]) {
        for (const { key } of endpoints) await queryClient.invalidateQueries({ queryKey: [key] })
    }

    useWebsocketMessageListener({
        type: WSEvents.REFRESHED_MANGA_DOWNLOAD_DATA,
        // not GetMangaDownloadData: loading it sends this event again
        onMessage: () => void reload(GetMangaDownloadsList),
    })

    useWebsocketMessageListener({
        type: WSEvents.CHAPTER_DOWNLOAD_QUEUE_UPDATED,
        onMessage: () => void reload(GetMangaDownloadData, GetMangaDownloadQueue, GetMangaDownloadsList),
    })
}

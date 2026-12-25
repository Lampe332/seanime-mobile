import { useCoreMutation, useCoreQuery, useReload } from "@/api/client/core-hooks"
import type { SeaError } from "@/api/client/requests"
import type { TorrentClientAction_Variables, TorrentClientDownload_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { HibikeTorrent_AnimeTorrent, TorrentClient_Torrent, Torrentstream_FilePreview } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { successFeedback } from "@/lib/feedback"
import type { Nullish } from "@/types/common"

const { STATUS, TORRENT_CLIENT, TORRENTSTREAM } = API_ENDPOINTS

export function torrentListQuery(category: string, sort: string): string {
    const query = (category && `category=${category}&`) + (sort && `sort=${sort}`)
    return query && `?${query}`
}

export function useGetActiveTorrentList(enabled: boolean, category: string, sort: string) {
    const { endpoint, ...route } = TORRENT_CLIENT.GetActiveTorrentList
    return useCoreQuery<TorrentClient_Torrent[]>({ ...route, endpoint: endpoint + torrentListQuery(category, sort) }, {
        key: [category, sort],
        enabled,
        refetchInterval: 1500,
        gcTime: 0,
    })
}

/** What the toast says after an action; the others show in the list itself */
function actionText(action: string): string | undefined {
    switch (action) {
        case "set-limits": return tr("Global speed limits updated", "Globale Geschwindigkeitslimits aktualisiert")
        case "move-storage": return tr("Torrent files moved", "Torrent-Dateien verschoben")
        case "rename": return tr("Torrent renamed", "Torrent umbenannt")
        case "add-magnet": return tr("Magnet link added", "Magnet-Link hinzugefügt")
        case "reannounce": return tr("Reannounced to trackers", "Erneut bei den Trackern gemeldet")
        case "add-tracker": return tr("Tracker added", "Tracker hinzugefügt")
        case "remove-tracker": return tr("Tracker removed", "Tracker entfernt")
        default: return undefined
    }
}

export function useTorrentClientAction(onSuccess?: (variables: TorrentClientAction_Variables) => void) {
    const reload = useReload()
    return useCoreMutation<boolean, TorrentClientAction_Variables>(TORRENT_CLIENT.TorrentClientAction, {
        onSuccess: async (_data, variables) => {
            await reload(TORRENT_CLIENT.GetActiveTorrentList)
            // the limits are part of the settings
            if (variables.action === "set-limits") await reload(STATUS.GetStatus)
            const text = actionText(variables.action)
            if (text) toast.success(text)
            onSuccess?.(variables)
        },
    })
}

export function useTorrentClientDownload(onSuccess?: () => void, onError?: (error: SeaError) => void) {
    return useCoreMutation<boolean, TorrentClientDownload_Variables>(TORRENT_CLIENT.TorrentClientDownload, {
        onSuccess: () => {
            toast.success(tr("Download started", "Download gestartet"))
            successFeedback()
            onSuccess?.()
        },
        onError,
    })
}

/** The files to choose from in the download sheet: asked once a torrent, a magnet's list can take a minute */
export function useTorrentFileList(torrent: Nullish<HibikeTorrent_AnimeTorrent>, enabled: boolean) {
    return useCoreQuery<Torrentstream_FilePreview[]>(TORRENTSTREAM.GetTorrentstreamTorrentFilePreviews, {
        key: ["list-only", torrent?.infoHash || torrent?.link || torrent?.name],
        data: { torrent: torrent ?? undefined, episodeNumber: 0, listOnly: true },
        enabled: enabled && !!torrent,
        staleTime: Infinity,
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        muteError: true,
    })
}

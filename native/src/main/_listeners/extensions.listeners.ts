import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { WSEvents } from "@/lib/server/ws-events"
import { useReloadOn } from "@/main/_listeners/use-reload-on"

const { EXTENSIONS, STATUS } = API_ENDPOINTS

const SHOWS_EXTENSIONS = [
    EXTENSIONS.ListAnimeTorrentProviderExtensions,
    EXTENSIONS.ListMangaProviderExtensions,
    EXTENSIONS.ListOnlinestreamProviderExtensions,
    EXTENSIONS.ListExtensionData,
    EXTENSIONS.GetAllExtensions,
    EXTENSIONS.GetExtensionUserConfig,
    EXTENSIONS.GetExtensionUpdateData,
    EXTENSIONS.ListDevelopmentModeExtensions,
    // extensions can lock or unlock content (status.contentLocked)
    STATUS.GetStatus,
]

/** The only place that reloads after an install or removal: the hooks that start one leave it to these events. */
export function useExtensionListener() {
    useReloadOn(WSEvents.EXTENSIONS_RELOADED, SHOWS_EXTENSIONS)
    useReloadOn(WSEvents.PLUGIN_UNLOADED, [EXTENSIONS.ListDevelopmentModeExtensions])
    useReloadOn(WSEvents.EXTENSION_UPDATES_FOUND, [EXTENSIONS.GetExtensionUpdateData, EXTENSIONS.GetAllExtensions])
}

import { API_ENDPOINTS } from "@/api/endpoints"
import { useReloadOn } from "@/shell/listeners/use-reload-on"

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
    useReloadOn("extensions-reloaded", SHOWS_EXTENSIONS)
    useReloadOn("plugin-unloaded", [EXTENSIONS.ListDevelopmentModeExtensions])
    useReloadOn("extension-updates-found", [EXTENSIONS.GetExtensionUpdateData, EXTENSIONS.GetAllExtensions])
}

import type { FinishSetupInput } from "@/api/types/variables"
import { SETTINGS_SHAPE } from "@/core"
import type { AppSettings } from "@/api/types"

type GettingStartedFeatures = {
    enableOnlinestream: boolean
    enableManga: boolean
}

// on Android, online streaming is the main way to watch
export const DEFAULT_GETTING_STARTED_FEATURES: GettingStartedFeatures = { enableOnlinestream: true, enableManga: true }

/** The settings a new installation saves: the core's defaults, without a torrent client or a debrid service */
export function buildGettingStartedPayload(features: GettingStartedFeatures): FinishSetupInput {
    const { autoDownloader: _, ...sections } = SETTINGS_SHAPE as unknown as Required<AppSettings> & { autoDownloader: unknown }
    return {
        ...sections,
        library: { ...sections.library, ...features, includeOnlineStreamingInLibrary: false },
        torrent: { ...sections.torrent, defaultTorrentClient: "none" },
        discord: { ...sections.discord, richPresenceUseMediaTitleStatus: true },
        enableTorrentStreaming: false,
        enableTranscode: false,
        debridProvider: "none",
        debridApiKey: "",
    }
}

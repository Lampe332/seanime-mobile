import type { INTERNAL_FeatureKey } from "@/api/generated/types"
import { useAnimeListTorrentProviderExtensions } from "@/api/hooks/extensions.hooks"
import { createServerPasswordHMACAuth } from "@/lib/server/hmac-auth"
import { TORRENT_PROVIDER } from "@/lib/server/settings"
import { serverAuthTokenAtom, serverStatusAtom } from "@/main/_atoms/server-status.atoms"
import { useAtomValue, useSetAtom } from "jotai"

export function useServerStatus() {
    return useAtomValue(serverStatusAtom)
}

export function useSetServerStatus() {
    return useSetAtom(serverStatusAtom)
}

export function useCurrentUser() {
    return useServerStatus()?.user
}

export function useIsSimulatedUser(): boolean {
    return !!useCurrentUser()?.isSimulated
}

export function useHasTorrentProvider() {
    const chosen = useServerStatus()?.settings?.library?.torrentProvider
    // nothing chosen: searches use the first installed provider, so one that is installed is enough
    const { data: installed } = useAnimeListTorrentProviderExtensions(!chosen)
    const hasTorrentProvider = chosen
        ? chosen !== TORRENT_PROVIDER.NONE
        : !!installed?.some(extension => extension.settings?.type === "main")
    return { hasTorrentProvider }
}

export function useHasDebridService() {
    const debrid = useServerStatus()?.debridSettings
    return { hasDebridService: !!debrid?.enabled && !!debrid.provider }
}

export function useSelectedDebridService() {
    return { selectedDebridService: useServerStatus()?.debridSettings?.provider }
}

export function useHasTorrentStreaming() {
    return { hasTorrentStreaming: !!useServerStatus()?.torrentstreamSettings?.enabled }
}

export function useHasOnlineStreaming() {
    return { hasOnlineStreaming: !!useServerStatus()?.settings?.library?.enableOnlinestream }
}

export function useServerHMACAuth() {
    const isProtected = useServerStatus()?.serverHasPassword
    const password = useAtomValue(serverAuthTokenAtom)

    /** The signed token as a query part, empty when none is needed */
    async function getHMACTokenQueryParam(endpoint: string, symbol?: string): Promise<string> {
        if (!isProtected || !password) return ""
        try {
            return await createServerPasswordHMACAuth(password).generateQueryParam(endpoint, symbol)
        }
        catch (error) {
            console.error("Failed to generate HMAC token", error)
            return ""
        }
    }

    return { password, getHMACTokenQueryParam }
}

export function useServerDisabledFeatures() {
    const disabled = useServerStatus()?.disabledFeatures
    return { isFeatureDisabled: (feature: INTERNAL_FeatureKey): boolean => !!disabled?.includes(feature) }
}

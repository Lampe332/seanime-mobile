import { useTr } from "@/lib/language/app-language"
import { useNetInfo } from "@react-native-community/netinfo"
import React from "react"

/** "No internet connection, so …" while the phone is offline, else the plain sentence (`offlineAware`). */
export function useOfflineAware() {
    const t = useTr()
    const offline = useNetInfo().isConnected === false
    return React.useCallback((plain: [string, string], whenOffline: [string, string]) => offline ? t(...whenOffline) : t(...plain), [offline, t])
}

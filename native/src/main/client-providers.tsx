import { connectAppBuild, connectAppFront } from "@/api/client/core-switch"
import { isOnline, refetchFailedOnReconnect } from "@/api/client/query-network"
import { QUERY_RETRY_DELAY_MS, shouldRetryQuery } from "@/api/client/query-retry"
import { buildSeaQuery } from "@/api/client/requests"
import { useStatusData } from "@/api/hooks/status.hooks"
import { Toaster } from "@/components/ui/toast/toaster"
import { pingUsageIfDue } from "@/lib/account/usage-ping-app"
import { useAppLocked } from "@/lib/app-lock/app-lock"
import { appContentAccessibility } from "@/lib/app-lock/app-lock-rule"
import { initEntryPreloader } from "@/lib/entry-preloader"
import { logger, useLatestFunction } from "@/lib/helpers/debug"
import { WSEvents } from "@/lib/server/ws-events"
import { serverAuthTokenAtom, serverStatusAtom } from "@/main/_atoms/server-status.atoms"
import { AppLockScreen } from "@/main/_features/app-lock/app-lock-screen"
import { TourOverlay } from "@/main/_features/tour/tour-overlay"
import { useWebsocketMessageListener } from "@/main/_hooks/handle-websockets"
import { useSetServerStatus } from "@/main/_hooks/use-server-status"
import NetInfo from "@react-native-community/netinfo"
import { PortalHost } from "@rn-primitives/portal"
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import * as Application from "expo-application"
import { getDefaultStore } from "jotai"
import React from "react"
import { AppState, Platform, View } from "react-native"
import { followAppState } from "./app-focus"
import { WebsocketProvider } from "./websocket-provider"

const FIRST_PING_MS = 15_000

// jotai runs without a Provider, so code outside of React reaches the same atoms
const store = getDefaultStore()

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            // offline the core answers from the device
            networkMode: "always",
            refetchOnWindowFocus: false,
            refetchOnReconnect: refetchFailedOnReconnect,
            retry: shouldRetryQuery,
            retryDelay: QUERY_RETRY_DELAY_MS,
        },
        mutations: { networkMode: "always", retry: 0 },
    },
})

// React Native has no "online" event of its own
onlineManager.setEventListener(setOnline => NetInfo.addEventListener(state => setOnline(isOnline(state))))
initEntryPreloader(queryClient, () => store.get(serverAuthTokenAtom), () => !store.get(serverStatusAtom)?.user?.isSimulated)
// a new build brings a new core, whose part of the status is asked for once
connectAppBuild(`${Application.nativeApplicationVersion ?? ""}+${Application.nativeBuildVersion ?? ""}`)
// long work of the core does not wait for timers while the app is behind
connectAppFront(() => AppState.currentState === "active")

function onFront() {
    void pingUsageIfDue()
    if (!store.get(serverStatusAtom)?.settings?.library?.autoScan) return
    // the core looks at most every 10 minutes, a failed look is made up for next time
    buildSeaQuery({ endpoint: "/api/v1/library/auto-scan", method: "POST" }).catch(() => {})
}

function ServerStatusLoader() {
    const { data: status, refetch } = useStatusData()
    const setServerStatus = useSetServerStatus()

    React.useEffect(() => {
        if (!status) return
        logger("SERVER").info("Status", status.version)
        setServerStatus(status)
    }, [status, setServerStatus])

    const onListsLoaded = useLatestFunction(() => {
        logger("Data Wrapper").info("Anilist data loaded, refetching server status")
        void refetch()
    })
    const onSettingsChanged = useLatestFunction(() => {
        logger("Data Wrapper").info("Settings changed, refetching server status")
        void refetch()
    })
    useWebsocketMessageListener({ type: WSEvents.ANILIST_DATA_LOADED, onMessage: onListsLoaded })
    useWebsocketMessageListener({ type: WSEvents.SETTINGS_CHANGED, onMessage: onSettingsChanged })
    return null
}

export function ClientProviders({ children }: { children: React.ReactNode }) {
    const locked = useAppLocked()

    React.useEffect(() => {
        const focus = followAppState(AppState, focusManager, onFront)
        const firstPing = setTimeout(() => void pingUsageIfDue(), FIRST_PING_MS)
        return () => {
            focus.remove()
            clearTimeout(firstPing)
        }
    }, [])

    return (
        <QueryClientProvider client={queryClient}>
            <WebsocketProvider>
                <ServerStatusLoader />
                {/* behind the lock accessibility services find nothing */}
                <View {...appContentAccessibility(locked, Platform.OS)}>
                    {children}
                    {/* the order counts: toasts above sheets and dialogs, the tour above everything */}
                    <PortalHost />
                    <Toaster />
                    <TourOverlay />
                </View>
                <AppLockScreen />
            </WebsocketProvider>
        </QueryClientProvider>
    )
}

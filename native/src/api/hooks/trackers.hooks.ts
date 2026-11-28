// geschrieben nach: mediaserver.hooks.ts; die Routen sind core/trackers

import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { useServerMutation, useServerQuery } from "../client/requests"

/*
 * The tracking services (SIMKL, MDBList) of the settings page. Their routes are the app's own, so they have their own list here
 * instead of the generated endpoints.ts (core.test.ts reads both).
 */

export const TRACKERS_ENDPOINTS = {
    GetTrackers: { key: "TRACKERS-get", methods: ["GET"] as const, endpoint: "/api/v1/trackers" },
    StartTrackerDevice: { key: "TRACKERS-device", methods: ["POST"] as const, endpoint: "/api/v1/trackers/{service}/device" },
    PollTrackerDevice: { key: "TRACKERS-poll", methods: ["POST"] as const, endpoint: "/api/v1/trackers/{service}/poll" },
    CancelTrackerDevice: { key: "TRACKERS-cancel", methods: ["POST"] as const, endpoint: "/api/v1/trackers/{service}/cancel" },
    DisconnectTracker: { key: "TRACKERS-disconnect", methods: ["POST"] as const, endpoint: "/api/v1/trackers/{service}/disconnect" },
    SaveTrackerSettings: { key: "TRACKERS-save-settings", methods: ["PATCH"] as const, endpoint: "/api/v1/trackers/{service}/settings" },
    RetryTracker: { key: "TRACKERS-retry", methods: ["POST"] as const, endpoint: "/api/v1/trackers/{service}/retry" },
}

const E = TRACKERS_ENDPOINTS

export type TrackerService = "simkl" | "mdblist"

export type TrackerServiceStatus = {
    service: TrackerService
    available: boolean
    connected: boolean
    signedOut: boolean
    username: string | null
    sendAuto: boolean
    sendManual: boolean
    waiting: number
    gaveUp: number
}

export type TrackerOverview = { services: TrackerServiceStatus[] }

/** The code to show; the device code itself stays in the core */
export type TrackerDeviceStart = { userCode: string, verificationUrl: string, expiresIn: number, interval: number }

export type TrackerDevicePoll = { state: "waiting" | "expired" | "denied" | "cancelled" } | { state: "connected", overview: TrackerOverview }

export type TrackerSettings_Variables = { sendAuto?: boolean, sendManual?: boolean }

function keepOverview(queryClient: QueryClient, overview: TrackerOverview | undefined) {
    if (!overview) return
    queryClient.setQueryData([E.GetTrackers.key], overview)
}

function endpointOf(endpoint: string, service: TrackerService) {
    return endpoint.replace("{service}", service)
}

export function useTrackerOverview() {
    return useServerQuery<TrackerOverview>({
        endpoint: E.GetTrackers.endpoint,
        method: E.GetTrackers.methods[0],
        queryKey: [E.GetTrackers.key],
        enabled: true,
    })
}

export function useStartTrackerDevice(service: TrackerService) {
    return useServerMutation<TrackerDeviceStart>({
        endpoint: endpointOf(E.StartTrackerDevice.endpoint, service),
        method: E.StartTrackerDevice.methods[0],
        mutationKey: [E.StartTrackerDevice.key, service],
        // the sheet shows why, in the app's language
        onError: async () => undefined,
    })
}

export function usePollTrackerDevice(service: TrackerService) {
    const queryClient = useQueryClient()
    return useServerMutation<TrackerDevicePoll>({
        endpoint: endpointOf(E.PollTrackerDevice.endpoint, service),
        method: E.PollTrackerDevice.methods[0],
        mutationKey: [E.PollTrackerDevice.key, service],
        onSuccess: async data => {
            if (data?.state === "connected") keepOverview(queryClient, data.overview)
        },
        onError: async () => undefined,
    })
}

export function useCancelTrackerDevice(service: TrackerService) {
    const queryClient = useQueryClient()
    return useServerMutation<TrackerOverview>({
        endpoint: endpointOf(E.CancelTrackerDevice.endpoint, service),
        method: E.CancelTrackerDevice.methods[0],
        mutationKey: [E.CancelTrackerDevice.key, service],
        onSuccess: async data => keepOverview(queryClient, data),
        onError: async () => undefined,
    })
}

export function useDisconnectTracker(service: TrackerService) {
    const queryClient = useQueryClient()
    return useServerMutation<TrackerOverview>({
        endpoint: endpointOf(E.DisconnectTracker.endpoint, service),
        method: E.DisconnectTracker.methods[0],
        mutationKey: [E.DisconnectTracker.key, service],
        onSuccess: async data => keepOverview(queryClient, data),
    })
}

export function useSaveTrackerSettings(service: TrackerService) {
    const queryClient = useQueryClient()
    return useServerMutation<TrackerOverview, TrackerSettings_Variables>({
        endpoint: endpointOf(E.SaveTrackerSettings.endpoint, service),
        method: E.SaveTrackerSettings.methods[0],
        mutationKey: [E.SaveTrackerSettings.key, service],
        onSuccess: async data => keepOverview(queryClient, data),
    })
}

export function useRetryTracker(service: TrackerService) {
    const queryClient = useQueryClient()
    return useServerMutation<TrackerOverview>({
        endpoint: endpointOf(E.RetryTracker.endpoint, service),
        method: E.RetryTracker.methods[0],
        mutationKey: [E.RetryTracker.key, service],
        onSuccess: async data => keepOverview(queryClient, data),
    })
}

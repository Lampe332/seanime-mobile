// geschrieben nach: mediaserver.hooks.ts; die Routen sind core/trackers

import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { useServerMutation, useServerQuery } from "../client/requests"

/*
 * The tracking services (Trakt, SIMKL, MDBList) of the settings page. Their routes are the app's own, so they have their own list here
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
    GetMdblistKey: { key: "TRACKERS-mdblist-key", methods: ["GET"] as const, endpoint: "/api/v1/trackers/mdblist/key" },
    SaveMdblistKey: { key: "TRACKERS-mdblist-save-key", methods: ["POST"] as const, endpoint: "/api/v1/trackers/mdblist/key" },
    GetMdblistRatings: { key: "TRACKERS-mdblist-ratings", methods: ["GET"] as const, endpoint: "/api/v1/trackers/mdblist/ratings/{mediaId}" },
    GetMdblistLists: { key: "TRACKERS-mdblist-lists", methods: ["GET"] as const, endpoint: "/api/v1/trackers/mdblist/lists" },
    GetMdblistListItems: { key: "TRACKERS-mdblist-list-items", methods: ["GET"] as const, endpoint: "/api/v1/trackers/mdblist/lists/{listId}" },
}

const E = TRACKERS_ENDPOINTS

export type TrackerService = "trakt" | "simkl" | "mdblist"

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
        onSuccess: async data => {
            keepOverview(queryClient, data)
            if (service === "mdblist") forgetMdblist(queryClient)
        },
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

/** the core's text for a key MDBList refused (core/trackers/mdblist.ts) */
export const MDBLIST_KEY_INVALID = "The MDBList key is not valid"

export type MdblistLimits = { requests: number, used: number }
/** valid: null when MDBList could not be asked */
export type MdblistKeyStatus = { hasKey: boolean, valid: boolean | null, limits: MdblistLimits | null }
export type MdblistRating = { source: string, value: number, votes: number | null, url: string | null }
export type MdblistList = { id: number, name: string, slug: string | null, mediatype: string | null, items: number }
export type MdblistListItem = { id: number, rank: number | null, title: string, imdbId: string | null, mediatype: string | null, year: number | null }

const MDBLIST_KEYS = [E.GetMdblistKey.key, E.GetMdblistRatings.key, E.GetMdblistLists.key, E.GetMdblistListItems.key]

function forgetMdblist(queryClient: QueryClient) {
    for (const key of MDBLIST_KEYS) queryClient.removeQueries({ queryKey: [key] })
}

/** whether an MDBList key is kept: the ratings and lists are only asked then */
export function useMdblistConnected(): boolean {
    const overview = useTrackerOverview().data
    return !!overview?.services.find(service => service.service === "mdblist")?.connected
}

/** the kept key's allowance for today; one request against MDBList's daily limit */
export function useMdblistKey(enabled: boolean) {
    return useServerQuery<MdblistKeyStatus>({
        endpoint: E.GetMdblistKey.endpoint,
        method: E.GetMdblistKey.methods[0],
        queryKey: [E.GetMdblistKey.key],
        enabled,
    })
}

/** checks the key with MDBList and keeps it only when accepted; onError gets the core's reason */
export function useSaveMdblistKey(onError: (reason: string) => void) {
    const queryClient = useQueryClient()
    return useServerMutation<MdblistKeyStatus, { key: string }>({
        endpoint: E.SaveMdblistKey.endpoint,
        method: E.SaveMdblistKey.methods[0],
        mutationKey: [E.SaveMdblistKey.key],
        onSuccess: async data => {
            forgetMdblist(queryClient)
            if (data) queryClient.setQueryData([E.GetMdblistKey.key], data)
            await queryClient.invalidateQueries({ queryKey: [E.GetTrackers.key] })
        },
        onError: async error => onError(error.response?.data?.error ?? ""),
    })
}

/** the title's ratings from MDBList; asked only with a key (the core keeps them 7 days) */
export function useMdblistRatings(mediaId: number | undefined) {
    const connected = useMdblistConnected()
    return useServerQuery<{ ratings: MdblistRating[] }>({
        endpoint: E.GetMdblistRatings.endpoint.replace("{mediaId}", String(mediaId ?? 0)),
        method: E.GetMdblistRatings.methods[0],
        queryKey: [E.GetMdblistRatings.key, mediaId],
        enabled: connected && !!mediaId,
    })
}

/** the user's own MDBList lists */
export function useMdblistLists(enabled: boolean) {
    return useServerQuery<{ lists: MdblistList[] | null }>({
        endpoint: E.GetMdblistLists.endpoint,
        method: E.GetMdblistLists.methods[0],
        queryKey: [E.GetMdblistLists.key],
        enabled,
    })
}

/** the titles of one own list */
export function useMdblistListItems(listId: number | null) {
    return useServerQuery<{ items: MdblistListItem[] | null }>({
        endpoint: E.GetMdblistListItems.endpoint.replace("{listId}", String(listId ?? 0)),
        method: E.GetMdblistListItems.methods[0],
        queryKey: [E.GetMdblistListItems.key, listId],
        enabled: listId !== null,
    })
}

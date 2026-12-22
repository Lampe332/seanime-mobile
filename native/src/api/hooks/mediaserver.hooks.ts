// geschrieben nach: nakama.hooks.ts und app-switches.hooks.ts; die Routen sind core/jellyfin/server-settings.ts

import { type QueryClient, useQueryClient } from "@tanstack/react-query"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { type SeaError, useServerMutation, useServerQuery } from "../client/requests"

/*
 * The media server (Jellyfin, Emby, Silo or Plex) of the settings page. Its routes are the app's own, so they have their own list here
 * instead of the generated endpoints.ts (core.test.ts reads both).
 */

export const MEDIASERVER_ENDPOINTS = {
    GetMediaServerStatus: { key: "MEDIASERVER-get-status", methods: ["GET"] as const, endpoint: "/api/v1/mediaserver/status" },
    MediaServerLogin: { key: "MEDIASERVER-login", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/login" },
    MediaServerLogout: { key: "MEDIASERVER-logout", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/logout" },
    StartPlexSignIn: { key: "MEDIASERVER-plex-pin", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/plex/pin" },
    CheckPlexSignIn: { key: "MEDIASERVER-plex-pin-check", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/plex/pin/check" },
    ChoosePlexServer: { key: "MEDIASERVER-plex-server", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/plex/server" },
    MediaServerRefresh: { key: "MEDIASERVER-refresh", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/refresh" },
    SaveMediaServerSettings: { key: "MEDIASERVER-save-settings", methods: ["PATCH"] as const, endpoint: "/api/v1/mediaserver/settings" },
    MediaServerPlay: { key: "MEDIASERVER-play", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/play" },
    MediaServerPlayback: { key: "MEDIASERVER-playback", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/playback" },
    GetMediaServerMapping: { key: "MEDIASERVER-get-mapping", methods: ["GET"] as const, endpoint: "/api/v1/mediaserver/mapping/{id}" },
    SaveMediaServerMapping: { key: "MEDIASERVER-save-mapping", methods: ["POST"] as const, endpoint: "/api/v1/mediaserver/mapping" },
    RemoveMediaServerMapping: { key: "MEDIASERVER-remove-mapping", methods: ["DELETE"] as const, endpoint: "/api/v1/mediaserver/mapping" },
}

/** A season of a server series with the number of its episodes */
export type MediaServerSeason = { id: string, name: string, index: number | null, episodes: number }

/** The server series a title has now (core/jellyfin/source.ts `ServerTitleMatch`) */
export type MediaServerMapping = {
    anilistId: number
    serverId: string
    seriesId: string
    name: string
    year: number
    /** "S1".."S4" automatic, "manual" by hand */
    rule: "S1" | "S2" | "S3" | "S4" | "manual"
    /** false: rule S4, not shown in the library */
    certain: boolean
    episodes: number
    seasons: MediaServerSeason[]
    /** The rows made by hand for this title (`itemId`: a series or a season) */
    mappings: { itemId: string, episodeOffset: number }[]
}

/**
 * A series or season given by hand. `mediaId` 0: it belongs to no title. The title's episode is the server's number
 * minus `episodeOffset` (-12: server episodes 1..12 become 13..24).
 */
export type SaveMediaServerMapping_Variables = { itemId: string, mediaId: number, episodeOffset?: number }
export type RemoveMediaServerMapping_Variables = { itemId: string }

/** One report of a playing server episode to its server (core/jellyfin/playback.ts `PlaybackReport`) */
export type MediaServerPlayback_Variables = {
    kind: "start" | "progress" | "stop" | "watched"
    episodeId: string
    mediaSourceId: string
    playSessionId: string
    positionSeconds: number
    paused: boolean
    watched: boolean
}

/** A server episode by its file path (`mediaserver://<server>/<episode>`) */
export type MediaServerPlay_Variables = { path: string, mediaId: number }

/**
 * The kind of server: Silo is reached through its Jellyfin compatible API; Emby speaks its own dialect (headers, /emby base);
 * Plex is signed in through plex.tv (a PIN confirmed in the browser), not with a password
 */
export type MediaServerKind = "jellyfin" | "silo" | "emby" | "plex"

/** "Sign in with Plex", step 1: the PIN and the page that confirms it (core/plex/sign-in.ts) */
export type PlexPinStart = { pinId: number, authUrl: string }
/** Step 2, asked every 2 s: still waiting, or the account's servers */
export type PlexPinCheck = { state: "waiting" } | { state: "servers", servers: { id: string, name: string }[] }

/** What the settings page shows (core/jellyfin/source.ts `ServerOverview`); never carries token or password */
export type MediaServerStatus = {
    /** Stays after signing out: the next sign-in starts with it */
    kind: MediaServerKind
    signedIn: boolean
    serverName: string
    username: string
    url: string
    sendProgress: boolean
    reading: boolean
    series: number
    matched: number
    unmatched: { seriesId: string, name: string, year: number, seasons: MediaServerSeason[], suggestion: { anilistId: number, title: string } | null }[]
    /** series = matched + unmatched + leftOutSeries */
    leftOutSeries: number
    /** rows made by hand to no title ("Belongs to nothing"); `itemId` is the series or a season, `seasonName` set for a season */
    leftOut: { itemId: string, seriesId: string, name: string, year: number, seasonName: string | null, seasons: MediaServerSeason[] }[]
    lastReadAt: number | null
    /** "unreachable", "rejected", "failed" or empty */
    problem: string
}

export type MediaServerLogin_Variables = { kind: MediaServerKind, url: string, username: string, password: string }

const E = MEDIASERVER_ENDPOINTS

/** How often the status is asked again while it is being read */
export const STATUS_READING_POLL_MS = 2000

/** Asks again while the core reads the server, and stops once it is done */
export function statusRefetchInterval(status: MediaServerStatus | undefined): number | false {
    return status?.reading ? STATUS_READING_POLL_MS : false
}

/** A reading that was running is over: the library shows the newly read series */
export function readingFinished(before: boolean, now: boolean): boolean {
    return before && !now
}

/** Whether the failure of a reading asked for at `askedAt` still counts: a later reading that worked settles it */
export function failureStands(status: Pick<MediaServerStatus, "lastReadAt">, askedAt: number): boolean {
    return status.lastReadAt === null || status.lastReadAt < askedAt
}

export function useMediaServerStatus() {
    return useServerQuery<MediaServerStatus>({
        endpoint: E.GetMediaServerStatus.endpoint,
        method: E.GetMediaServerStatus.methods[0],
        queryKey: [E.GetMediaServerStatus.key],
        enabled: true,
        refetchInterval: query => statusRefetchInterval(query.state.data),
    })
}

/** The answer of every change is the new status; it replaces the kept one */
function useKeepStatus() {
    const queryClient = useQueryClient()
    return (status: MediaServerStatus | undefined) => {
        if (status) queryClient.setQueryData([E.GetMediaServerStatus.key], status)
        else void queryClient.invalidateQueries({ queryKey: [E.GetMediaServerStatus.key] })
    }
}

export function useMediaServerLogin() {
    const keep = useKeepStatus()
    return useServerMutation<MediaServerStatus, MediaServerLogin_Variables>({
        endpoint: E.MediaServerLogin.endpoint,
        method: E.MediaServerLogin.methods[0],
        mutationKey: [E.MediaServerLogin.key],
        onSuccess: async data => keep(data),
        // the settings page shows why under the fields, in the app's language: no toast with the core's English text
        onError: async () => undefined,
    })
}

export function useMediaServerLogout() {
    const keep = useKeepStatus()
    return useServerMutation<MediaServerStatus>({
        endpoint: E.MediaServerLogout.endpoint,
        method: E.MediaServerLogout.methods[0],
        mutationKey: [E.MediaServerLogout.key],
        onSuccess: async data => keep(data),
    })
}

export function useMediaServerRefresh() {
    const keep = useKeepStatus()
    return useServerMutation<MediaServerStatus>({
        endpoint: E.MediaServerRefresh.endpoint,
        method: E.MediaServerRefresh.methods[0],
        mutationKey: [E.MediaServerRefresh.key],
        onSuccess: async data => keep(data),
        // a failed reading keeps the old series; the status then carries why
        onError: async () => keep(undefined),
    })
}

export function useSaveMediaServerSettings() {
    const keep = useKeepStatus()
    return useServerMutation<MediaServerStatus, { sendProgress: boolean }>({
        endpoint: E.SaveMediaServerSettings.endpoint,
        method: E.SaveMediaServerSettings.methods[0],
        mutationKey: [E.SaveMediaServerSettings.key],
        onSuccess: async data => keep(data),
    })
}

/** The queries a match made or taken back by hand changes: the status, the matches, the library and the anime pages */
export function forgetMatchedQueries(queryClient: QueryClient): void {
    for (const key of [E.GetMediaServerStatus.key, E.GetMediaServerMapping.key, API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key, API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.key]) {
        void queryClient.invalidateQueries({ queryKey: [key] })
    }
}

/** The server series a title has now, or null (no server, or none of its series fits) */
export function useMediaServerMapping(mediaId: number | null | undefined, enabled = true) {
    return useServerQuery<MediaServerMapping | null>({
        endpoint: E.GetMediaServerMapping.endpoint.replace("{id}", String(mediaId)),
        method: E.GetMediaServerMapping.methods[0],
        queryKey: [E.GetMediaServerMapping.key, mediaId],
        enabled: enabled && !!mediaId,
    })
}

/** Gives a series or season to a title by hand (or to none); the answer is the new status, the library follows at once */
export function useSaveMediaServerMapping(onError?: (error: SeaError) => void) {
    const queryClient = useQueryClient()
    return useServerMutation<MediaServerStatus, SaveMediaServerMapping_Variables>({
        endpoint: E.SaveMediaServerMapping.endpoint,
        method: E.SaveMediaServerMapping.methods[0],
        mutationKey: [E.SaveMediaServerMapping.key],
        onSuccess: async () => forgetMatchedQueries(queryClient),
        ...(onError ? { onError } : {}),
    })
}

/** Takes a match made by hand back: the automatic match counts again */
export function useRemoveMediaServerMapping(onError?: (error: SeaError) => void) {
    const queryClient = useQueryClient()
    return useServerMutation<MediaServerStatus, RemoveMediaServerMapping_Variables>({
        endpoint: E.RemoveMediaServerMapping.endpoint,
        method: E.RemoveMediaServerMapping.methods[0],
        mutationKey: [E.RemoveMediaServerMapping.key],
        onSuccess: async () => forgetMatchedQueries(queryClient),
        ...(onError ? { onError } : {}),
    })
}

/**
 * Tells the server how a server episode plays. The player never waits for it and never hears of a failure: no toast,
 * no retry (the next report carries the newer position).
 */
export function useMediaServerPlayback() {
    return useServerMutation<boolean, MediaServerPlayback_Variables>({
        endpoint: E.MediaServerPlayback.endpoint,
        method: E.MediaServerPlayback.methods[0],
        mutationKey: [E.MediaServerPlayback.key],
        onError: async () => undefined,
    })
}

/** Opens a server episode in the app's player (core/jellyfin/source.ts `playServerFile`); the core starts the player */
export function useMediaServerPlay(onError?: (error: SeaError) => void) {
    return useServerMutation<boolean, MediaServerPlay_Variables>({
        endpoint: E.MediaServerPlay.endpoint,
        method: E.MediaServerPlay.methods[0],
        mutationKey: [E.MediaServerPlay.key],
        ...(onError ? { onError } : {}),
    })
}

/** "Sign in with Plex": a new PIN and the page the browser opens; the page shows its own words on a failure */
export function useStartPlexSignIn() {
    return useServerMutation<PlexPinStart>({
        endpoint: E.StartPlexSignIn.endpoint,
        method: E.StartPlexSignIn.methods[0],
        mutationKey: [E.StartPlexSignIn.key],
        onError: async () => undefined,
    })
}

/** Whether the PIN was confirmed; then the account's servers (410: timed out, 404: no server) */
export function useCheckPlexSignIn() {
    return useServerMutation<PlexPinCheck, { pinId: number }>({
        endpoint: E.CheckPlexSignIn.endpoint,
        method: E.CheckPlexSignIn.methods[0],
        mutationKey: [E.CheckPlexSignIn.key],
        onError: async () => undefined,
    })
}

/** The chosen server of the account becomes the media server; the answer is the new status */
export function useChoosePlexServer() {
    const keep = useKeepStatus()
    const queryClient = useQueryClient()
    return useServerMutation<MediaServerStatus, { serverId: string }>({
        endpoint: E.ChoosePlexServer.endpoint,
        method: E.ChoosePlexServer.methods[0],
        mutationKey: [E.ChoosePlexServer.key],
        onSuccess: async data => {
            keep(data)
            void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_COLLECTION.GetLibraryCollection.key] })
            void queryClient.invalidateQueries({ queryKey: [API_ENDPOINTS.ANIME_ENTRIES.GetAnimeEntry.key] })
        },
        onError: async () => undefined,
    })
}

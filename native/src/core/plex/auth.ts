// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 Plex "Anmeldung" (Schritte 1-6) und "Authenticating with Plex" https://forums.plex.tv/t/authenticating-with-plex/609370; Ressourcen nach https://developer.plex.tv/pms/

import type { HttpFetch } from "../anilist/client"
import { type PlexIdentity, PLEX_PRODUCT, PlexFailure, askPlex, count, isRecord, plexUrl, records, text } from "./client"

/*
 * Signing in to Plex without a password: a PIN the user confirms on app.plex.tv, the account token it brings, the
 * account's servers and the first of a server's connections that answers. Nothing here keeps state or waits between
 * checks; the caller asks again every 2 s.
 */

export const PLEX_TV = "https://plex.tv"
export const PLEX_CLIENTS = "https://clients.plex.tv"
export const PLEX_AUTH_APP = "https://app.plex.tv/auth"
export const CONNECTION_TIMEOUT_MS = 5_000

export interface PlexPin {
    id: number
    code: string
    /** When plex.tv drops the PIN (ms since 1970), 0 when it names no time */
    expiresAt: number
    /** The page the user confirms the PIN on; carries the client id and the code, never a token */
    authUrl: string
}

export type PinState = { state: "waiting" } | { state: "token", token: string } | { state: "expired" }

export interface PlexConnection {
    uri: string
    local: boolean
    relay: boolean
    protocol: string
}

export interface PlexServer {
    /** `clientIdentifier` */
    id: string
    name: string
    accessToken: string
    connections: PlexConnection[]
}

export interface PlexAccount {
    id: string
    username: string
}

const timeOf = (value: unknown) => {
    const time = typeof value === "string" ? Date.parse(value) : NaN
    return Number.isNaN(time) ? 0 : time
}

/** The page that confirms a PIN */
export function pinAuthUrl(identity: PlexIdentity, code: string): string {
    return `${PLEX_AUTH_APP}#?clientID=${encodeURIComponent(identity.deviceId)}&code=${encodeURIComponent(code)}`
        + `&context%5Bdevice%5D%5Bproduct%5D=${encodeURIComponent(PLEX_PRODUCT)}`
}

/** A new PIN (POST /api/v2/pins?strong=true) */
export async function createPin(fetch: HttpFetch, identity: PlexIdentity): Promise<PlexPin> {
    const raw = await askPlex(fetch, plexUrl(PLEX_TV, "/api/v2/pins", { strong: true }), identity, { method: "POST" })
    const id = isRecord(raw) ? count(raw.id) : null
    const code = isRecord(raw) ? text(raw.code) : ""
    if (id === null || !code) throw new PlexFailure("plex.tv answered without a PIN", 200)
    return { id, code, expiresAt: isRecord(raw) ? timeOf(raw.expiresAt) : 0, authUrl: pinAuthUrl(identity, code) }
}

/** Whether the user confirmed the PIN (GET /api/v2/pins/{id}); a PIN plex.tv no longer knows or past its time is expired */
export async function checkPin(fetch: HttpFetch, identity: PlexIdentity, pinId: number, now: number): Promise<PinState> {
    let raw: unknown
    try {
        raw = await askPlex(fetch, plexUrl(PLEX_TV, `/api/v2/pins/${pinId}`), identity)
    }
    catch (error) {
        if (error instanceof PlexFailure && error.status === 404) return { state: "expired" }
        throw error
    }
    const token = isRecord(raw) ? text(raw.authToken) : ""
    if (token) return { state: "token", token }
    const expiresAt = isRecord(raw) ? timeOf(raw.expiresAt) : 0
    return expiresAt && expiresAt <= now ? { state: "expired" } : { state: "waiting" }
}

/** The account behind a token (GET /api/v2/user); fails (401) when the token is no longer valid */
export async function plexAccount(fetch: HttpFetch, identity: PlexIdentity, token: string): Promise<PlexAccount> {
    const raw = await askPlex(fetch, plexUrl(PLEX_TV, "/api/v2/user"), identity, { token })
    const id = isRecord(raw) ? text(raw.id) : ""
    if (!id) throw new PlexFailure("plex.tv answered without an account", 200)
    return { id, username: isRecord(raw) ? text(raw.username) : "" }
}

/** The account's servers (GET clients.plex.tv /api/v2/resources): the devices that provide "server" */
export async function listServers(fetch: HttpFetch, identity: PlexIdentity, token: string): Promise<PlexServer[]> {
    const raw = await askPlex(fetch, plexUrl(PLEX_CLIENTS, "/api/v2/resources", { includeHttps: 1, includeRelay: 1 }), identity, { token })
    return records(raw)
        .filter(device => text(device.provides).split(",").map(part => part.trim()).includes("server"))
        .map(device => ({
            id: text(device.clientIdentifier),
            name: text(device.name),
            accessToken: text(device.accessToken),
            connections: records(device.connections).map(connection => ({
                uri: text(connection.uri).replace(/\/+$/, ""),
                local: connection.local === true,
                relay: connection.relay === true,
                protocol: text(connection.protocol),
            })).filter(connection => connection.uri),
        }))
        .filter(server => server.id)
}

/** The order connections are tried in: local and direct, then remote and direct, then relayed */
export function connectionOrder(connections: PlexConnection[]): PlexConnection[] {
    const rank = (connection: PlexConnection) => (connection.relay ? 2 : connection.local ? 0 : 1)
    return connections.map((connection, at) => ({ connection, at }))
        .sort((a, b) => rank(a.connection) - rank(b.connection) || a.at - b.at)
        .map(entry => entry.connection)
}

/** The first connection of the server whose GET /identity answers within 5 s, in `connectionOrder` */
export async function chooseConnection(fetch: HttpFetch, identity: PlexIdentity, server: PlexServer): Promise<string> {
    for (const connection of connectionOrder(server.connections)) {
        try {
            await askPlex(fetch, plexUrl(connection.uri, "/identity"), identity, { token: server.accessToken, timeoutMs: CONNECTION_TIMEOUT_MS })
            return connection.uri
        }
        catch (error) {
            if (!(error instanceof PlexFailure)) throw error
        }
    }
    throw new PlexFailure(`no connection of the Plex server "${server.name}" answered`, 0)
}

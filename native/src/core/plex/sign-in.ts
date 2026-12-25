// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 Plex "Anmeldung" (Schritte 1-6) und §7 (Texte), Lauf P2

import { CoreError } from "../errors"
import { type ServerOverview, serverOverview } from "../jellyfin/overview"
import { saveServerSettings, serverSettingsOf } from "../jellyfin/source"
import type { CoreEnvironment } from "../registry"
import { checkPin, chooseConnection, createPin, listServers, plexAccount } from "./auth"
import { type PlexIdentity, PlexFailure } from "./client"

/*
 * The routes of "Sign in with Plex": a PIN and its page (the app opens it in the browser), the check every 2 s that
 * brings the account's servers, the chosen server. The account token goes to the safe store
 * (`MEDIASERVER_ACCOUNT_SECRET`), the server's token to `MEDIASERVER_TOKEN_SECRET`; neither reaches an answer, a log
 * or an error text.
 */

export const MEDIASERVER_ACCOUNT_SECRET = "seanime-mediaserver-account-token"

interface PlexPinStart {
    pinId: number
    authUrl: string
}

type PlexPinCheck = { state: "waiting" } | { state: "servers", servers: { id: string, name: string }[] }

const field = (body: unknown, name: string): unknown => (typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined)

/** A failure of plex.tv or the server in the words the settings page shows; never the token, never Plex's own text */
export function plexFailureOf(error: unknown): Error {
    if (error instanceof CoreError) return error
    if (!(error instanceof PlexFailure)) return new CoreError("Something went wrong while asking the server", 500)
    if (error.status === 0) return new CoreError("The Plex server cannot be reached right now. Check that it is running and in the same network.", 504)
    if (error.status === 401 || error.status === 403) return new CoreError("Plex did not accept the sign-in. Sign in with Plex again.", 422)
    if (error.status === 429) return new CoreError("Too many sign-in attempts. Wait a minute and try again.", 429)
    return new CoreError(`Plex answered with an error (${error.status})`, 502)
}

/** The app's Plex identity; a new client identifier is kept at once, so that the PIN and the server see the same one */
async function identityOf(environment: CoreEnvironment): Promise<PlexIdentity> {
    if (!environment.keepSecret) throw new CoreError("This device cannot keep the server's sign-in safely", 500)
    const before = await serverSettingsOf(environment)
    const identity = {
        device: before.device || "Android",
        deviceId: before.deviceId || `${environment.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
        version: environment.appBuild?.() || before.version || "0",
    }
    if (!before.deviceId) await saveServerSettings(identity, environment)
    return identity
}

/** POST /api/v1/mediaserver/plex/pin: a new PIN and the page that confirms it */
export async function startPlexSignIn(environment: CoreEnvironment): Promise<PlexPinStart> {
    const identity = await identityOf(environment)
    try {
        const pin = await createPin(environment.fetch, identity)
        return { pinId: pin.id, authUrl: pin.authUrl }
    }
    catch (error) {
        throw plexFailureOf(error)
    }
}

/** POST /api/v1/mediaserver/plex/pin/check {pinId}: still waiting, or the account's servers (410: timed out, 404: no server) */
export async function checkPlexSignIn(body: unknown, environment: CoreEnvironment): Promise<PlexPinCheck> {
    const pinId = field(body, "pinId")
    if (typeof pinId !== "number" || !Number.isInteger(pinId) || pinId <= 0) throw new CoreError("pinId must be a whole number", 400)
    const identity = await identityOf(environment)
    try {
        const pin = await checkPin(environment.fetch, identity, pinId, environment.now())
        if (pin.state === "waiting") return { state: "waiting" }
        if (pin.state === "expired") throw new CoreError("The Plex sign-in timed out. Try again.", 410)
        await environment.keepSecret?.(MEDIASERVER_ACCOUNT_SECRET, pin.token)
        const servers = await listServers(environment.fetch, identity, pin.token)
        if (servers.length === 0) {
            await environment.keepSecret?.(MEDIASERVER_ACCOUNT_SECRET, null)
            throw new CoreError("No Plex server found in this account.", 404)
        }
        return { state: "servers", servers: servers.map(server => ({ id: server.id, name: server.name || server.id })) }
    }
    catch (error) {
        throw plexFailureOf(error)
    }
}

/** POST /api/v1/mediaserver/plex/server {serverId}: the first connection of that server that answers becomes the server */
export async function choosePlexServer(body: unknown, environment: CoreEnvironment): Promise<ServerOverview> {
    const asked = field(body, "serverId")
    const serverId = typeof asked === "string" ? asked.trim() : ""
    if (!serverId) throw new CoreError("Choose a server", 400)
    const identity = await identityOf(environment)
    const accountToken = await environment.secret(MEDIASERVER_ACCOUNT_SECRET)
    if (!accountToken) throw new CoreError("The Plex sign-in timed out. Try again.", 410)
    let saved: Record<string, string>
    try {
        const server = (await listServers(environment.fetch, identity, accountToken)).find(one => one.id === serverId)
        if (!server || !server.accessToken) throw new CoreError("No Plex server found in this account.", 404)
        const url = await chooseConnection(environment.fetch, identity, server)
        const account = await plexAccount(environment.fetch, identity, accountToken)
        saved = {
            token: server.accessToken, kind: "plex", url, serverId: server.id, serverName: server.name || url.replace(/^https?:\/\//i, "").split("/")[0],
            userId: account.id, username: account.username, ...identity,
        }
    }
    catch (error) {
        throw plexFailureOf(error)
    }
    await saveServerSettings(saved, environment)
    return serverOverview(environment)
}

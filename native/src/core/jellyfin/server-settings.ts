// geschrieben nach: Seanime_Jellyfin_Plan.md (Bau-Stück 3) und den Nakama-Routen in core/registry.ts

import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"
import { MEDIASERVER_ACCOUNT_SECRET, plexFailureOf } from "../plex/sign-in"
import { PlexFailure } from "../plex/client"
import { JellyfinFailure, type JellyfinIdentity, authenticateByName, publicServerInfo } from "./client"
import { type ServerKind, refreshServerLibrary, saveServerSettings, serverSettingsOf } from "./source"
import { type ServerOverview, removeServerMapping, saveServerMapping, serverOverview } from "./overview"

/*
 * The routes of the "Media server" settings page: sign in, sign out, the status, read again and the progress switch.
 * The password is only sent to the server; it is never kept, logged or written into an error. The token goes to the
 * safe store (saveServerSettings) and never into an answer. Errors carry their own words, never the server's.
 */

/** http:// or https://, a host, an optional sub path; nothing else */
const ADDRESS = /^https?:\/\/[^\s/?#@]+(\/[^\s?#]*)?$/i

const field = (body: unknown, name: string) => {
    const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined
    return typeof value === "string" ? value : ""
}

const hostOf = (address: string) => address.replace(/^https?:\/\//i, "").split("/")[0]

/** The kind a sign-in asks for: missing means Jellyfin (older callers), anything but the three kinds is refused */
function kindOf(body: unknown): ServerKind {
    const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>).kind : undefined
    if (value === undefined) return "jellyfin"
    if (value === "jellyfin" || value === "silo" || value === "emby") return value
    throw new CoreError("The server type must be jellyfin, silo or emby", 400)
}

const isJellyfinProduct = (productName: string) => /jellyfin/i.test(productName)

/**
 * Jellyfin chosen, the public info answered, but the server is no Jellyfin: a 404 on the sign-in, or a 401 from a server that names another
 * product. A server naming no product at all and refusing the password keeps the plain wrong-login words.
 */
const looksLikeEmby = (error: unknown, productName: string) => error instanceof JellyfinFailure && !isJellyfinProduct(productName)
    && (error.status === 404 || (error.status === 401 && productName !== ""))

/**
 * Emby picked, but nothing answered under `/emby` (a Jellyfin server said "No Emby server answered"): the
 * public info at the plain address names the product, Jellyfin's means the wrong kind was picked
 */
async function isJellyfinWithoutEmbyBase(error: unknown, url: string, identity: Omit<JellyfinIdentity, "dialect">, environment: CoreEnvironment) {
    if (!(error instanceof JellyfinFailure) || error.status === 0) return false
    const info = await publicServerInfo(environment.fetch, url, { ...identity, dialect: "jellyfin" }).catch(() => null)
    return !!info && isJellyfinProduct(info.productName)
}

/** A failure of the server in words the settings page shows; status 422: wrong login, 429: too many tries, 504: no answer, 502: no such server */
function failureOf(error: unknown, kind: ServerKind): Error {
    if (error instanceof CoreError) return error
    if (error instanceof PlexFailure) return plexFailureOf(error)
    if (!(error instanceof JellyfinFailure)) return new CoreError("Something went wrong while asking the server", 500)
    if (error.status === 429) return new CoreError("Too many sign-in attempts. Wait a minute and try again.", 429)
    if (error.status === 401 || error.status === 403) {
        return new CoreError(kind === "silo" ? "Wrong username or password. For a Silo profile write name#profile." : "Wrong username or password", 422)
    }
    if (error.status === 0) return new CoreError("The server did not answer. Check the address and that the server is running.", 504)
    if (error.status === 200 || error.status === 404) {
        if (kind === "emby") return new CoreError("No Emby server answered at this address. Use the address with port, 8096 by default.", 502)
        return new CoreError(kind === "silo"
            ? "No Silo server answered at this address. Turn on the Jellyfin compatible API in Silo's admin settings and use its port, 8096 by default."
            : "No Jellyfin server answered at this address", 502)
    }
    return new CoreError(`The server answered with an error (${error.status})`, 502)
}

/** Signs in with address, username and password; nothing changes when it fails */
export async function signInToServer(body: unknown, environment: CoreEnvironment): Promise<ServerOverview> {
    const url = field(body, "url").trim().replace(/\/+$/, "")
    const username = field(body, "username").trim()
    const password = field(body, "password")
    const kind = kindOf(body)
    if (!ADDRESS.test(url)) throw new CoreError("The address must start with http:// or https:// and name a server", 400)
    if (!username) throw new CoreError("Enter a username", 400)
    // Silo refuses an empty password: no need to ask it
    if (kind === "silo" && !password) throw new CoreError("Enter the password", 400)
    if (!environment.keepSecret) throw new CoreError("This device cannot keep the server's sign-in safely", 500)
    const before = await serverSettingsOf(environment)
    const identity = {
        device: before.device || "Android",
        deviceId: before.deviceId || `${environment.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`,
        version: environment.appBuild?.() || before.version || "0",
    }
    const asking = { ...identity, dialect: kind === "emby" ? "emby" as const : "jellyfin" as const }
    let saved: Record<string, string>
    let productName: string | null = null
    try {
        const info = await publicServerInfo(environment.fetch, url, asking)
        productName = info.productName
        if (kind === "emby" && isJellyfinProduct(productName)) throw new CoreError("This is a Jellyfin server. Choose Jellyfin as the server type.", 422)
        const session = await authenticateByName(environment.fetch, url, asking, username, password)
        saved = {
            token: session.token, serverId: session.serverId || info.serverId, serverName: info.name || hostOf(url),
            url: session.url, userId: session.userId, username, kind, ...identity,
        }
    }
    catch (error) {
        if (kind === "jellyfin" && productName !== null && looksLikeEmby(error, productName)) throw new CoreError("This looks like an Emby server. Choose Emby as the server type.", 422)
        if (kind === "emby" && productName === null && await isJellyfinWithoutEmbyBase(error, url, identity, environment)) {
            throw new CoreError("This is a Jellyfin server. Choose Jellyfin as the server type.", 422)
        }
        throw failureOf(error, kind)
    }
    await saveServerSettings(saved, environment)
    return serverOverview(environment)
}

/** Signs out: the token (and the Plex account's), the server's settings and the kept series go; hand-made matches stay, and so does the kind (the next sign-in starts with it) */
export async function signOutOfServer(environment: CoreEnvironment): Promise<ServerOverview> {
    await saveServerSettings({ token: "", serverId: "", serverName: "", url: "", userId: "", username: "", sendProgress: false }, environment)
    await environment.keepSecret?.(MEDIASERVER_ACCOUNT_SECRET, null)
    return serverOverview(environment)
}

/** "Read again": reads the server now; when it fails the kept series stay */
export async function readServerAgain(environment: CoreEnvironment): Promise<ServerOverview> {
    try {
        await refreshServerLibrary(environment)
    }
    catch (error) {
        throw failureOf(error, (await serverSettingsOf(environment)).kind)
    }
    return serverOverview(environment)
}

/** POST /api/v1/mediaserver/mapping {itemId, mediaId, episodeOffset?}: a series or season given by hand; the new status */
export async function saveServerMatch(body: unknown, environment: CoreEnvironment): Promise<ServerOverview> {
    await saveServerMapping(body, environment)
    return serverOverview(environment)
}

/** DELETE /api/v1/mediaserver/mapping {itemId}: back to the automatic match; the new status */
export async function removeServerMatch(body: unknown, environment: CoreEnvironment): Promise<ServerOverview> {
    await removeServerMapping(field(body, "itemId"), environment)
    return serverOverview(environment)
}

/** The switch for sending progress to the server */
export async function setServerSendProgress(body: unknown, environment: CoreEnvironment): Promise<ServerOverview> {
    const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>).sendProgress : undefined
    if (typeof value !== "boolean") throw new CoreError("sendProgress must be true or false", 400)
    await saveServerSettings({ sendProgress: value }, environment)
    return serverOverview(environment)
}

// geschrieben nach: Seanime_Jellyfin_Plan.md §4 (Pfade, Abfrage-Felder, Kopfzeile) und den Feldern aus Jellyfin BaseItemDto.cs [J8], MediaStream.cs [J13], AuthenticationResult.cs [J3]; gegen die echte Aufzeichnung jellyfin.recorded.json (Jellyfin 12.4.0) geprüft

import type { HttpFetch } from "../anilist/client"

/*
 * The client of a Jellyfin server: the Authorization line, the calls for signing in, series, seasons and episodes, and
 * their answers in the app's form. `fetch` is handed in like the environment's (core/library/metadata.ts); nothing here
 * keeps state. Own rules:
 *
 * - Every call carries `Authorization: MediaBrowser Client=…, Device=…, DeviceId=…, Version=…, Token=…`, the five fields
 *   the server reads [J1]. Before signing in there is no token: the line then ends after `Version`.
 * - The token never goes into an address. A quote in a value cannot be written in the line and becomes `'`.
 * - The server's address may carry a sub path (`https://host/jellyfin`); a trailing slash is dropped.
 * - Any status other than 200, an answer that is not JSON or a timeout after 10 s: `JellyfinFailure`.
 * - One server at a time, but everything carries the server's id (`ServerId` of the sign-in).
 */

type Json = Record<string, unknown>

export const JELLYFIN_CLIENT = "Seanime Mobile"
const JELLYFIN_TIMEOUT_MS = 10_000
/** The lists of a big library or a very long series, also from a disk that has to wake up */
const LIBRARY_TIMEOUT_MS = 30_000

/** How the server is spoken to: Emby is Jellyfin's origin with its own header lines, the `/emby` base and a few paths */
export type ServerDialect = "jellyfin" | "emby"

/** Who asks: the app on this device */
export interface JellyfinIdentity {
    device: string
    deviceId: string
    version: string
    /** Missing reads as "jellyfin" */
    dialect?: ServerDialect
}

/** A signed-in server */
export interface JellyfinSession {
    serverId: string
    url: string
    userId: string
    token: string
    identity: JellyfinIdentity
}

export interface JellyfinSeries {
    serverId: string
    id: string
    type: string
    name: string
    year: number
    providerIds: Record<string, string>
    path: string
    /** a movie's own files (a series has none) */
    mediaSources?: JellyfinMediaSource[]
}

export interface JellyfinSeason {
    id: string
    seriesId: string
    /** `IndexNumber`; 0 = specials, null when the server has none */
    index: number | null
    name: string
    year: number
    providerIds: Record<string, string>
}

export interface JellyfinStream {
    index: number
    type: string
    /** `Codec` ("subrip", "ass", "h264", …), empty when the server names none */
    codec: string
    language: string
    /** `DisplayTitle`, the server's name for the track */
    title: string
    isExternal: boolean
    /** `IsTextSubtitleStream`: a subtitle the server can hand out as text */
    isText: boolean
    isDefault: boolean
}

export interface JellyfinMediaSource {
    id: string
    container: string
    streams: JellyfinStream[]
}

export interface JellyfinEpisode {
    id: string
    seriesId: string
    seasonId: string
    /** `ParentIndexNumber`: the season's number, null when the server has none */
    season: number | null
    /** `IndexNumber`: the episode's number in its season, null when the server has none */
    index: number | null
    name: string
    providerIds: Record<string, string>
    mediaSources: JellyfinMediaSource[]
}

/** The server could not be asked or did not answer usefully */
export class JellyfinFailure extends Error {
    readonly status: number
    /** the time limit ran out (status 0), unlike a server that cannot be reached */
    readonly timedOut: boolean

    constructor(message: string, status: number, timedOut = false) {
        super(message)
        this.name = "JellyfinFailure"
        this.status = status
        this.timedOut = timedOut
    }
}

const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value)
const text = (value: unknown) => (typeof value === "string" ? value : "")
const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null)
const quoted = (value: string) => `"${value.replace(/"/g, "'")}"`

/** The Authorization line; without a token (before signing in) the `Token` field is left out */
export function authorizationHeader(identity: JellyfinIdentity, token?: string): string {
    const fields = [
        `Client=${quoted(JELLYFIN_CLIENT)}`,
        `Device=${quoted(identity.device)}`,
        `DeviceId=${quoted(identity.deviceId)}`,
        `Version=${quoted(identity.version)}`,
    ]
    if (token) fields.push(`Token=${quoted(token)}`)
    return `MediaBrowser ${fields.join(", ")}`
}

/**
 * The header lines that say who asks. Jellyfin: the Authorization line above. Emby: `X-Emby-Authorization: Emby UserId=…,
 * Client=…, Device=…, DeviceId=…, Version=…` and the token in its own `X-Emby-Token`; UserId and token only when known.
 */
export function serverHeaders(identity: JellyfinIdentity, token?: string, userId?: string): Record<string, string> {
    if (identity.dialect !== "emby") return { Authorization: authorizationHeader(identity, token) }
    const fields = [
        `Client=${quoted(JELLYFIN_CLIENT)}`,
        `Device=${quoted(identity.device)}`,
        `DeviceId=${quoted(identity.deviceId)}`,
        `Version=${quoted(identity.version)}`,
    ]
    if (userId) fields.unshift(`UserId=${quoted(userId)}`)
    const headers: Record<string, string> = { "X-Emby-Authorization": `Emby ${fields.join(", ")}` }
    if (token) headers["X-Emby-Token"] = token
    return headers
}

/** The base all paths hang off: the address itself, for Emby `<address>/emby` (an address already ending in /emby is kept) */
export function serverBase(url: string, dialect: ServerDialect = "jellyfin"): string {
    const base = url.replace(/\/+$/, "")
    return dialect === "emby" && !/\/emby$/i.test(base) ? `${base}/emby` : base
}

/** The address of a path on the server, with its query (empty values left out) */
export function jellyfinUrl(base: string, path: string, query: Record<string, string | number | boolean | undefined> = {}, dialect: ServerDialect = "jellyfin"): string {
    const pairs = Object.entries(query)
        .filter((pair): pair is [string, string | number | boolean] => pair[1] !== undefined && pair[1] !== "")
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    return serverBase(base, dialect) + path + (pairs.length ? `?${pairs.join("&")}` : "")
}

const sessionHeaders = (session: JellyfinSession) => serverHeaders(session.identity, session.token, session.userId)
const sessionUrl = (session: JellyfinSession, path: string, query?: Record<string, string | number | boolean | undefined>) =>
    jellyfinUrl(session.url, path, query, session.identity.dialect)

/**
 * Tells the server something it answers without content (a playback report: 204). The token goes in a header line
 * only; a failure names the status or the time limit, never the address.
 */
export async function tellServer(fetch: HttpFetch, session: JellyfinSession, path: string, body?: Json, query: Record<string, string> = {}): Promise<void> {
    await ask(fetch, sessionUrl(session, path, query), sessionHeaders(session), "POST", body, true)
}

async function ask(fetch: HttpFetch, url: string, who: Record<string, string>, method = "GET", body?: Json, noContent = false, timeoutMs = JELLYFIN_TIMEOUT_MS): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    // the time limit holds even for a fetch that does not listen to the signal
    const tooLate = () => new JellyfinFailure("Jellyfin did not answer in time", 0, true)
    const late = new Promise<never>((_resolve, reject) => controller.signal.addEventListener("abort", () => reject(tooLate())))
    try {
        const headers: Record<string, string> = { Accept: "application/json", ...who }
        if (body) headers["Content-Type"] = "application/json"
        const response = await Promise.race([fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: controller.signal }), late])
        if (noContent ? response.status < 200 || response.status > 299 : response.status !== 200) throw new JellyfinFailure(`Jellyfin answered ${response.status}`, response.status)
        if (noContent) return null
        return JSON.parse(await Promise.race([response.text(), late]))
    }
    catch (error) {
        if (error instanceof JellyfinFailure) throw error
        if (controller.signal.aborted) throw tooLate()
        throw new JellyfinFailure(error instanceof Error ? error.message : "Jellyfin could not be asked", 0)
    }
    finally {
        clearTimeout(timer)
    }
}

function providerIdsOf(raw: unknown): Record<string, string> {
    const ids: Record<string, string> = {}
    if (!isRecord(raw)) return ids
    for (const [key, value] of Object.entries(raw)) if (typeof value === "string" && value !== "") ids[key] = value
    return ids
}

/** A provider id by its key, case ignored ("Tvdb", "AniList", "AniDB", …) */
export function providerId(ids: Record<string, string>, key: string): string {
    const wanted = key.toLowerCase()
    for (const [name, value] of Object.entries(ids)) if (name.toLowerCase() === wanted) return value
    return ""
}

const itemsOf = (raw: unknown): Json[] => (isRecord(raw) && Array.isArray(raw.Items) ? raw.Items.filter(isRecord) : [])

export function seriesOf(serverId: string, raw: Json): JellyfinSeries {
    return {
        serverId,
        id: text(raw.Id),
        type: text(raw.Type),
        name: text(raw.Name),
        year: count(raw.ProductionYear) ?? 0,
        providerIds: providerIdsOf(raw.ProviderIds),
        path: text(raw.Path),
        ...(Array.isArray(raw.MediaSources) ? { mediaSources: raw.MediaSources.filter(isRecord).map(mediaSourceOf) } : {}),
    }
}

export function seasonOfItem(raw: Json): JellyfinSeason {
    return {
        id: text(raw.Id),
        seriesId: text(raw.SeriesId),
        index: count(raw.IndexNumber),
        name: text(raw.Name),
        year: count(raw.ProductionYear) ?? 0,
        providerIds: providerIdsOf(raw.ProviderIds),
    }
}

function mediaSourceOf(raw: Json): JellyfinMediaSource {
    const streams = Array.isArray(raw.MediaStreams) ? raw.MediaStreams.filter(isRecord) : []
    return {
        id: text(raw.Id),
        container: text(raw.Container),
        streams: streams.map(stream => ({
            index: count(stream.Index) ?? 0,
            type: text(stream.Type),
            codec: text(stream.Codec),
            language: text(stream.Language),
            title: text(stream.DisplayTitle),
            isExternal: stream.IsExternal === true,
            isText: stream.IsTextSubtitleStream === true,
            isDefault: stream.IsDefault === true,
        })),
    }
}

export function episodeOfItem(raw: Json): JellyfinEpisode {
    return {
        id: text(raw.Id),
        seriesId: text(raw.SeriesId),
        seasonId: text(raw.SeasonId),
        season: count(raw.ParentIndexNumber),
        index: count(raw.IndexNumber),
        name: text(raw.Name),
        providerIds: providerIdsOf(raw.ProviderIds),
        mediaSources: (Array.isArray(raw.MediaSources) ? raw.MediaSources.filter(isRecord) : []).map(mediaSourceOf),
    }
}

/** Signs in with name and password (POST /Users/AuthenticateByName); the password is only sent, never kept */
export async function authenticateByName(
    fetch: HttpFetch, url: string, identity: JellyfinIdentity, username: string, password: string,
): Promise<JellyfinSession> {
    const raw = await ask(fetch, jellyfinUrl(url, "/Users/AuthenticateByName", {}, identity.dialect), serverHeaders(identity), "POST", { Username: username, Pw: password })
    const token = isRecord(raw) ? text(raw.AccessToken) : ""
    const user = isRecord(raw) && isRecord(raw.User) ? raw.User : {}
    const serverId = isRecord(raw) ? text(raw.ServerId) || text(user.ServerId) : ""
    if (!token || !text(user.Id)) throw new JellyfinFailure("Jellyfin sign-in answered without token or user", 200)
    return { serverId, url: url.replace(/\/+$/, ""), userId: text(user.Id), token, identity }
}

/**
 * The server's public info before signing in (GET /System/Info/Public): its id, name and `ProductName` (Jellyfin says
 * "Jellyfin Server", Emby names none or its own); fails when no server answers
 */
export async function publicServerInfo(fetch: HttpFetch, url: string, identity: JellyfinIdentity): Promise<{ serverId: string, name: string, productName: string }> {
    const raw = await ask(fetch, jellyfinUrl(url, "/System/Info/Public", {}, identity.dialect), serverHeaders(identity))
    if (!isRecord(raw) || !text(raw.Id)) throw new JellyfinFailure("no Jellyfin server answered at this address", 200)
    return { serverId: text(raw.Id), name: text(raw.ServerName), productName: text(raw.ProductName) }
}

/** One page of the user's series and movies (GET /Items; Emby: GET /Users/{userId}/Items) */
export async function listSeries(
    fetch: HttpFetch, session: JellyfinSession, startIndex = 0, limit = 200,
): Promise<{ items: JellyfinSeries[], total: number }> {
    const url = session.identity.dialect === "emby"
        ? sessionUrl(session, `/Users/${encodeURIComponent(session.userId)}/Items`, {
            Recursive: true, IncludeItemTypes: "Series,Movie", Fields: "ProviderIds,Path,MediaSources", StartIndex: startIndex, Limit: limit,
        })
        : sessionUrl(session, "/Items", {
            userId: session.userId, includeItemTypes: "Series,Movie", recursive: true, fields: "ProviderIds,Path,MediaSources", startIndex, limit,
        })
    const raw = await ask(fetch, url, sessionHeaders(session), "GET", undefined, false, LIBRARY_TIMEOUT_MS)
    const items = itemsOf(raw).map(item => seriesOf(session.serverId, item))
    return { items, total: isRecord(raw) ? count(raw.TotalRecordCount) ?? items.length : items.length }
}

/** The seasons of a series (GET /Shows/{seriesId}/Seasons) */
export async function listSeasons(fetch: HttpFetch, session: JellyfinSession, seriesId: string): Promise<JellyfinSeason[]> {
    const raw = await ask(fetch, sessionUrl(session, `/Shows/${encodeURIComponent(seriesId)}/Seasons`, {
        userId: session.userId, fields: "ProviderIds",
    }), sessionHeaders(session))
    return itemsOf(raw).map(seasonOfItem)
}

/** The episodes of a series that have a file, all seasons or one (GET /Shows/{seriesId}/Episodes) */
export async function listEpisodes(fetch: HttpFetch, session: JellyfinSession, seriesId: string, seasonId?: string): Promise<JellyfinEpisode[]> {
    const raw = await ask(fetch, sessionUrl(session, `/Shows/${encodeURIComponent(seriesId)}/Episodes`, {
        userId: session.userId, seasonId, fields: "ProviderIds,MediaSources", isMissing: false,
    }), sessionHeaders(session), "GET", undefined, false, LIBRARY_TIMEOUT_MS)
    return itemsOf(raw).map(episodeOfItem)
}

// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 "Architektur", Lauf M0 (die bisherigen Aufrufe aus source.ts und playback.ts)

import type { MediaServer, MediaServerEnvironment, PlayableFile } from "../mediaserver/server"
import {
    type JellyfinEpisode, type JellyfinMediaSource, type JellyfinSeries, type JellyfinSession, type ServerDialect,
    jellyfinUrl, listEpisodes, listSeasons, listSeries, serverHeaders, tellServer,
} from "./client"
import type { ServerShow } from "./match"
import type { PlaybackReport } from "./playback"
import type { ServerKind } from "./source"

/*
 * Jellyfin, Silo and Emby as a `MediaServer`: one client (client.ts), Emby in its own dialect (`identity.dialect`).
 */

type Json = Record<string, unknown>

export const REQUESTS_AT_ONCE = 4
export const TICKS_PER_SECOND = 10_000_000
const PAGE = 200

/* ── Reading ──────────────────────────────────────────────────────────── */

/** A movie as a series of one season with one episode, so that the rules for series fit it */
export function movieShow(series: JellyfinSeries): ServerShow {
    return { series, seasons: [], episodes: [{ id: series.id, seriesId: series.id, seasonId: "", season: 1, index: 1, name: series.name, providerIds: {}, mediaSources: series.mediaSources ?? [] }] }
}

/** Runs `work` over the items with at most `limit` of them at once; the first failure fails all */
export async function atMost<T>(limit: number, items: T[], work: (item: T) => Promise<void>): Promise<void> {
    let next = 0
    let failed = false
    const worker = async () => {
        while (!failed && next < items.length) {
            const item = items[next++]
            try {
                await work(item)
            }
            catch (error) {
                failed = true
                throw error
            }
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
}

/** The shows of the reading before, by the server's series id */
export type KeptShows = ReadonlyMap<string, ServerShow>

const timedOut = (error: unknown) => error instanceof Error && "timedOut" in error && error.timedOut === true

/** An answer that concerns the whole server: not reached (0) or a sign-in it does not accept. One series that takes too long does not */
function endsReading(error: unknown): boolean {
    if (timedOut(error)) return false
    const status = error instanceof Error && "status" in error ? error.status : undefined
    return typeof status !== "number" || status === 0 || status === 401 || status === 403
}

/**
 * Reads the seasons and episodes of each series. One the server fails on stays as it was kept (or is left out), so that
 * it does not hold up the others; a server not reached, a refused sign-in, a failure on every series or only timeouts in
 * a row (as many as are asked at once) fail all.
 */
export async function readEachShow(series: JellyfinSeries[], kept: KeptShows, read: (item: JellyfinSeries) => Promise<ServerShow>): Promise<Map<string, ServerShow>> {
    const shows = new Map<string, ServerShow>()
    let failures = 0
    let silent = 0
    await atMost(REQUESTS_AT_ONCE, series, async item => {
        try {
            shows.set(item.id, await read(item))
            silent = 0
        }
        catch (error) {
            silent = timedOut(error) ? silent + 1 : 0
            if (endsReading(error) || ++failures === series.length || silent >= REQUESTS_AT_ONCE) throw error
            const before = kept.get(item.id)
            if (before) shows.set(item.id, before)
        }
    })
    return shows
}

/** Every series and movie of the server with its seasons and episodes, in the server's order */
async function listShows(session: JellyfinSession, environment: MediaServerEnvironment, kept: KeptShows): Promise<ServerShow[]> {
    const all: JellyfinSeries[] = []
    for (let start = 0; ; start += PAGE) {
        const page = await listSeries(environment.fetch, session, start, PAGE)
        all.push(...page.items)
        if (page.items.length === 0 || start + page.items.length >= page.total) break
        await environment.pause("mediaserver series")
    }
    const series = all.filter(item => item.id)
    const read = await readEachShow(series.filter(item => item.type !== "Movie"), kept, async item => {
        await environment.pause("mediaserver series")
        const seasons = await listSeasons(environment.fetch, session, item.id)
        const episodes = await listEpisodes(environment.fetch, session, item.id)
        return { series: item, seasons, episodes }
    })
    return series.flatMap(item => (item.type === "Movie" ? movieShow(item) : read.get(item.id) ?? []))
}

/* ── Playing ──────────────────────────────────────────────────────────── */

/** A new id for one playing (Jellyfin's `PlaySessionId`): 32 hex digits */
function newPlaySessionId(now: number): string {
    let id = now.toString(16)
    while (id.length < 32) id += Math.floor(Math.random() * 16).toString(16)
    return id.slice(0, 32)
}

/**
 * The address of a server episode's original file, played as it is (`static=true`, no conversion). The token is never
 * part of it: it goes in the Authorization line (`requestHeaders`).
 */
export function serverStreamAddress(session: JellyfinSession, episodeId: string, mediaSourceId: string, playSessionId: string): string {
    return jellyfinUrl(session.url, `/Videos/${encodeURIComponent(episodeId)}/stream`, { static: true, mediaSourceId, deviceId: session.identity.deviceId, playSessionId }, session.identity.dialect)
}

/** The file endings the server's subtitle address takes, by the track's codec; any other text subtitle is asked as srt */
const SUBTITLE_FORMATS: Record<string, string> = { subrip: "srt", srt: "srt", ass: "ass", ssa: "ass", webvtt: "vtt", vtt: "vtt" }

/** A subtitle file of the server in the player's form (`subtitleTracks` of the played file) */
export interface ServerSubtitleTrack {
    index: number
    src: string
    label: string
    language: string
    type: string
    default: boolean
}

/**
 * The subtitle files that lie next to a server episode's video (`IsExternal`, text only), each with the address
 * GET /Videos/{itemId}/{mediaSourceId}/Subtitles/{index}/Stream.{format}. The address carries no token: the server
 * hands subtitles out without one (recorded: 200 without the Authorization line), and the player sends the line anyway.
 * The index is the server's and may be 0: an external track stands before the video's own.
 */
export function serverSubtitleTracks(session: JellyfinSession, episodeId: string, source: JellyfinMediaSource | undefined): ServerSubtitleTrack[] {
    if (!source) return []
    return source.streams.filter(stream => stream.type === "Subtitle" && stream.isExternal && stream.isText).map(stream => {
        const format = SUBTITLE_FORMATS[stream.codec.toLowerCase()] ?? "srt"
        const path = `/Videos/${encodeURIComponent(episodeId)}/${encodeURIComponent(source.id || episodeId)}/Subtitles/${stream.index}/Stream.${format}`
        return { index: stream.index, src: jellyfinUrl(session.url, path, {}, session.identity.dialect), label: stream.title || stream.language || "External", language: stream.language, type: format, default: stream.isDefault }
    })
}

function playable(session: JellyfinSession, episode: JellyfinEpisode, now: number): PlayableFile {
    // one version: Jellyfin names its source after the item, Silo gives every version its own id (a movie read as one
    // episode carries none); the source's id wins, else the episode's id
    const source = episode.mediaSources[0]
    const mediaSourceId = source?.id || episode.id
    const playSessionId = newPlaySessionId(now)
    return {
        streamUrl: serverStreamAddress(session, episode.id, mediaSourceId, playSessionId),
        requestHeaders: serverHeaders(session.identity, session.token, session.userId),
        mediaSourceId,
        playSessionId,
        container: (source?.container ?? "").split(",")[0].toLowerCase(),
        subtitleTracks: serverSubtitleTracks(session, episode.id, source),
    }
}

/* ── Reports ──────────────────────────────────────────────────────────── */

export interface ServerCall {
    path: string
    query?: Record<string, string>
    body?: Json
}

/** Seconds as the server's ticks; anything that is not a time is the start */
export function positionTicks(seconds: number): number {
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * TICKS_PER_SECOND) : 0
}

/** What a report asks of the server, in order; Emby marks played under the user (`/Users/{userId}/PlayedItems/{id}`) */
export function playbackCalls(report: PlaybackReport, userId: string, dialect: ServerDialect = "jellyfin"): ServerCall[] {
    const played: ServerCall = dialect === "emby"
        ? { path: `/Users/${encodeURIComponent(userId)}/PlayedItems/${encodeURIComponent(report.episodeId)}` }
        : { path: `/UserPlayedItems/${encodeURIComponent(report.episodeId)}`, query: { userId } }
    const state = { ItemId: report.episodeId, MediaSourceId: report.mediaSourceId, PositionTicks: positionTicks(report.positionSeconds), PlaySessionId: report.playSessionId }
    const playing = { ...state, IsPaused: report.paused, PlayMethod: "DirectPlay", CanSeek: true }
    switch (report.kind) {
        case "start":
            return [{ path: "/Sessions/Playing", body: playing }]
        case "progress":
            return [{ path: "/Sessions/Playing/Progress", body: playing }]
        case "stop":
            return report.watched ? [{ path: "/Sessions/Playing/Stopped", body: state }, played] : [{ path: "/Sessions/Playing/Stopped", body: state }]
        case "watched":
            return [played]
    }
}

async function report(report: PlaybackReport, session: JellyfinSession, environment: MediaServerEnvironment): Promise<boolean> {
    let all = true
    for (const call of playbackCalls(report, session.userId, session.identity.dialect)) {
        // "watched" still goes when "Stopped" failed
        try {
            await tellServer(environment.fetch, session, call.path, call.body, call.query)
        }
        catch {
            all = false
        }
    }
    return all
}

/** Jellyfin, Silo or Emby behind the shared interface */
export function jellyfinServer(kind: ServerKind, session: JellyfinSession, environment: MediaServerEnvironment): MediaServer {
    return {
        kind,
        serverId: session.serverId,
        listShows: (kept = new Map()) => listShows(session, environment, kept),
        playable: async episode => playable(session, episode, environment.now()),
        report: one => report(one, session, environment),
    }
}

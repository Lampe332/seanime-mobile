// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 Plex "Abspielen" (Direct Play) und "Fortschritt" (/:/timeline, /:/scrobble), Lauf P2

import type { JellyfinEpisode } from "../jellyfin/client"
import type { PlaybackReport } from "../jellyfin/playback"
import type { ServerSubtitleTrack } from "../jellyfin/server"
import { CoreError } from "../errors"
import type { MediaServer, MediaServerEnvironment, PlayableFile, ServerSession } from "../mediaserver/server"
import { askPlex, containerOf, count, plexHeaders, plexUrl, records, text } from "./client"
import { listPlexShows } from "./library"

/*
 * A Plex server behind the shared interface: its episodes play as they are (Direct Play, `<uri><Part.key>`), the
 * progress goes to /:/timeline in ms and "watched" to /:/scrobble. The token only ever travels in a header line.
 */

type Json = Record<string, unknown>

const SUBTITLE_FORMATS: Record<string, string> = { subrip: "srt", srt: "srt", ass: "ass", ssa: "ass", webvtt: "vtt", vtt: "vtt" }
const LIBRARY_IDENTIFIER = "com.plexapp.plugins.library"
const DURATIONS_KEPT = 500

/** An episode's length in ms by `serverId:ratingKey`, noted when it starts playing (the timeline wants it) */
const durations = new Map<string, number>()

/** A new id for one playing (`X-Plex-Session-Identifier`): 32 hex digits */
function newPlaySessionId(now: number): string {
    let id = now.toString(16)
    while (id.length < 32) id += Math.floor(Math.random() * 16).toString(16)
    return id.slice(0, 32)
}

/** The header lines the player sends with every access: the app's identity and the server token */
function playerHeaders(session: ServerSession): Record<string, string> {
    const headers = plexHeaders(session.identity, session.token)
    delete headers.Accept
    return headers
}

async function metadataOf(session: ServerSession, environment: MediaServerEnvironment, ratingKey: string): Promise<Json> {
    const raw = await askPlex(environment.fetch, plexUrl(session.url, `/library/metadata/${encodeURIComponent(ratingKey)}`), session.identity, { token: session.token })
    const item = records(containerOf(raw).Metadata)[0]
    if (!item) throw new CoreError("This episode is no longer on the Plex server", 404)
    return item
}

/** The text subtitle files next to the video (`Stream` with a `key`); their address carries no token */
export function plexSubtitleTracks(session: ServerSession, part: Json): ServerSubtitleTrack[] {
    return records(part.Stream)
        .filter(stream => count(stream.streamType) === 3 && text(stream.key) !== "" && SUBTITLE_FORMATS[text(stream.codec).toLowerCase()])
        .map(stream => {
            const language = text(stream.languageTag) || text(stream.languageCode) || text(stream.language)
            return {
                index: count(stream.index) ?? count(stream.id) ?? 0,
                src: plexUrl(session.url, text(stream.key)),
                label: text(stream.extendedDisplayTitle) || text(stream.displayTitle) || text(stream.title) || language || "External",
                language,
                type: SUBTITLE_FORMATS[text(stream.codec).toLowerCase()],
                default: stream.default === true || stream.default === 1,
            }
        })
}

function noteDuration(session: ServerSession, ratingKey: string, duration: number | null): void {
    if (!duration) return
    if (durations.size >= DURATIONS_KEPT) durations.clear()
    durations.set(`${session.serverId}:${ratingKey}`, duration)
}

/** The episode's part (the kept media source, else the first one) with its file address, asked fresh from the server */
async function playable(session: ServerSession, environment: MediaServerEnvironment, episode: JellyfinEpisode): Promise<PlayableFile> {
    const item = await metadataOf(session, environment, episode.id)
    const parts = records(item.Media).flatMap(media => records(media.Part).map(part => ({ media, part })))
    const wanted = episode.mediaSources[0]?.id ?? ""
    const chosen = parts.find(entry => wanted !== "" && text(entry.part.id) === wanted) ?? parts[0]
    const key = chosen ? text(chosen.part.key) : ""
    if (!chosen || !key) throw new CoreError("This episode has no file on the Plex server", 404)
    noteDuration(session, episode.id, count(item.duration) ?? count(chosen.part.duration) ?? count(chosen.media.duration))
    return {
        streamUrl: plexUrl(session.url, key),
        requestHeaders: playerHeaders(session),
        mediaSourceId: text(chosen.part.id),
        playSessionId: newPlaySessionId(environment.now()),
        container: (text(chosen.part.container) || text(chosen.media.container)).split(",")[0].toLowerCase(),
        subtitleTracks: plexSubtitleTracks(session, chosen.part),
    }
}

/** One call of a report to the server */
export interface PlexCall {
    method: "GET" | "POST"
    path: string
    query: Record<string, string | number | undefined>
}

/**
 * The calls of one report: start and progress → timeline "playing"/"paused", stop → timeline "stopped" (and scrobble
 * when watched), watched → scrobble. `time` and `duration` are ms; an unknown duration (0) is left out.
 */
export function plexReportCalls(report: PlaybackReport, durationMs: number): PlexCall[] {
    const ratingKey = report.episodeId
    const timeline = (state: "playing" | "paused" | "stopped"): PlexCall => ({
        method: "POST",
        path: "/:/timeline",
        query: {
            ratingKey, key: `/library/metadata/${ratingKey}`, state,
            time: Math.max(0, Math.round(report.positionSeconds * 1000)),
            duration: durationMs > 0 ? Math.round(durationMs) : undefined,
        },
    })
    const scrobble: PlexCall = { method: "GET", path: "/:/scrobble", query: { key: ratingKey, identifier: LIBRARY_IDENTIFIER } }
    switch (report.kind) {
        case "start":
        case "progress":
            return [timeline(report.paused ? "paused" : "playing")]
        case "stop":
            return report.watched ? [timeline("stopped"), scrobble] : [timeline("stopped")]
        case "watched":
            return [scrobble]
    }
}

async function report(one: PlaybackReport, session: ServerSession, environment: MediaServerEnvironment): Promise<boolean> {
    let duration = durations.get(`${session.serverId}:${one.episodeId}`) ?? 0
    if (!duration && one.kind !== "watched") {
        try {
            const item = await metadataOf(session, environment, one.episodeId)
            duration = count(item.duration) ?? 0
            noteDuration(session, one.episodeId, duration)
        }
        catch {
            // the timeline goes without a duration
        }
    }
    let all = true
    for (const call of plexReportCalls(one, duration)) {
        try {
            await askPlex(environment.fetch, plexUrl(session.url, call.path, call.query), session.identity, {
                method: call.method,
                token: session.token,
                headers: one.playSessionId ? { "X-Plex-Session-Identifier": one.playSessionId } : undefined,
                ignoreBody: true,
            })
        }
        catch {
            all = false
        }
    }
    return all
}

/** The Plex server of a session */
export function plexServer(session: ServerSession, environment: MediaServerEnvironment): MediaServer {
    return {
        kind: "plex",
        serverId: session.serverId,
        listShows: kept => listPlexShows(session, environment, kept),
        playable: episode => playable(session, environment, episode),
        report: one => report(one, session, environment),
    }
}

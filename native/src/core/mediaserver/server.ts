// geschrieben nach: Seanime_Medienserver_Metadaten_Plan.md §3 "Architektur" (Schnittstelle "Medienserver"), Lauf M0

import type { JellyfinEpisode, JellyfinSession } from "../jellyfin/client"
import type { ServerShow } from "../jellyfin/match"
import type { PlaybackReport } from "../jellyfin/playback"
import { type ServerSubtitleTrack, jellyfinServer } from "../jellyfin/server"
import type { ServerKind, ServerSettings } from "../jellyfin/source"
import { CoreError } from "../errors"
import type { CoreEnvironment } from "../registry"

/*
 * The media server as source.ts and playback.ts see it: read its shows, play one of its episodes, tell it the
 * progress. Settings, kept series, matching, mapping by hand and the path `mediaserver://` stay the same for every kind.
 */

export type MediaServerEnvironment = Pick<CoreEnvironment, "fetch" | "now" | "pause">

/** The signed-in server (address, user, token, identity) */
export type ServerSession = JellyfinSession

/** What the player needs to open one episode straight from the server */
export interface PlayableFile {
    streamUrl: string
    /** Carries the token; the address never does */
    requestHeaders: Record<string, string>
    mediaSourceId: string
    playSessionId: string
    /** The file's container in lower case ("mkv"), "" when unknown */
    container: string
    subtitleTracks: ServerSubtitleTrack[]
}

export interface MediaServer {
    kind: ServerKind
    serverId: string
    /** Every series and movie with its seasons and episodes, in the form of match.ts `ServerShow` */
    listShows(): Promise<ServerShow[]>
    /** One episode of the kept shows, ready to play */
    playable(episode: JellyfinEpisode): Promise<PlayableFile>
    /** True when the server took every call of the report; never fails */
    report(report: PlaybackReport): Promise<boolean>
}

/** The server of these settings behind the shared interface */
export function mediaServerOf(settings: Pick<ServerSettings, "kind">, session: ServerSession, environment: MediaServerEnvironment): MediaServer {
    switch (settings.kind) {
        case "jellyfin":
        case "silo":
        case "emby":
            return jellyfinServer(settings.kind, session, environment)
        case "plex":
            // reading is core/plex (Lauf P1); playing, reporting and the sign-in routes come with Lauf P2
            throw new CoreError("Plex is not connected in this version yet", 501)
    }
}

import { coreErrorText } from "@/api/client/core-error-text"
import type { NativePlayer_PlaybackInfo } from "@/api/generated/types"
import type { Translate } from "@/lib/app-language"
import { streamStartError } from "@/main/_features/native-player/stream-start-error"
import { noConnectionText } from "./player-connection"
import { isMediaServerEpisode, mediaServerStreamError } from "@/main/entry/_lib/media-server-play"

/** What plays, for the player's error text: a saved episode, a file of the device, a media server's episode or a stream */
export type PlayingKind = "saved" | "file" | "mediaServer" | "stream"

export function playingKind(info: NativePlayer_PlaybackInfo | null, saved: boolean, online: boolean): PlayingKind {
    if (saved) return "saved"
    if (online || !info) return "stream"
    if (isMediaServerEpisode(info.episode)) return "mediaServer"
    return info.streamType === "localfile" ? "file" : "stream"
}

// mpv's own words (expo-mpv onError: "Playback error: loading failed"): they name neither the cause nor a way out
const MPV_REASON = /^playback error\b|loading failed|unrecognized file format|no video or audio streams/i

/** Why it does not play and what helps, in the app's language */
export function playerErrorText(reason: string, kind: PlayingKind, t: Translate, online = true): string {
    if (!online && kind === "stream") return noConnectionText(t)
    const server = kind === "mediaServer" ? mediaServerStreamError(reason, t) : null
    if (server) return server
    if (!MPV_REASON.test(reason)) return coreErrorText(streamStartError(reason, t))
    switch (kind) {
        case "saved":
            return t("This download can't be opened. Delete it and download the episode again.",
                "Dieser Download lässt sich nicht öffnen. Lösche ihn und lade die Folge erneut herunter.")
        case "file":
            return t("This file can't be opened. It may have been moved or deleted.",
                "Diese Datei lässt sich nicht öffnen. Vielleicht wurde sie verschoben oder gelöscht.")
        default:
            return t("The stream can't be opened. Check your connection and try again.",
                "Der Stream lässt sich nicht öffnen. Prüfe deine Verbindung und versuche es erneut.")
    }
}

/** The video ended long before its end (player-logic endedEarly) */
export function endedEarlyText(kind: PlayingKind, t: Translate): string {
    return kind === "saved" || kind === "file"
        ? t("The video stopped early. The file may be incomplete.", "Das Video ist vorzeitig abgebrochen. Vielleicht ist die Datei unvollständig.")
        : t("The stream stopped early.", "Der Stream ist vorzeitig abgebrochen.")
}

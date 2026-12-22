import type { TorrentClient_Torrent } from "@/api/generated/types"
import type { Translate } from "@/lib/app-language"

/*
 * What a torrent of the Torrents tab (torrent-downloads.tsx) is doing, in plain words. 4.2.0: "Done · sharing" left people
 * asking whether they were seeding. A finished torrent seeds only while it is not paused, and only while the app runs:
 * the process is held in the background (core/torrent/client.ts `hold`) for loading and queued torrents, not for seeding.
 */

export type TorrentState = "downloading" | "preparing" | "waiting" | "paused" | "seeding" | "done" | "failed"

export function torrentStateOf(torrent: Pick<TorrentClient_Torrent, "status" | "progress">): TorrentState {
    if (torrent.status === "error") return "failed"
    if (torrent.status === "seeding") return "seeding"
    if (torrent.status === "downloading") return "downloading"
    if (torrent.status === "queued") return "waiting"
    if (torrent.status === "paused" || torrent.status === "stopped") return torrent.progress >= 1 ? "done" : "paused"
    return "preparing"
}

export type TorrentStateText = {
    /** Head of the sheet */
    title: string
    /** One sentence under the head: what happens now */
    note: string
    /** Short word for the list row */
    short: string
    /** What the sheet's button does, and its label; null: no button */
    action: "pause" | "resume" | null
    actionLabel: string
}

/**
 * `stopWhenFinished`: the setting "Stop sharing when finished" is on. The core (TorrentCore.cpp) then pauses every finished
 * torrent at once, so "Start seeding" would do nothing: the sheet says why and offers no button.
 */
export function torrentStateText(state: TorrentState, t: Translate, stopWhenFinished = false): TorrentStateText {
    const pauseDownload = t("Pause download", "Download pausieren")
    switch (state) {
        case "downloading":
            return {
                title: t("Downloading", "Wird heruntergeladen"), short: t("Downloading", "Wird heruntergeladen"),
                note: t("Keeps going when you leave the app. Parts you already have are shared with others.",
                    "Läuft weiter, wenn du die App verlässt. Teile, die du schon hast, werden mit anderen geteilt."),
                action: "pause", actionLabel: pauseDownload,
            }
        case "preparing":
            return {
                title: t("Preparing", "Wird vorbereitet"), short: t("Preparing", "Wird vorbereitet"),
                note: t("Looking for people who share it and checking the files.", "Sucht Leute, die den Torrent teilen, und prüft die Dateien."),
                action: "pause", actionLabel: pauseDownload,
            }
        case "waiting":
            return {
                title: t("Waiting", "Wartet"), short: t("Waiting", "Wartet"),
                note: t("Starts when another download is finished.", "Startet, sobald ein anderer Download fertig ist."),
                action: "pause", actionLabel: pauseDownload,
            }
        case "paused":
            return {
                title: t("Paused", "Pausiert"), short: t("Paused", "Pausiert"),
                note: t("Nothing is downloaded or shared until you resume.", "Bis du fortsetzt, wird nichts heruntergeladen oder geteilt."),
                action: "resume", actionLabel: t("Resume download", "Download fortsetzen"),
            }
        case "seeding":
            return {
                title: t("Done · Seeding", "Fertig · Seeding"), short: t("Seeding", "Seeding"),
                note: t("Downloaded. While the app is open, your phone uploads it to others who want it. You can stop anytime.",
                    "Heruntergeladen. Solange die App offen ist, lädt dein Handy den Torrent für andere hoch. Du kannst das jederzeit stoppen."),
                action: "pause", actionLabel: t("Stop seeding", "Seeding stoppen"),
            }
        case "done":
            if (stopWhenFinished) return {
                title: t("Done · Not seeding", "Fertig · Kein Seeding"), short: t("Not seeding", "Kein Seeding"),
                note: t("Downloaded. Nothing is uploaded to others, because \"Stop sharing when finished\" is on in Settings. The files are in your library.",
                    "Heruntergeladen. Es wird nichts für andere hochgeladen, weil „Teilen beenden, wenn fertig“ in den Einstellungen an ist. Die Dateien sind in deiner Bibliothek."),
                action: null, actionLabel: "",
            }
            return {
                title: t("Done · Not seeding", "Fertig · Kein Seeding"), short: t("Not seeding", "Kein Seeding"),
                note: t("Downloaded. Nothing is uploaded to others. The files are in your library.",
                    "Heruntergeladen. Es wird nichts für andere hochgeladen. Die Dateien sind in deiner Bibliothek."),
                action: "resume", actionLabel: t("Start seeding", "Seeding starten"),
            }
        case "failed":
            return {
                title: t("Failed", "Fehlgeschlagen"), short: t("Failed", "Fehlgeschlagen"),
                note: t("The download stopped because of an error. Try again, or delete it.",
                    "Der Download wurde wegen eines Fehlers gestoppt. Versuche es erneut oder lösche ihn."),
                action: "resume", actionLabel: t("Try again", "Erneut versuchen"),
            }
    }
}

/** How many people the torrent is connected to right now */
export function peopleText(n: number, t: Translate) {
    return n === 1 ? t("1 person right now", "Gerade 1 Person") : t(`${n} people right now`, `Gerade ${n} Personen`)
}

/** The note of "Remove from the list": a finished torrent stops seeding, an unfinished one stops loading */
export function removeNote(state: TorrentState, t: Translate) {
    return state === "seeding" || state === "done"
        ? t("Stops seeding. The files stay in your library.", "Beendet das Seeding. Die Dateien bleiben in deiner Bibliothek.")
        : t("Stops the download. What is already downloaded stays.", "Stoppt den Download. Was schon heruntergeladen ist, bleibt.")
}

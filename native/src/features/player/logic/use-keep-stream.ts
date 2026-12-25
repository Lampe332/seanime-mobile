import type { PlaybackInfo } from "@/api/types"
import { useAnimeEntryData } from "@/api/hooks/anime-entries.hooks"
import { useKeepTorrentStream } from "@/api/hooks/torrentstream.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { successFeedback } from "@/lib/device/feedback"
import { askForDownloadNotices } from "@/features/android-downloads/logic/download-notifications"
import { getDefaultDestination } from "@/features/entry/torrent-search/logic/torrent-search-phone"
import { useServerStatus } from "@/state/use-server-status"
import React from "react"
import { keepFailureText, type KeepState, keepsTorrentStream } from "./keep-stream"

/**
 * "Keep in library" for the player menu (keep-stream.ts): while a torrent stream plays, the episode's torrent goes into
 * the torrent client and its files into the folder the download sheet would choose (next to the anime's files, else a
 * folder named after it in the library). `onKeep` is undefined while no torrent stream plays: the row is not there.
 */
export function useKeepStream(info: PlaybackInfo | null, offline: boolean, online: boolean) {
    const t = useTr()
    const playing = keepsTorrentStream(info, offline, online)
    const { data: entry } = useAnimeEntryData(playing ? info?.media?.id : null)
    const library = useServerStatus()?.settings?.library
    const libraryPath = library?.libraryPath || library?.libraryPaths?.[0] || ""
    // the state belongs to one stream: another episode starts at "idle"
    const [state, setState] = React.useState<{ id: string, state: KeepState }>({ id: "", state: "idle" })
    const id = info?.id ?? ""
    const current: KeepState = state.id === id ? state.state : "idle"
    const { mutate } = useKeepTorrentStream(error => {
        // a failed keep can be tried again; the stream was never touched
        setState(previous => previous.id === id ? { id, state: "idle" } : previous)
        toast.error(keepFailureText(String(error.response?.data?.error ?? error.message ?? ""), t))
    })

    const keep = () => {
        if (current !== "idle" || !info) return
        const destination = getDefaultDestination({ localFiles: entry?.localFiles ?? [], media: entry?.media ?? info.media }, libraryPath)
        if (!destination) {
            toast.error(keepFailureText("the destination must be a folder on the phone", t))
            return
        }
        setState({ id, state: "keeping" })
        mutate({ destination }, {
            onSuccess: () => {
                setState(previous => previous.id === id ? { id, state: "kept" } : previous)
                successFeedback()
                toast.success(t("Kept in library. It keeps loading in Downloads.", "In die Bibliothek übernommen. Der Rest lädt unter Downloads weiter."))
                void askForDownloadNotices().catch(() => undefined)
            },
        })
    }

    return { onKeep: playing ? keep : undefined, keepState: current }
}

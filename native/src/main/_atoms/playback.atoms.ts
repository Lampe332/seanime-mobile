import { atomWithStorage } from "@/lib/storage"
import type { Nullish } from "@/types/common"
import { atom, useAtom, useAtomValue } from "jotai"
import { useCallback } from "react"

export const enum PlaybackDownloadedMedia {
    /** the app's own player */
    Default = "default",
    ExternalPlayerLink = "externalPlayerLink",
}

const downloadedMediaAtom = atomWithStorage<string>("sea-playback-downloaded-media", PlaybackDownloadedMedia.Default)
const torrentStreamingAtom = atomWithStorage<string>("sea-playback-torrentstream", "default")
const externalLinkAtom = atomWithStorage<string>("sea-playback-external-player-link", "")
const encodePathAtom = atomWithStorage<boolean>("sea-playback-external-player-link-encode-path", false)

/**
 * Downloaded files open in the app's own player unless the external link is chosen: desktop players and transcoding
 * need mpv or ffmpeg, which the app does not ship.
 */
export function usesAndroidBuiltInPlayer(downloadedMediaPlayback: string): boolean {
    return downloadedMediaPlayback !== PlaybackDownloadedMedia.ExternalPlayerLink
}

export function useCurrentDevicePlaybackSettings() {
    const [downloadedMediaPlayback, setDownloadedMediaPlayback] = useAtom(downloadedMediaAtom)
    const torrentStreamingPlayback = useAtomValue(torrentStreamingAtom)
    return { downloadedMediaPlayback, setDownloadedMediaPlayback, torrentStreamingPlayback }
}

export function useExternalPlayerLink() {
    const [externalPlayerLink, setExternalPlayerLink] = useAtom(externalLinkAtom)
    const [encodePath, setEncodePath] = useAtom(encodePathAtom)
    return { externalPlayerLink, setExternalPlayerLink, encodePath, setEncodePath }
}

/** What the next anime page starts once it has loaded */
export const __playback_playNext = atom<number | null>(null)

/** A page left before its list loaded takes its own request along, or the player would open over the next page. */
export const __playback_dropPlayNextAtom = atom(null, (get, set, mediaId: string | null) => {
    if (mediaId && get(__playback_playNext) === Number(mediaId)) set(__playback_playNext, null)
})

export function usePlayNext() {
    const [playNext, store] = useAtom(__playback_playNext)
    const setPlayNext = useCallback((ep: Nullish<number>, callback: () => void) => {
        if (!ep) return
        store(ep)
        callback()
    }, [store])
    const resetPlayNext = useCallback(() => store(null), [store])
    return { playNext, setPlayNext, resetPlayNext }
}

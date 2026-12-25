import type { WatchPosition } from "@/api/types"
import type { OfflinePlayback } from "@/features/android-downloads/logic/offline-playback"

/** Where the player stands in a saved episode, in seconds; watched: it counts as watched now (end or 80 %) */
export type OfflinePosition = { seconds: number, duration: number, ended: boolean, watched: boolean, playing: boolean }

/** An episode of the offline library: no server channel. */
export type PlayerOffline = {
    playback: OfflinePlayback
    hasNext: boolean
    playNext: () => void
    /** where it starts: the newer of its own position and the watch history's */
    startSeconds: (history: WatchPosition | undefined) => number
    savePosition: (position: OfflinePosition) => void
}

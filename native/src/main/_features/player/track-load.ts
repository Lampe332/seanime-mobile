/**
 * Which episode a track load belongs to (PL1-6). The mpv view stays the same when the next episode starts, so "same view"
 * says nothing: a load is current only while it is the newest one and its episode (playback id + stream address) still plays.
 */
export type TrackLoadGuard = { run: number, key: string | null }

export function createTrackLoadGuard(): TrackLoadGuard {
    return { run: 0, key: null }
}

/** One episode: its playback id and its stream address (an episode switch can keep the id). */
export function trackEpisodeKey(id: string | undefined | null, streamUrl: string | undefined | null): string {
    return `${id ?? ""}\n${streamUrl ?? ""}`
}

/** A new load for this episode; every earlier load is stale from now on. */
export function beginTrackLoad(guard: TrackLoadGuard, key: string): number {
    guard.key = key
    return ++guard.run
}

/** Whether a load may still apply its results: no newer load started and the same episode still plays. */
export function trackLoadCurrent(guard: TrackLoadGuard, run: number, playingKey: string): boolean {
    return guard.run === run && guard.key === playingKey
}

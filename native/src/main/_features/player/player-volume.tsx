/*
 * The player's own volume (web media-core-control-bar `MediaCoreVolumeButton` + playerStoredVolume/Muted), set in the player
 * menu. It is mpv's volume, not the phone's media volume (the hardware keys change that one). Kept with the player
 * preferences (playerStoredVolumeAtom / playerStoredMutedAtom), the volume boost multiplies it.
 */

/** The slider is linear in loudness: position² = volume (linearToVolume); the first 4 % snap to silence. */
export function volumeFromSlider(position: number) {
    const p = Math.max(0, Math.min(1, position))
    return p < 0.04 ? 0 : p * p
}

export function sliderFromVolume(volume: number, muted: boolean) {
    return muted ? 0 : Math.sqrt(Math.max(0, Math.min(1, volume)))
}

/** mpv's volume (0–100, boosted up to 300 = MPV_OPEN_OPTIONS volume-max) for the stored level and boost */
export function mpvVolume(volume: number, boost = 1) {
    return Math.round(Math.max(0, Math.min(1, volume)) * Math.max(1, Math.min(3, boost)) * 100)
}

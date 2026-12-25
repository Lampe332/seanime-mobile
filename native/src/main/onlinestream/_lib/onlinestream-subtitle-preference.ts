import type { OnlinestreamSubtitlePreference } from "./onlinestream.atoms"

/** The track shown unless the user wants another: the marked one, or the first when the source marks none */
export function isDefaultSubtitleTrack(tracks: { isDefault: boolean }[], index: number): boolean {
    const track = tracks[index]
    if (!track) return false
    return track.isDefault || (index === 0 && !tracks.some(other => other.isDefault))
}

const plain = (text: string | undefined) => (text ?? "").trim().toLowerCase()

/** The track closest to the remembered wish: language and label, else the language, else the label */
export function findPreferredSubtitleTrack<T extends { number: number, language?: string, label?: string }>(
    tracks: T[],
    preference: OnlinestreamSubtitlePreference | undefined,
): T | null {
    if (!preference || preference.off) return null
    const language = plain(preference.language)
    const label = plain(preference.label)
    const speaks = (track: T) => !!language && plain(track.language) === language
    const isCalled = (track: T) => !!label && plain(track.label) === label

    return tracks.find(track => speaks(track) && isCalled(track)) ?? tracks.find(speaks) ?? tracks.find(isCalled) ?? null
}

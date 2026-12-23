import { atom } from "jotai"
import { atomWithStorage } from "@/lib/storage"

/** The provider picked last anywhere: the default for an anime without its own (onlinestream-provider-choice.ts) */
export const __onlinestream_selectedProviderAtom = atomWithStorage<string | null>("sea-onlinestream-provider", null)

/** The provider picked on each anime's page, by media id */
export const __onlinestream_providerByMediaAtom = atomWithStorage<Record<string, string>>("sea-onlinestream-provider-by-media", {})

export type OnlinestreamAudioTrackPreference = {
    trackId?: number
    language?: string
    name?: string
}

export type OnlinestreamSubtitlePreference = {
    off?: boolean
    language?: string
    label?: string
}

export const __onlinestream_dubbedPreferenceByMediaAtom = atomWithStorage<Record<string, boolean>>(
    "sea-onlinestream-dubbed-preference-by-media",
    {})

export const __onlinestream_audioTrackPreferenceByMediaAtom = atomWithStorage<Record<string, OnlinestreamAudioTrackPreference>>(
    "sea-onlinestream-audio-track-preference-by-media",
    {})

export const __onlinestream_subtitlePreferenceByMediaAtom = atomWithStorage<Record<string, OnlinestreamSubtitlePreference>>(
    "sea-onlinestream-subtitle-preference-by-media",
    {})

// Variable used for the episode source query
export const __onlinestream_selectedEpisodeNumberAtom = atom<number | null>(null)

export const __onlinestream_selectedServerAtom = atomWithStorage<string | undefined>("sea-onlinestream-server",
    undefined)

export const __onlinestream_qualityAtom = atomWithStorage<string | undefined>("sea-onlinestream-quality", undefined)

/** The quality picked in the download sheet (Nick, 23.12.); without one a download takes the player's */
export const __onlinestream_downloadQualityAtom = atomWithStorage<string | undefined>("sea-onlinestream-download-quality", undefined)

/**
 * Sub and dub episode counts seen on an anime's page (4.5.1), by media id: from the provider that was chosen there. The cards
 * show "DUB" for an anime whose dub is known this way.
 */
export type SubDubCount = { provider: string, sub: number, dub: number | null }
export const __onlinestream_subDubCountsAtom = atomWithStorage<Record<string, SubDubCount>>("sea-onlinestream-subdub-counts", {})

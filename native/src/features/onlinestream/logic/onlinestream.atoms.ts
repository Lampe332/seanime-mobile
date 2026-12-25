import { atomWithStorage } from "@/lib/storage"

/** The source picked last anywhere: the start for an anime without one of its own */
export const onlinestreamSelectedProviderAtom = atomWithStorage<string | null>("sea-onlinestream-provider", null)

export type OnlinestreamSubtitlePreference = { off?: boolean, language?: string, label?: string }

// The user's choices per anime, by media ID

export const onlinestreamProviderByMediaAtom = atomWithStorage<Record<string, string>>("sea-onlinestream-provider-by-media", {})
export const onlinestreamDubbedPreferenceByMediaAtom = atomWithStorage<Record<string, boolean>>("sea-onlinestream-dubbed-preference-by-media", {})
/** The account package reads this key too (core/account/package.ts) */
export const onlinestreamSubtitlePreferenceByMediaAtom = atomWithStorage<Record<string, OnlinestreamSubtitlePreference>>(
    "sea-onlinestream-subtitle-preference-by-media", {})

// The player's choices, for every anime

export const onlinestreamSelectedServerAtom = atomWithStorage<string | undefined>("sea-onlinestream-server", undefined)
export const onlinestreamQualityAtom = atomWithStorage<string | undefined>("sea-onlinestream-quality", undefined)
/** Picked in the download sheet; without it the player's quality counts */
export const onlinestreamDownloadQualityAtom = atomWithStorage<string | undefined>("sea-onlinestream-download-quality", undefined)

type SubDubCount = { provider: string, sub: number, dub: number | null }

/** Episode counts of the chosen source as the anime page saw them, by media ID: the cards show "DUB" from them */
export const onlinestreamSubDubCountsAtom = atomWithStorage<Record<string, SubDubCount>>("sea-onlinestream-subdub-counts", {})

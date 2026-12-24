import { useState } from "react"
import type { MobileOfflineDownload_Variables } from "@/api/generated/endpoint.types"
import type { NativePlayer_PlaybackInfo } from "@/api/generated/types"
import type { Translate } from "@/lib/app-language"
import { atom } from "jotai"
import type React from "react"
import { loadPinned, type StreamSources } from "./onlinestream-pageless"
import type { OnlinestreamSubtitlePreference } from "./onlinestream.atoms"
import type { StreamChoice } from "./onlinestream-source"

/** VideoCore's onlinestreamParams (backend videocore OnlinestreamParams): the server keeps continuity as "onlinestream". */
export type OnlinestreamParams = {
    mediaId: number
    episodeNumber: number
    provider: string
    server: string
    quality: string
    dubbed: boolean
}

/** What the player tells the online stream page; null once the page is gone (the stream then simply plays on). */
export type OnlinePlayerEvents = {
    loaded: () => void
    time: (seconds: number) => void
    /** mpv started or paused */
    playing: (isPlaying: boolean) => void
    error: (reason: string) => void
    playEpisode: (which: "previous" | "next") => void
    quality: (quality: string) => void
    /** a language of the "Audio" list: a track of the running stream was picked, else the source that has it takes over */
    audio: (language: string, inStream: boolean) => void
    /** "Try again": the source is asked for again and starts at `seconds`; none = where this one was to start */
    retry: (seconds?: number) => void
    subtitle: (choice: { language?: string, label?: string } | null) => void
    /** the player closed or another stream took its place */
    closed: () => void
}

/** What the "Audio" list knows of the episode's sources */
export type StreamLanguages = {
    /** of the running source */
    stream: string[]
    /** what only the other sources have */
    others: string[]
    /** to hear now */
    language?: string
    /** picked, its source is still loading */
    switching?: boolean
    /** where each language comes from and how sharp its picture is, in the provider's words ("AniWorld · 1080p"), by language */
    notes?: Record<string, string>
    /** the same for the entries of "Quality", by quality */
    qualityNotes?: Record<string, string>
}

/**
 * The online stream in the app's player (web: the inline VideoCore of onlinestream-page.tsx). Written by the online
 * stream page while it plays, read by NativePlayer. streamUrl "" = the page is still getting the source (spinner with
 * loadingState); reload changes when the same URL must load again (after a source refresh).
 */
export type OnlinePlayback = {
    info: NativePlayer_PlaybackInfo
    params: OnlinestreamParams
    reload: number
    /** Set when the stream plays without the server's proxy: the headers mpv has to send itself (player-logic mpvHeaderOptions). */
    headers?: Record<string, string>
    startSeconds?: number
    /** the stream was switched while paused: the new one loads paused at startSeconds (player-chrome loadStart) */
    startPaused?: boolean
    /** the stream was switched while it played: the new one plays on, also with "Auto play" off */
    startPlaying?: boolean
    loadingState: string | null
    /** the reason in the app language of the moment: the page that knew it may be gone when the language changes */
    playbackError: ((t: Translate) => string | null) | null
    hasNext: boolean
    hasPrevious: boolean
    qualities: string[]
    quality: string | undefined
    /** a stream addon's full texts per quality, for the player's source menu */
    qualityTexts?: StreamChoice[]
    /** the languages of all sources of the episode, where the provider names them (`audioLanguages`) */
    audio?: StreamLanguages
    /** the same sources and what is picked among them: with them the player switches without the page */
    sources?: StreamSources
    subtitlePreference: OnlinestreamSubtitlePreference | undefined
    download: MobileOfflineDownload_Variables | null
    events: React.RefObject<OnlinePlayerEvents | null>
    /** its page is gone (detachedOnline): without `sources` nobody changes language or quality */
    pageGone?: boolean
}

export const player_onlineAtom = atom<OnlinePlayback | null>(null)

/**
 * The stream of a page that is gone or hidden (another anime, the anime page left, its Online tab hidden): it plays on
 * without previous/next and reports to nobody. With `sources` the player switches language and quality itself from here
 * (use-pageless-stream.ts) and opens the source the page was still building. Another page's stream stays as it is.
 */
export function detachedOnline(current: OnlinePlayback | null, events: OnlinePlayback["events"]): OnlinePlayback | null {
    if (current?.events !== events) return current
    const detached = { ...current, hasNext: false, hasPrevious: false, events: { current: null }, pageGone: true }
    if (!current.sources) return { ...detached, qualities: [] }
    return current.info.streamUrl || current.playbackError ? detached : loadPinned(detached, current.sources.pin)
}

/**
 * Where a stream switched in the running player (audio, provider, server, quality) starts: the same place, paused if it
 * was paused, playing if it played (also with "Play as soon as it opens" off). Nothing in the player: it starts as usual.
 */
export function switchedStreamStart(active: boolean, position: number, paused: boolean): { startSeconds?: number, startPaused: boolean, startPlaying: boolean } {
    return active ? { startSeconds: position, startPaused: paused, startPlaying: !paused } : { startSeconds: undefined, startPaused: false, startPlaying: false }
}

/** The episode list the page shows: the fetched one, else the one kept for the same anime, provider and audio (`key`). */
export function shownEpisodeList<T>(fetched: T | undefined, kept: { key: string, response: T | undefined } | null, key: string): T | undefined {
    return fetched ?? (kept?.key === key ? kept.response : undefined)
}

/** Keeps the last fetched value per `key`, for a page that stays mounted while its query lets go of the data. */
export function useKeptEpisodeList<T>(fetched: T | undefined, key: string): T | undefined {
    const [kept, setKept] = useState<{ key: string, response: T | undefined } | null>(null)
    if (fetched !== undefined && (kept?.key !== key || kept.response !== fetched)) setKept({ key, response: fetched })
    return shownEpisodeList(fetched, kept, key)
}

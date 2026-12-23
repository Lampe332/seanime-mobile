import type { Continuity_UpdateWatchHistoryItemOptions, Continuity_WatchHistoryItem, NativePlayer_PlaybackInfo } from "@/api/generated/types"
import { offlineArtworkUrl, offlineFileUrl } from "@/api/hooks/mobile_offline.helpers"
import { COMPLETION_RATIO } from "@/main/_features/player/player-logic"
import type { OfflineItem } from "./offline-library"

/*
 * Playing a saved episode in the app's player (E3, mpv) instead of the old OfflineActivity/ExoPlayer. The files come from
 * GET /api/v1/mobile-offline/file/{id}/{name}. The position goes to the offline library (POST …/position) and to the watch
 * continuity, where streams keep theirs, so a download and its stream are one episode: the newer of the two counts.
 */

export type OfflineSubtitle = { url: string, label: string, language: string, default: boolean }

export type OfflinePlayback = {
    itemId: string
    /** where to start, in seconds */
    startSeconds: number
    /** a separate audio file (HLS downloads with their own audio track) */
    audioUrl?: string
    /** its name in the player's menu: the language as far as it is known, else Sub or Dub; without one mpv names the file */
    audioTitle?: string
    audioLanguage?: string
    subtitles: OfflineSubtitle[]
}

/** True when the episode has a playable video file. */
export const canPlayOffline = (item: OfflineItem) => item.ready && !!item.files?.video

/**
 * Start position: the stored one, however short (OfflineActivity.kt seeks to any saved position); from the beginning
 * when the episode was finished (stored 0). The 10 s of STARTED_MS only decide which episode the page offers.
 */
export function offlineStartSeconds(item: OfflineItem): number {
    return item.position > 0 ? item.position / 1000 : 0
}

/** Sub or Dub as the stream's switch means it: Japanese is Sub, German is Dub, any other language goes by the download's flag */
const inAudio = (item: OfflineItem, dubbed: boolean) =>
    (item.audioLanguage === "ja" ? false : item.audioLanguage === "de" ? true : item.dubbed) === dubbed

/**
 * The saved episode that plays instead of the stream: with a network only in the audio chosen for the anime, without one
 * in the other audio too, as the stream could not start at all.
 */
export function savedEpisodeToPlay(items: OfflineItem[], mediaId: number, episode: number, { dubbed, online }: {
    dubbed: boolean
    online: boolean
}): OfflineItem | undefined {
    const saved = items.filter(item => item.mediaId === mediaId && Number(item.episode) === episode && canPlayOffline(item))
    return saved.find(item => inAudio(item, dubbed)) ?? (online ? undefined : saved[0])
}

// as getEpisodeContinuitySeekTo: a stream left behind this share starts over
const FINISHED_RATIO = 0.9

/** Start position of a saved episode: the newer of its own and the one the watch continuity has for this episode. */
export function newerStartSeconds(item: OfflineItem, history: Continuity_WatchHistoryItem | null | undefined): number {
    const own = offlineStartSeconds(item)
    if (!history?.duration || history.mediaId !== item.mediaId || history.episodeNumber !== Number(item.episode)) return own
    if (item.positionAt && !(Date.parse(history.timeUpdated ?? "") > item.positionAt)) return own
    return history.currentTime / history.duration > FINISHED_RATIO ? 0 : history.currentTime
}

/**
 * What the watch continuity gets when a saved episode's position is stored; null when the anime, its episode or the length
 * is not known. As "onlinestream": the download is that stream's episode, and "download next episodes" counts on from it.
 */
export function watchPositionToSave(item: OfflineItem, seconds: number, ended: boolean, duration: number): Continuity_UpdateWatchHistoryItemOptions | null {
    const episodeNumber = Number(item.episode)
    if (!item.mediaId || !Number.isInteger(episodeNumber) || episodeNumber <= 0 || !(duration > 0)) return null
    return { kind: "onlinestream", mediaId: item.mediaId, episodeNumber, currentTime: ended ? duration : Math.max(0, seconds), duration }
}

/** Whether the episode counts as watched when the player stops (its end, or the 80 % that sets AniList's progress) */
export function offlineWatched(currentSeconds: number, durationSeconds: number, ended: boolean): boolean {
    return ended || (durationSeconds > 0 && currentSeconds / durationSeconds >= COMPLETION_RATIO)
}

/** Position to store when the player stops: 0 once the episode ended, so it starts over next time (savePosition()). */
export function offlinePositionToSave(currentSeconds: number, ended: boolean): number {
    return ended ? 0 : Math.max(0, Math.round(currentSeconds * 1000))
}

export function offlinePlayback(item: OfflineItem): OfflinePlayback {
    return {
        itemId: item.id,
        startSeconds: offlineStartSeconds(item),
        audioUrl: item.files.audio ? offlineFileUrl(item.id, item.files.audio) : undefined,
        audioTitle: item.audioLanguage || (item.dubbed ? "Dub" : "Sub"),
        audioLanguage: item.audioLanguage || undefined,
        subtitles: (item.files.subtitles ?? []).map(sub => ({
            url: offlineFileUrl(item.id, sub.file),
            label: sub.label,
            language: sub.language,
            default: sub.default,
        })),
    }
}

/**
 * The player's playback info for a saved episode: stream type "url" (a plain file over HTTP), the anime and episode as
 * far as the offline library knows them (title, cover, episode number for the bar and the lock screen).
 */
export function offlinePlaybackInfo(item: OfflineItem): NativePlayer_PlaybackInfo {
    const number = Number(item.episode) || 0
    const cover = offlineArtworkUrl(item.coverAsset, item.coverUrl)
    return {
        id: `offline-${item.id}`,
        streamType: "url",
        streamPath: item.files.video ?? "",
        mimeType: "",
        streamUrl: offlineFileUrl(item.id, item.files.video ?? ""),
        contentLength: item.bytes,
        isNakamaWatchParty: false,
        media: {
            id: item.mediaId,
            title: { userPreferred: item.title ?? "" },
            coverImage: cover ? { large: cover } : undefined,
        },
        episode: {
            type: "main",
            // empty: the player shows "Episode 3" / "Folge 3" in the app language
            displayTitle: "",
            episodeTitle: item.episodeTitle ?? "",
            episodeNumber: number,
            absoluteEpisodeNumber: number,
            progressNumber: number,
            isDownloaded: true,
            isInvalid: false,
            _isNakamaEpisode: false,
        },
    }
}

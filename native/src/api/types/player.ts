import type { AnilistAnime } from "./anilist"
import type { Flags, Numbers, Texts } from "./base"
import type { AnimeListState, AnimeEpisode, LocalFile } from "./library"

type Track = Flags<"default" | "forced" | "enabled"> & Partial<Texts<"name" | "language" | "codecPrivate">> & {
    number: number
    type: "video" | "audio" | "subtitle" | "logo" | "buttons" | "complex" | "unknown"
    video?: {}
    audio?: {}
}

export type PlaybackInfo = Texts<"id" | "streamPath" | "mimeType" | "streamUrl"> & {
    streamType: "torrent" | "localfile" | "debrid" | "url" | "nakama"
    contentLength: number
    isNakamaWatchParty: boolean
    mkvMetadata?: { title?: string; duration: number }
        & Partial<Record<"tracks" | "audioTracks" | "subtitleTracks", Track[]>>
        & { chapters?: { start: number; end?: number; text?: string; languages?: string[] }[] }
    subtitleTracks?: (Texts<"label" | "language"> & Partial<Texts<"src" | "content" | "type">> & {
        index: number
        default?: boolean
    })[]
    media?: AnilistAnime
    episode?: AnimeEpisode
    entryListData?: AnimeListState
    localFile?: LocalFile
}

export type WatchPositionUpdate = Numbers<"mediaId" | "episodeNumber" | "currentTime" | "duration"> & {
    kind: "onlinestream" | "mediastream" | "external_player"
    filepath?: string
}
export type WatchPosition = WatchPositionUpdate
    & { filepath: string }
    & Partial<Texts<"timeAdded" | "timeUpdated">>
export type WatchPositions = Record<number, WatchPosition>
export type WatchPositionAnswer = { found: boolean; item?: WatchPosition }

export type CurrentCast = Texts<"device" | "kind">
export type TranslatedLines = { language: string; lines?: string[] }

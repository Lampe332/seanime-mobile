import type { AL_BaseAnime } from "./anilist"
import type { Flags, Numbers, Texts } from "./base"
import type { Anime_EntryListData, Anime_Episode, Anime_LocalFile } from "./library"

type Track = Flags<"default" | "forced" | "enabled"> & Partial<Texts<"name" | "language" | "codecPrivate">> & {
    number: number
    type: "video" | "audio" | "subtitle" | "logo" | "buttons" | "complex" | "unknown"
    video?: {}
    audio?: {}
}

export type NativePlayer_ServerEvent = "open-and-await" | "abort-open" | "watch" | "subtitle-event" | "set-tracks" | "error"

export type NativePlayer_PlaybackInfo = Texts<"id" | "streamPath" | "mimeType" | "streamUrl"> & {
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
    media?: AL_BaseAnime
    episode?: Anime_Episode
    entryListData?: Anime_EntryListData
    localFile?: Anime_LocalFile
}

export type Continuity_UpdateWatchHistoryItemOptions = Numbers<"mediaId" | "episodeNumber" | "currentTime" | "duration"> & {
    kind: "onlinestream" | "mediastream" | "external_player"
    filepath?: string
}
export type Continuity_WatchHistoryItem = Continuity_UpdateWatchHistoryItemOptions
    & { filepath: string }
    & Partial<Texts<"timeAdded" | "timeUpdated">>
export type Continuity_WatchHistory = Record<number, Continuity_WatchHistoryItem>
export type Continuity_WatchHistoryItemResponse = { found: boolean; item?: Continuity_WatchHistoryItem }

export type DlnaCast_Current = Texts<"device" | "kind">
export type VideoCore_TranslatedLines = { language: string; lines?: string[] }

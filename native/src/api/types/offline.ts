import type { Flags, Numbers, Texts } from "./base"

export type SavedMediaFailure = "SOURCE_REFUSED" | "CONNECTION" | "STORAGE_FULL" | "SOURCE_UNAVAILABLE" | "UNKNOWN"

export type SavedMediaDetails = { metadataSaved: boolean; genres?: string[] }
    & Partial<
        & Numbers<"year" | "totalEpisodes" | "duration" | "score">
        & Texts<
            | "title" | "description" | "format" | "airDate" | "episodeTitle" | "episodeDescription"
            | "coverUrl" | "bannerUrl" | "episodeImageUrl" | "coverAsset" | "bannerAsset" | "episodeImageAsset"
        >
    >

export type SavedMediaItem = SavedMediaDetails
    & Texts<"id" | "key" | "status" | "provider" | "episode" | "quality" | "server" | "audioLanguage">
    & Numbers<"mediaId" | "order" | "progress" | "bytes" | "position">
    & Flags<"ready" | "dubbed">
    & {
        failure?: SavedMediaFailure
        error?: string
        files: {
            video?: string
            audio?: string
            subtitles?: (Texts<"file" | "language" | "label" | "mime"> & { default: boolean })[]
        }
    }

export type SavedMediaOverview = {
    items?: SavedMediaItem[]
    wifiOnly: boolean
    network: Flags<"known" | "connected" | "metered">
    waiting: string
}

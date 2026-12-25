import type { Flags, Numbers, Texts } from "./base"

export type MobileOffline_Failure = "SOURCE_REFUSED" | "CONNECTION" | "STORAGE_FULL" | "SOURCE_UNAVAILABLE" | "UNKNOWN"

export type MobileOffline_Details = { metadataSaved: boolean; genres?: string[] }
    & Partial<
        & Numbers<"year" | "totalEpisodes" | "duration" | "score">
        & Texts<
            | "title" | "description" | "format" | "airDate" | "episodeTitle" | "episodeDescription"
            | "coverUrl" | "bannerUrl" | "episodeImageUrl" | "coverAsset" | "bannerAsset" | "episodeImageAsset"
        >
    >

export type MobileOffline_Item = MobileOffline_Details
    & Texts<"id" | "key" | "status" | "provider" | "episode" | "quality" | "server" | "audioLanguage">
    & Numbers<"mediaId" | "order" | "progress" | "bytes" | "position">
    & Flags<"ready" | "dubbed">
    & {
        failure?: MobileOffline_Failure
        error?: string
        files: {
            video?: string
            audio?: string
            subtitles?: (Texts<"file" | "language" | "label" | "mime"> & { default: boolean })[]
        }
    }

export type MobileOffline_Snapshot = {
    items?: MobileOffline_Item[]
    wifiOnly: boolean
    network: Flags<"known" | "connected" | "metered">
    waiting: string
}

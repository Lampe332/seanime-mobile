import type { Flags, Numbers, Texts } from "./base"
import type { AnimeEpisode, AnimeExtraInfo } from "./library"

export type TorrentSearchFilter = "batch" | "episodeNumber" | "resolution" | "query" | "bestReleases"

export type TorrentResult = Texts<"name" | "date" | "formattedSize" | "link" | "downloadUrl">
    & Partial<Texts<"provider" | "magnetLink" | "infoHash" | "resolution" | "releaseGroup">>
    & Numbers<"size" | "seeders" | "leechers" | "downloadCount">
    & Flags<"isBestRelease" | "confirmed">
    & { isBatch?: boolean; episodeNumber?: number }

export type BatchEpisodeFiles = Numbers<"current" | "currentEpisodeNumber"> & {
    currentAniDBEpisode: string
    files?: (Texts<"path" | "name"> & { index: number; episodeNumber?: number })[]
}

/** What the file name parser found. Its keys are snake case, unlike everything else. */
export type ReleaseNameParts = Partial<
    & Texts<
        | "title" | "formatted_title" | "episode_title" | "year" | "release_group" | "video_resolution"
        | "file_name" | "file_extension" | "file_checksum"
    >
    & Record<
        | "season_number" | "part_number" | "episode_number" | "volume_number" | "anime_type" | "language" | "subtitles"
        | "audio_term" | "video_term" | "source" | "device_compatibility" | "release_information" | "release_version",
        string[]
    >
>

export type TorrentPreview = { episode?: AnimeEpisode; torrent?: TorrentResult }
export type TorrentNameFacts = { distance: number; metadata?: ReleaseNameParts }
export type TorrentSearchAnswer = {
    torrents?: TorrentResult[]
    previews?: TorrentPreview[]
    torrentMetadata?: Record<string, TorrentNameFacts>
    debridInstantAvailability?: Record<string, {}>
    animeMetadata?: AnimeExtraInfo
    includedSpecialProviders?: string[]
}

export type ClientTorrentStatus = "downloading" | "seeding" | "paused" | "other" | "stopped" | "queued" | "error"
export type ClientTorrent = Texts<"name" | "hash" | "upSpeed" | "downSpeed" | "size" | "eta" | "contentPath" | "error">
    & Numbers<"seeds" | "peers" | "progress" | "ratio" | "queueIndex">
    & Flags<"forceStart" | "sequential">
    & { status: ClientTorrentStatus; addedAt?: string }

export type AutoSelectPreference = "neutral" | "prefer" | "avoid" | "only" | "never"
export type AutoSelectRules = { dbId: number }
    & Partial<Record<
        | "providers" | "releaseGroups" | "resolutions" | "excludeTerms"
        | "preferredLanguages" | "preferredCodecs" | "preferredSources",
        string[]
    >>
    & Record<
        "multipleAudioPreference" | "multipleSubsPreference" | "batchPreference" | "bestReleasePreference",
        AutoSelectPreference
    >
    & Flags<"requireLanguage" | "requireCodec" | "requireSource">
    & { minSeeders?: number; minSize?: string; maxSize?: string; preferLargerFiles?: boolean }

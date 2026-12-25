import type { Flags, Numbers, Texts } from "./base"
import type { Anime_Episode, Metadata_AnimeMetadata } from "./library"

export type HibikeTorrent_AnimeProviderSmartSearchFilter = "batch" | "episodeNumber" | "resolution" | "query" | "bestReleases"

export type HibikeTorrent_AnimeTorrent = Texts<"name" | "date" | "formattedSize" | "link" | "downloadUrl">
    & Partial<Texts<"provider" | "magnetLink" | "infoHash" | "resolution" | "releaseGroup">>
    & Numbers<"size" | "seeders" | "leechers" | "downloadCount">
    & Flags<"isBestRelease" | "confirmed">
    & { isBatch?: boolean; episodeNumber?: number }

export type HibikeTorrent_BatchEpisodeFiles = Numbers<"current" | "currentEpisodeNumber"> & {
    currentAniDBEpisode: string
    files?: (Texts<"path" | "name"> & { index: number; episodeNumber?: number })[]
}

/** What the file name parser found. Its keys are snake case, unlike everything else. */
export type Habari_Metadata = Partial<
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

export type Torrent_Preview = { episode?: Anime_Episode; torrent?: HibikeTorrent_AnimeTorrent }
export type Torrent_TorrentMetadata = { distance: number; metadata?: Habari_Metadata }
export type Torrent_SearchData = {
    torrents?: HibikeTorrent_AnimeTorrent[]
    previews?: Torrent_Preview[]
    torrentMetadata?: Record<string, Torrent_TorrentMetadata>
    debridInstantAvailability?: Record<string, {}>
    animeMetadata?: Metadata_AnimeMetadata
    includedSpecialProviders?: string[]
}

export type TorrentClient_TorrentStatus = "downloading" | "seeding" | "paused" | "other" | "stopped" | "queued" | "error"
export type TorrentClient_Torrent = Texts<"name" | "hash" | "upSpeed" | "downSpeed" | "size" | "eta" | "contentPath" | "error">
    & Numbers<"seeds" | "peers" | "progress" | "ratio" | "queueIndex">
    & Flags<"forceStart" | "sequential">
    & { status: TorrentClient_TorrentStatus; addedAt?: string }

export type Anime_AutoSelectPreference = "neutral" | "prefer" | "avoid" | "only" | "never"
export type Anime_AutoSelectProfile = { dbId: number }
    & Partial<Record<
        | "providers" | "releaseGroups" | "resolutions" | "excludeTerms"
        | "preferredLanguages" | "preferredCodecs" | "preferredSources",
        string[]
    >>
    & Record<
        "multipleAudioPreference" | "multipleSubsPreference" | "batchPreference" | "bestReleasePreference",
        Anime_AutoSelectPreference
    >
    & Flags<"requireLanguage" | "requireCodec" | "requireSource">
    & { minSeeders?: number; minSize?: string; maxSize?: string; preferLargerFiles?: boolean }

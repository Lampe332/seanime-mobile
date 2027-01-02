import type { AnimeEntry, PlaybackInfo } from "@/api/types"
import { type Translate } from "@/lib/language/app-language"
import { detachedOnline, type OnlinePlayerEvents, playerOnlineAtom } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { onlineDownloadRequest, qualityNames } from "@/features/onlinestream/logic/onlinestream-source"
import { streamLanguages } from "@/features/onlinestream/logic/onlinestream-languages"
import { streamInfo } from "@/features/onlinestream/logic/onlinestream-pageless"
import { onlinestreamSubtitlePreferenceByMediaAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import { useAtomValue, useSetAtom } from "jotai"
import React from "react"
import type { useOnlineEpisodes } from "@/features/onlinestream/logic/use-online-episodes"
import type { useOnlineSourceChoice } from "@/features/onlinestream/logic/use-online-source-choice"
import type { useOnlineStream } from "@/features/onlinestream/logic/use-online-stream"
import type { useOnlineVideoSource } from "@/features/onlinestream/logic/use-online-video-source"
import type { useStreamPlace } from "@/features/onlinestream/logic/use-stream-place"

/** Hands the page's stream to the app's one player while it is active */
export function useOnlinePlayer({ entry, active, events, episodes, choice, source, stream, place, sourceDubbed, loadingState, failure }: {
    entry: AnimeEntry
    active: boolean
    events: React.RefObject<OnlinePlayerEvents | null>
    episodes: Pick<ReturnType<typeof useOnlineEpisodes>, "currentEpisodeNumber" | "currentEpisode" | "previousNumber" | "nextNumber">
    choice: Pick<ReturnType<typeof useOnlineSourceChoice>, "provider" | "server" | "quality">
    source: ReturnType<typeof useOnlineVideoSource>
    stream: ReturnType<typeof useOnlineStream>
    place: ReturnType<typeof useStreamPlace>
    sourceDubbed: boolean
    loadingState: string | null
    /** why it does not play, said in the language of the moment; null = nothing to say */
    failure: ((t: Translate) => string | null) | null
}) {
    const media = entry.media!
    const mediaId = entry.mediaId
    const { currentEpisodeNumber, currentEpisode } = episodes
    const { provider, server, quality } = choice
    const { videoSources, languageSources, choices, pin, heard, videoSource } = source
    const { url, subtitleTracks, streamHeaders, streamHeight, audioTracks, mpvOptions, streamReload } = stream
    const { startSeconds, startPaused, startPlaying } = place
    const subtitlePreferences = useAtomValue(onlinestreamSubtitlePreferenceByMediaAtom)

    const info = React.useMemo<PlaybackInfo>(() => {
        const { id, ...played } = streamInfo({ url: url ?? "", subtitles: subtitleTracks, audioTracks, mpvOptions }, streamReload)
        return {
            ...played,
            id: url ? id : `online:${mediaId}:${currentEpisodeNumber ?? ""}`,
            // kept as "onlinestream" by the player's origin; "url" is the nearest stream kind
            streamType: "url",
            streamPath: "",
            mimeType: "",
            contentLength: 0,
            entryListData: entry.listData,
            episode: currentEpisode?.metadata,
            media,
            isNakamaWatchParty: false,
        }
    }, [url, streamReload, mediaId, currentEpisodeNumber, subtitleTracks, audioTracks, mpvOptions, entry.listData, currentEpisode?.metadata, media])
    const qualities = React.useMemo(() => qualityNames(videoSources), [videoSources])
    const audio = React.useMemo(() => heard
        ? streamLanguages({ sources: languageSources, ofServer: videoSources, heard, server, quality, switching: !!pin?.switching && !failure })
        : undefined, [heard, pin?.switching, failure, languageSources, videoSources, server, quality])
    // with them the player switches the language itself once this page is gone
    const sources = React.useMemo(() => heard ? {
        list: languageSources,
        pin: { remember: pin?.remember, switching: pin?.switching, back: pin?.back, language: heard.language,
            source: { server: heard.source.server, quality: heard.source.quality } },
        episode: currentEpisode,
    } : undefined, [heard, languageSources, pin?.remember, pin?.switching, pin?.back, currentEpisode])
    // memoised: the player atom below is written whenever one of its values changes
    const download = React.useMemo(() => currentEpisode && videoSource ? onlineDownloadRequest({ media, episode: currentEpisode, source: videoSource, dubbed: sourceDubbed, provider }) : null,
        [currentEpisode, videoSource, media, sourceDubbed, provider])
    const hasPrevious = episodes.previousNumber !== null
    const hasNext = episodes.nextNumber !== null

    const setOnline = useSetAtom(playerOnlineAtom)
    React.useEffect(() => {
        if (!active || currentEpisodeNumber === null) return
        setOnline({
            info,
            params: { mediaId, episodeNumber: currentEpisodeNumber, provider: provider ?? "", server: server ?? "", quality: quality ?? "", dubbed: sourceDubbed },
            reload: streamReload,
            headers: streamHeaders,
            height: streamHeight,
            startSeconds,
            startPaused,
            startPlaying,
            loadingState,
            playbackError: failure,
            hasNext,
            hasPrevious,
            qualities,
            quality: videoSource?.quality,
            ...(choices.length ? { qualityTexts: choices } : {}),
            ...(audio ? { audio, sources } : {}),
            subtitlePreference: subtitlePreferences[String(mediaId)],
            download,
            events,
        })
    }, [active, info, mediaId, currentEpisodeNumber, provider, server, quality, sourceDubbed, streamReload, streamHeaders, streamHeight, startSeconds, startPaused, startPlaying, loadingState, failure, hasNext,
        hasPrevious, qualities, videoSource?.quality, choices, audio, sources, subtitlePreferences, download, events, setOnline])

    // Another anime opened on this page: the stream of the one before keeps playing, without this page's controls
    const attachedMedia = React.useRef(mediaId)
    React.useEffect(() => {
        if (attachedMedia.current === mediaId) return
        attachedMedia.current = mediaId
        setOnline(current => detachedOnline(current, events))
    }, [mediaId, events, setOnline])
}

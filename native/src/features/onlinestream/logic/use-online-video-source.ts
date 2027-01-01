import { playerTrackMemoryAtom } from "@/features/player/logic/player.atoms"
import { sureQuality } from "@/core/offline/quality"
import { isStremioProvider, type StremioTorrent } from "@/api/hooks/stremio.hooks"
import { episodeServers, pickedVideoSource, splitByHeight, wantedHeightOf, carriedStreamPick, type StreamPick, playableVideoSources, streamChoices } from "@/features/onlinestream/logic/onlinestream-source"
import { audioSource, type LanguagePin, ownAudioLanguagesAtom, ownAudioWishes, sourceLanguages } from "@/features/onlinestream/logic/onlinestream-languages"
import { type HeldSource, serverFor, sourcePlayingOn, type StandIn } from "@/features/onlinestream/logic/onlinestream-partial"
import { onlinestreamSelectedServerAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import { rememberedCodes } from "@/features/player/logic/player-menu-logic"
import { languageList } from "@/features/player/logic/player-logic"
import { atom, useAtomValue } from "jotai"
import React from "react"
import type { OnlineEpisodeSource, StreamVideo } from "@/api/types"
import type { PreferredStream } from "@/api/types/variables"
import { streamAddress, streamHeights, watchStreamHeights } from "@/features/player/logic/player-stream-address"
import { useResetFor } from "@/features/onlinestream/logic/use-online-source-choice"

/** The pinned language of one episode at one provider (see `audioPin`) */
type AudioPin = LanguagePin & { request: string }

/** The known heights of these streams as one text: the page draws again only when it changes */
export const heightsText = (sources: StreamVideo[] | null | undefined) => (sources ?? []).map(source => streamHeights(source.url)?.join() ?? "").join("|").replace(/^\|+$/, "")

const withHeights = (answer: OnlineEpisodeSource | undefined) => answer?.videoSources ? { ...answer, videoSources: splitByHeight(answer.videoSources, streamHeights) } : answer

/** The language last heard in this anime, and the ones chosen for all */
function useKeptAudio(mediaId: number) {
    const ownLanguages = useAtomValue(ownAudioLanguagesAtom)
    const animeLanguage = useAtomValue(React.useMemo(() => atom(get => get(playerTrackMemoryAtom)[String(mediaId)]?.audio), [mediaId]))
    return { ownLanguages, animeLanguage }
}

/** What a first, partial answer of the source should have to be played at once */
export function usePreferredStream(mediaId: number, server: string | undefined, quality: string | undefined): PreferredStream {
    const { ownLanguages, animeLanguage } = useKeptAudio(mediaId)
    const language = ownAudioWishes(animeLanguage, ownLanguages, !!ownLanguages)[0]
    const codes = language ? rememberedCodes({ id: 0, type: "audio", lang: language, title: "" }) : null
    return { server, quality, audio: language ? [language, ...languageList(codes ?? "")] : [] }
}

/** What the source answered for the chosen episode: its servers, streams and languages, and the one of them to play */
export function useOnlineVideoSource({ mediaId, active, episodeNumber, episodeSource: answered, provider, server, setServer, quality, dubbed, sourceDubbed }: {
    mediaId: number
    /** the page's stream plays or is wanted */
    active: boolean
    episodeNumber: number | null
    episodeSource: OnlineEpisodeSource | undefined
    provider: string | null
    server: string | undefined
    setServer: (server: string | undefined) => void
    quality: string | undefined
    /** the audio asked for */
    dubbed: boolean
    /** the audio the provider is asked for: one without dub gets sub */
    sourceDubbed: boolean
}) {
    // The language and its source, held for one episode at one provider (`request`): settings changed meanwhile do not switch
    // the running stream. `remember` once it plays; `back` = what played before, should the new source not load
    const [audioPin, setAudioPin] = React.useState<AudioPin | null>(null)
    // Sub/Dub just picked: the provider's first source of that kind plays, not the language kept from the other
    const [freshDub, setFreshDub] = React.useState<string | null>(null)
    const { ownLanguages, animeLanguage } = useKeptAudio(mediaId)
    useResetFor(mediaId, () => setAudioPin(null))

    // A stream addon lists its streams (full texts) and plays the one picked, never just the first; the next episode keeps
    // the stream of the same name (carriedStreamPick)
    const stremio = isStremioProvider(provider)
    // the heights become known when a playlist is read (streamAddress below)
    const heights = React.useSyncExternalStore(watchStreamHeights, () => stremio ? "" : heightsText(answered?.videoSources))
    const episodeSource = React.useMemo(() => heights ? withHeights(answered) : answered, [heights, answered])

    const serverStatuses = React.useMemo(() => episodeSource?.servers ?? [], [episodeSource?.servers])
    const selectedServerStatus = serverStatuses.find(status => status.server === server)
    const videoSources = React.useMemo(() => playableVideoSources(episodeSource, server), [episodeSource, server])
    // an addon's answer also carries the torrents it found (core/stremio/provider.ts)
    const torrents = React.useMemo(() => (episodeSource as { torrents?: StremioTorrent[] } | undefined)?.torrents ?? [], [episodeSource])
    const servers = React.useMemo(() => episodeServers(episodeSource), [episodeSource])
    const pickKey = `${provider}|${sourceDubbed}`
    const [streamPick, setStreamPick] = React.useState<{ key: string } & StreamPick | null>(null)
    const choices = React.useMemo(() => stremio ? streamChoices(videoSources) : [], [stremio, videoSources])
    const picked = stremio && streamPick?.key === pickKey ? carriedStreamPick(choices, streamPick, episodeNumber ?? -1) : undefined
    const rememberPick = (value: string) => setStreamPick({ key: pickKey, episode: episodeNumber ?? -1, quality: value,
        name: choices.find(choice => choice.quality === value)?.name ?? value })
    const sourceRequest = `${mediaId}|${provider}|${sourceDubbed}|${episodeNumber}`
    // Every language as a stream of its own (audioLanguages): the language decides which source plays
    const languageSources = React.useMemo(() => stremio ? [] : servers
        .filter(name => serverStatuses.find(status => status.server === name)?.status !== "unavailable")
        .flatMap(name => playableVideoSources(episodeSource, name)), [stremio, servers, serverStatuses, episodeSource])
    const languages = React.useMemo(() => sourceLanguages(languageSources), [languageSources])
    const pin = audioPin?.request === sourceRequest ? audioPin : null
    const isFreshDub = freshDub === `${mediaId}|${dubbed}`
    const wishes = React.useMemo(() => pin ? (pin.language ? [pin.language] : [])
        : isFreshDub ? [] : ownAudioWishes(animeLanguage, ownLanguages, !!ownLanguages), [pin, isFreshDub, animeLanguage, ownLanguages])
    // What plays from a partial answer plays on when the whole one comes
    const [held, setHeld] = React.useState<HeldSource | null>(null)
    const playingOn = React.useMemo(() => episodeSource?.partial ? null
        : sourcePlayingOn(held, { request: sourceRequest, server, quality, pin, answer: episodeSource }), [held, sourceRequest, server, quality, pin, episodeSource])
    const heldLanguage = held?.language ?? null
    const heard = React.useMemo(() => !languages.length ? null
        : playingOn ? { source: playingOn, language: pin?.language ?? heldLanguage ?? playingOn.audioLanguages?.[0] ?? null }
        : audioSource(videoSources, { server, quality, pinned: pin?.source, wishes }),
    [languages, playingOn, pin?.language, heldLanguage, videoSources, server, quality, pin?.source, wishes])
    const videoSource = React.useMemo(() => playingOn ?? heard?.source ?? (episodeSource ? pickedVideoSource(videoSources, server, quality, picked) : undefined),
        [playingOn, heard, episodeSource, videoSources, server, quality, picked])
    // its playlist is read before the tap already, so the player opens it at once
    const height = videoSource && !stremio ? wantedHeightOf(videoSource, quality) : 0
    React.useEffect(() => {
        if (videoSource) void streamAddress(videoSource.url, videoSource.headers, videoSource.type, height)
    }, [videoSource, height])
    if (!active) {
        if (held) setHeld(null)
    }
    else if (episodeSource?.partial && videoSource && (held?.source !== videoSource || held.request !== sourceRequest || held.server !== server
        || held.quality !== quality || held.language !== (heard?.language ?? null))) {
        setHeld({ request: sourceRequest, server, quality, source: videoSource, language: heard?.language ?? null })
    }
    // what the core's download of this episode will take, which need not be what the player plays
    const downloadQuality = React.useMemo(() => sureQuality(episodeSource?.videoSources ?? [], server ?? "", quality || "Auto"), [episodeSource, server, quality])

    // A server the sources do not have gives way to the first one, for this episode
    const preferred = useAtomValue(onlinestreamSelectedServerAtom)
    const [standIn, setStandIn] = React.useState<StandIn | null>(null)
    const now = serverFor(standIn, { request: sourceRequest, preferred, server, servers })
    if (now.standIn !== standIn) setStandIn(now.standIn)
    if (now.server !== server) setServer(now.server)
    const nextServer = serverFor(standIn, { request: "", preferred, server, servers: [] }).server
    /** The next episode's answer came while this one plays: the playlist of what it will start with is read now too */
    const readAhead = (next: OnlineEpisodeSource | undefined) => {
        if (stremio) return
        const answer = withHeights(next)
        const first = audioSource(episodeServers(answer).flatMap(name => playableVideoSources(answer, name)),
            { server: nextServer, quality, wishes: heard?.language ? [heard.language] : wishes })
        if (first) void streamAddress(first.source.url, first.source.headers, first.source.type, wantedHeightOf(first.source, quality))
    }

    return { serverStatuses, selectedServerStatus, videoSources, torrents, servers, stremio, choices, rememberPick, sourceRequest,
        languageSources, languages, pin, setAudioPin, isFreshDub, setFreshDub, wishes, heard, playingOn, videoSource, height, downloadQuality,
        /** what the next episode is asked for with */
        nextServer, readAhead }
}

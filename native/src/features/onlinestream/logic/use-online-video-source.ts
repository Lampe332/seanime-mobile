import { playerTrackMemoryAtom } from "@/features/player/logic/player.atoms"
import { sureQuality } from "@/core/offline/quality"
import { isStremioProvider, type StremioTorrent } from "@/api/hooks/stremio.hooks"
import { episodeServers, pickedVideoSource, carriedStreamPick, type StreamPick, playableVideoSources, streamChoices } from "@/features/onlinestream/logic/onlinestream-source"
import { audioSource, type LanguagePin, ownAudioLanguagesAtom, ownAudioWishes, sourceLanguages } from "@/features/onlinestream/logic/onlinestream-languages"
import { atom, useAtomValue } from "jotai"
import React from "react"
import type { OnlineEpisodeSource } from "@/api/types"
import { useResetFor } from "@/features/onlinestream/logic/use-online-source-choice"

/** The pinned language of one episode at one provider (see `audioPin`) */
type AudioPin = LanguagePin & { request: string }

/** What the source answered for the chosen episode: its servers, streams and languages, and the one of them to play */
export function useOnlineVideoSource({ mediaId, episodeNumber, episodeSource, provider, server, setServer, quality, dubbed, sourceDubbed }: {
    mediaId: number
    episodeNumber: number | null
    episodeSource: OnlineEpisodeSource | undefined
    provider: string | null
    server: string | undefined
    setServer: (server: string) => void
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
    const ownLanguages = useAtomValue(ownAudioLanguagesAtom)
    const animeLanguage = useAtomValue(React.useMemo(() => atom(get => get(playerTrackMemoryAtom)[String(mediaId)]?.audio), [mediaId]))
    useResetFor(mediaId, () => setAudioPin(null))

    const serverStatuses = React.useMemo(() => episodeSource?.servers ?? [], [episodeSource?.servers])
    const selectedServerStatus = serverStatuses.find(status => status.server === server)
    const videoSources = React.useMemo(() => playableVideoSources(episodeSource, server), [episodeSource, server])
    // an addon's answer also carries the torrents it found (core/stremio/provider.ts)
    const torrents = React.useMemo(() => (episodeSource as { torrents?: StremioTorrent[] } | undefined)?.torrents ?? [], [episodeSource])
    const servers = React.useMemo(() => episodeServers(episodeSource), [episodeSource])
    // A stream addon lists its streams (full texts) and plays the one picked, never just the first; the next episode keeps
    // the stream of the same name (carriedStreamPick)
    const stremio = isStremioProvider(provider)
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
    const heard = React.useMemo(() => languages.length ? audioSource(videoSources, { server, quality, pinned: pin?.source, wishes }) : null,
        [languages, videoSources, server, quality, pin?.source, wishes])
    const videoSource = React.useMemo(() => heard?.source ?? (episodeSource ? pickedVideoSource(videoSources, server, quality, picked) : undefined),
        [heard, episodeSource, videoSources, server, quality, picked])
    // what the core's download of this episode will take, which need not be what the player plays
    const downloadQuality = React.useMemo(() => sureQuality(episodeSource?.videoSources ?? [], server ?? "", quality || "Auto"), [episodeSource, server, quality])

    // A server the sources do not have gives way to the first one
    if (servers.length && (!server || !servers.includes(server))) setServer(servers[0])

    return { serverStatuses, selectedServerStatus, videoSources, torrents, servers, stremio, choices, rememberPick, sourceRequest,
        languageSources, languages, pin, setAudioPin, isFreshDub, setFreshDub, wishes, heard, videoSource, downloadQuality }
}

import type { PlaybackInfo, OnlineEpisode } from "@/api/types"
import type React from "react"
import { audioSource, type LanguagePin, pickedLanguage, pickedQuality, type Source, streamLanguages } from "./onlinestream-languages"
import type { OnlinePlayback } from "./onlinestream-player.atoms"
import { buildOnlineStream, onlineDownloadRequest, type OnlineStream, qualityNames, splitByHeight, wantedHeightOf } from "./onlinestream-source"

/*
 * The stream of an anime page that is gone (mini player on another page): the player keeps the episode's sources and
 * switches language and quality itself, by the page's own rules (onlinestream-languages). Every step gives the next
 * OnlinePlayback; use-pageless-stream.ts runs them. Only providers that name their languages have `sources`.
 */

/** What the player needs to switch without the page */
export type StreamSources = {
    list: Source[]
    /** the running source is always named */
    pin: LanguagePin
    episode?: OnlineEpisode
}

/** Where a stream is and whether it stands still */
export type StreamPlace = { id: string, seconds: number, paused: boolean }

type PlayerTime = React.RefObject<{ currentTime: number, paused: boolean }>
let placeOf: { id: string, time: PlayerTime } | null = null

/** The player opened this stream: its own clock says from now on where it is, also after the player was built anew */
export function keepStreamPlace(id: string, time: PlayerTime) {
    placeOf = { id, time }
}

export function streamPlace(): StreamPlace | null {
    return placeOf && { id: placeOf.id, seconds: placeOf.time.current.currentTime, paused: placeOf.time.current.paused }
}

/** The stream opened anew where it was, not where its last switch began: another font size builds the player again */
export function resumedStream(online: OnlinePlayback, place: StreamPlace | null): OnlinePlayback {
    return online.audio && place ? { ...online, ...startAt(online, place) } : online
}

function startAt(online: OnlinePlayback, place: StreamPlace | null): Pick<OnlinePlayback, "startSeconds" | "startPaused" | "startPlaying"> {
    const { startSeconds, startPaused, startPlaying } = online
    if (place?.id !== online.info.id || !(place.seconds > 0)) return { startSeconds, startPaused, startPlaying }
    return { startSeconds: place.seconds, startPaused: place.paused, startPlaying: !place.paused }
}

/** The part of the player's info that comes from the built stream. Beyond the generated type: the player reads the extras itself */
export function streamInfo(stream: Partial<OnlineStream> & { url: string }, reload: number) {
    return {
        ...(stream.audioTracks ? { audioTracks: stream.audioTracks } : {}),
        ...(stream.mpvOptions ? { mpvOptions: stream.mpvOptions } : {}),
        id: `${stream.url}#${reload}`,
        streamUrl: stream.url,
        subtitleTracks: stream.subtitles?.map(sub => ({ index: sub.index, src: sub.src, label: sub.label, language: sub.language, default: sub.default })),
    }
}

const named = (value: string) => value || undefined
const heardIn = ({ list, pin }: StreamSources, server?: string, quality?: string) =>
    audioSource(list, { server, quality, pinned: pin.source, wishes: pin.language ? [pin.language] : [] })

function withPin(online: OnlinePlayback, sources: StreamSources, pin: LanguagePin): OnlinePlayback {
    const next = { ...sources, pin }
    const server = named(online.params.server)
    const quality = named(online.params.quality)
    const heard = heardIn(next, server, quality)
    if (!heard) return online
    const ofServer = sources.list.filter(source => source.server === heard.source.server)
    return { ...online, sources: next, audio: streamLanguages({ sources: sources.list, ofServer, heard, server, quality, switching: !!pin.switching }) }
}

/** What the player shows of the source that plays */
function shownSource(online: OnlinePlayback, { list, episode }: StreamSources, source: Source): Pick<OnlinePlayback, "qualities" | "quality" | "download"> {
    const { media } = online.info
    return {
        qualities: qualityNames(list.filter(entry => entry.server === source.server)),
        quality: source.quality,
        download: episode && media ? onlineDownloadRequest({ media, episode, source, dubbed: online.params.dubbed, provider: online.params.provider }) : null,
    }
}

/** The heights of the episode's streams became known: "Quality" lists them, the running stream stays as it is */
export function pagelessHeights(online: OnlinePlayback, heightsOf: (url: string) => number[] | undefined): OnlinePlayback {
    const { sources } = online
    const list = sources && splitByHeight(sources.list, heightsOf)
    if (!list || list === sources.list) return online
    const next = { ...sources, list }
    const heard = heardIn(next, named(online.params.server), named(online.params.quality))
    return heard ? withPin({ ...online, ...shownSource(online, next, heard.source) }, next, sources.pin) : online
}

/** Opens the pinned source; `reload` gives it a player of its own, with its headers before it opens */
export function loadPinned(online: OnlinePlayback, pin: LanguagePin): OnlinePlayback {
    const { sources } = online
    const heard = sources && heardIn({ ...sources, pin }, pin.source?.server ?? named(online.params.server), named(online.params.quality))
    if (!heard) return online
    const { source } = heard
    const stream = buildOnlineStream(source, "", "", true)
    const reload = online.reload + 1
    const { audioTracks: _files, mpvOptions: _options, ...info } = online.info as PlaybackInfo & Pick<OnlineStream, "audioTracks" | "mpvOptions">
    return withPin({
        ...online,
        info: { ...info, ...streamInfo(stream, reload) },
        params: { ...online.params, server: source.server },
        reload,
        headers: stream.headers,
        height: wantedHeightOf(source, named(online.params.quality)),
        loadingState: null,
        playbackError: null,
        ...shownSource(online, sources, source),
    }, sources, pin)
}

export function pickPagelessLanguage(online: OnlinePlayback, language: string, inStream: boolean, place: StreamPlace | null): OnlinePlayback {
    const { sources } = online
    if (!sources) return online
    const server = named(online.params.server)
    const quality = named(online.params.quality)
    const heard = heardIn(sources, server, quality)
    const next = heard && pickedLanguage({ sources: sources.list, heard, pin: sources.pin, server, quality, language, inStream })
    if (!next) return online
    if (!next.load) return withPin(online, sources, next.pin)
    // a second tap while the first still loads: the place stays that of the stream before
    return loadPinned(sources.pin.back ? online : { ...online, ...startAt(online, place) }, next.pin)
}

export function pickPagelessQuality(online: OnlinePlayback, quality: string, place: StreamPlace | null): OnlinePlayback {
    const { sources } = online
    const server = named(online.params.server)
    const heard = sources && heardIn(sources, server, named(online.params.quality))
    if (!heard) return online
    const ofServer = sources.list.filter(source => source.server === heard.source.server)
    return loadPinned({ ...online, ...startAt(online, place), params: { ...online.params, quality } }, pickedQuality({ ofServer, heard, server, quality }))
}

/** The picked source plays: the way back is no longer needed */
export function pagelessLoaded(online: OnlinePlayback): OnlinePlayback {
    const { sources } = online
    if (!sources || !(sources.pin.remember || sources.pin.back || sources.pin.switching)) return online
    return withPin(online, sources, { language: sources.pin.language, source: sources.pin.source })
}

/** The picked source does not load: what played before goes on at the same place; without a way back nothing changes */
export function pagelessFailed(online: OnlinePlayback): OnlinePlayback {
    const back = online.sources?.pin.back
    return back ? loadPinned(online, back) : online
}

/** "Try again" */
export function retryPageless(online: OnlinePlayback, seconds: number | undefined, place: StreamPlace | null): OnlinePlayback {
    if (!online.sources) return online
    return loadPinned({ ...online, startSeconds: seconds ?? startAt(online, place).startSeconds, startPaused: false }, online.sources.pin)
}

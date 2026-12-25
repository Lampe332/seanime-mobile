import type { PlaybackInfo } from "@/api/types"
import { streamFileAddress } from "@/lib/server/without-server"
import { playerSettingsAtom } from "@/features/player/logic/video-core.atoms"
import { useAtom, useAtomValue } from "jotai"
import React from "react"
import { beginTrackLoad, createTrackLoadGuard, trackEpisodeKey, trackLoadCurrent } from "./track-load"
import {
    readTrackList,
    languageList,
    mpvTrackValue,
    pickTrack,
    type PlayerTrack,
    rememberTrack,
    toPlayerTrack,
    sourceAudioFiles,
} from "./player-logic"
import { useSubtitleTranslation } from "./use-subtitle-translation"
import { playerTrackMemoryAtom } from "./player.atoms"
import { fromOtherSource, withStreamLanguages } from "./player-window-layout"
import type { OnlinePlayback } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { sameLanguage } from "@/features/onlinestream/logic/onlinestream-languages"
import { preferredOnlineSubtitle } from "@/features/onlinestream/logic/onlinestream-source"
import type { MpvRef, TimeRef } from "./player-refs"
import type { PlayerOffline } from "./player-offline"

/** The audio and subtitle tracks of the episode: read from mpv, picked by memory and settings, chosen by the user, translated */
export function usePlayerTracks({ mpv, info, online, offline, timeRef, sessionKey }: {
    mpv: MpvRef
    info: PlaybackInfo | null
    online?: OnlinePlayback
    offline?: PlayerOffline
    timeRef: TimeRef
    /** one view with one file open; null while there is none */
    sessionKey: string | null
}) {
    const mediaId = info?.media?.id
    const onlineEvents = online?.events
    const settings = useAtomValue(playerSettingsAtom)
    const [trackMemory, setTrackMemory] = useAtom(playerTrackMemoryAtom)
    const [tracks, setTracks] = React.useState<PlayerTrack[]>([])
    const [audioId, setAudioId] = React.useState(0)
    const [subId, setSubId] = React.useState(0)
    // the tracks of this episode are picked (they go into the cast stream)
    const [tracksReady, setTracksReady] = React.useState(false)
    // the tracks belong to one episode: the next one can keep the playback id ("file") and only change the address
    const episodeKey = trackEpisodeKey(info?.id, info?.streamUrl)
    const [trackEpisode, setTrackEpisode] = React.useState(episodeKey)
    if (trackEpisode !== episodeKey) {
        setTrackEpisode(episodeKey)
        setTracks([])
        setAudioId(0)
        setSubId(0)
        setTracksReady(false)
    }
    const episodeKeyRef = React.useRef(episodeKey)
    React.useLayoutEffect(() => { episodeKeyRef.current = episodeKey }, [episodeKey])
    // loads of an earlier episode (or an earlier load of this one) leave the tracks alone
    const [trackLoad] = React.useState(createTrackLoadGuard)


    const mkvAudio = info?.mkvMetadata?.audioTracks
    const mkvSubs = info?.mkvMetadata?.subtitleTracks

    const selectAudio = React.useCallback((track: PlayerTrack, remember = true) => {
        setAudioId(track.id)
        mpv.current?.setAudioTrack(track.id).catch(() => {})
        if (remember && mediaId) setTrackMemory(memory => rememberTrack(memory, mediaId, "audio", track))
    }, [mediaId, mpv, setTrackMemory])

    const selectSubtitle = React.useCallback((track: PlayerTrack | null, remember = true) => {
        setSubId(track?.id ?? 0)
        // "no", not setSubtitleTrack(-1): -1 is mpv's "auto" and shows the default subtitle again (player-logic mpvTrackValue)
        mpv.current?.setPropertyString("sid", mpvTrackValue(track?.id ?? 0)).catch(() => {})
        // paused, mpv draws the picture anew only after a seek: an ASS line picked now would show up with the next play
        if (track && timeRef.current.paused) setTimeout(() => {
            if (timeRef.current.paused) mpv.current?.seekTo(timeRef.current.currentTime).catch(() => {})
        }, 250)
        if (remember && mediaId) setTrackMemory(memory => rememberTrack(memory, mediaId, "sub", track))
    }, [mediaId, mpv, setTrackMemory, timeRef])

    const offlineFiles = offline?.playback
    // an online stream's separate audio (a source with video and sound apart): the first file is its sound
    const audioFilesKey = JSON.stringify(sourceAudioFiles(info))
    const audioFiles = React.useMemo(() => JSON.parse(audioFilesKey) as { url: string; language: string }[], [audioFilesKey])
    const loadTracks = React.useCallback(async () => {
        const view = mpv.current
        if (!view) return
        const run = beginTrackLoad(trackLoad, episodeKeyRef.current)
        const stillCurrent = () => mpv.current === view && trackLoadCurrent(trackLoad, run, episodeKeyRef.current)
        // A saved episode's own files: its separate audio track (HLS downloads) is the episode's sound, the subtitles
        // are offered like embedded ones
        if (offlineFiles?.audioUrl) await view.addAudio(offlineFiles.audioUrl, "select", offlineFiles.audioTitle, offlineFiles.audioLanguage).catch(() => {})
        for (const [index, track] of audioFiles.entries()) {
            await view.addAudio(track.url, index === 0 ? "select" : "auto", track.language || undefined, track.language || undefined).catch(() => {})
        }
        for (const sub of offlineFiles?.subtitles ?? []) {
            await view.addSubtitle(sub.url, sub.default ? "select" : "auto", sub.label, sub.language).catch(() => {})
        }
        // Subtitle files the server found next to the stream (torrents, Nakama), added without selecting; an online
        // stream's default subtitle is shown unless a preference below says otherwise
        for (const sub of info?.subtitleTracks ?? []) {
            if (!sub.src) continue
            // only whole addresses (http, file://); a path on a server the app no longer has is left out
            const src = streamFileAddress(sub.src)
            if (!src) continue
            await view.addSubtitle(src, online && sub.default ? "select" : "auto", sub.label, sub.language).catch(() => {})
        }
        if (!stillCurrent()) return
        const list = (await readTrackList(() => view.getTrackList(), stillCurrent))
            .map(toPlayerTrack)
        if (!stillCurrent()) return
        setTracks(list)
        const current = await view.getCurrentTrackIds().catch(() => null)
        if (!stillCurrent()) return
        const memory = mediaId ? trackMemory[String(mediaId)] : undefined
        // the page chose the source for this language: its track plays, not the one the settings would prefer
        const heard = online?.audio?.language
        const remembered = !heard || (memory?.audio && sameLanguage(memory.audio, heard)) ? memory : undefined
        const named = withStreamLanguages(list, online?.audio).filter(track => !fromOtherSource(track))
        const audio = pickTrack(named, "audio", remembered?.audio, heard ? [heard] : languageList(settings.preferredAudioLanguage), [], remembered?.audioTitle)
        const sub = preferredOnlineSubtitle(list, online?.subtitlePreference)
            ?? pickTrack(list, "sub", memory?.sub, languageList(settings.preferredSubtitleLanguage), languageList(settings.preferredSubtitleBlacklist), memory?.subTitle)
        if (audio !== null) {
            setAudioId(audio)
            if (audio !== current?.aid) await view.setAudioTrack(audio).catch(() => {})
        } else setAudioId(current?.aid ?? 0)
        if (!stillCurrent()) return
        if (sub !== null) {
            setSubId(Math.max(0, sub))
            if (sub !== current?.sid) await view.setPropertyString("sid", mpvTrackValue(sub)).catch(() => {})
        } else setSubId(current?.sid ?? 0)
        setTracksReady(true)
    }, [mpv, trackLoad, offlineFiles, audioFiles, info?.subtitleTracks, mediaId, trackMemory, settings.preferredAudioLanguage, settings.preferredSubtitleLanguage,
        settings.preferredSubtitleBlacklist, online])

    // ── Translate subtitles: a translated track is an extra subtitle file in mpv (use-subtitle-translation) ──
    const refreshTracks = React.useCallback(async () => {
        const view = mpv.current
        if (!view) return []
        const list = (await view.getTrackList().catch(() => [])).map(toPlayerTrack)
        if (mpv.current === view) setTracks(list)
        return list
    }, [mpv])
    const translationSources = React.useMemo(() => ({
        mkvSubs,
        // the server's MP4 text tracks (mpv shows them from the file itself, in the same order)
        embeddedContents: (info?.subtitleTracks ?? []).filter(sub => !sub.src && !!sub.content).map(sub => sub.content ?? ""),
        // the files loadTracks adds, in its order
        externalFiles: [
            ...(offlineFiles?.subtitles ?? []).map(sub => ({ label: sub.label, url: sub.url })),
            ...(info?.subtitleTracks ?? []).filter(sub => !!sub.src).flatMap(sub => {
                const url = streamFileAddress(sub.src ?? "")
                return url ? [{ label: sub.label, url }] : []
            }),
        ],
    }), [mkvSubs, info?.subtitleTracks, offlineFiles])
    const translation = useSubtitleTranslation({
        mpv,
        sessionKey,
        tracks,
        subId,
        tracksReady,
        selectSubtitle,
        refreshTracks,
        positionMs: () => timeRef.current.currentTime * 1000,
        sources: translationSources,
    })

    // A subtitle picked in the menu: its "Subtitles" page and its "Languages" page
    const pickSubtitle = (track: PlayerTrack | null) => {
        // a translation is no language to remember for the next episode
        if (track && translation.translatedIds.has(track.id)) {
            selectSubtitle(track, false)
            return
        }
        if (track?.id !== subId) translation.onPick()
        selectSubtitle(track)
        // online streams also keep the per-anime subtitle preference
        onlineEvents?.current?.subtitle(track ? { language: track.lang, label: track.title } : null)
    }

    return {
        tracks, audioId, subId, tracksReady, setTracksReady, setTrackMemory, mkvAudio, mkvSubs,
        selectAudio, selectSubtitle, loadTracks, refreshTracks, translation, pickSubtitle,
    }
}

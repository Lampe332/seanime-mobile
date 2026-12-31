import type { PlaybackInfo } from "@/api/types"
import { useAtomValue } from "jotai"
import React from "react"
import { MPV_OPEN_OPTIONS, mpvHeaderOptions, streamHeadersOf, streamOpenOptions, sourceMpvOptions, sourceMpvOptionValues } from "./player-logic"
import { playerAnime4kAtom, playerDecodingAtom, playerVideoOutputAtom } from "./player.atoms"
import { anime4kModeOf } from "./player-anime4k"
import { mpvHwdec, videoDecodingOf, videoOutputOf } from "./player-decoding"
import { anime4kOpenOptions } from "./player-anime4k-files"
import { subtitleFontOpenOptions } from "./player-subtitle-font-files"
import type { OnlinePlayback } from "@/features/onlinestream/logic/onlinestream-player.atoms"
import { usePlayerContinuity } from "./player-continuity"
import type { MpvRef } from "./player-refs"
import type { PlayerOffline } from "./player-offline"

/** Where the file opens and the mpv options that must be set before it does */
export function useOpenOptions({ mpv, info, online, offline, continuity, progressNumber, retry }: {
    mpv: MpvRef
    info: PlaybackInfo | null
    online?: OnlinePlayback
    offline?: PlayerOffline
    continuity: ReturnType<typeof usePlayerContinuity>
    progressNumber?: number
    retry: { count: number, at: number | null }
}) {
    // the watch history comes first, so the episode can start at the last position
    const waiting = !!continuity.waitForWatchHistory
    const historyItem = continuity.watchHistory?.item
    // an online stream that changed quality/server/provider carries on where it was
    const retryStart = online && !online.pageGone ? null : retry.at
    const offlineStart = retryStart ?? offline?.startSeconds(continuity.shouldWaitForWatchHistory ? historyItem : undefined) ?? online?.startSeconds
    const startPosition = React.useMemo(() => {
        if (offlineStart !== undefined) return offlineStart
        if (!info || !progressNumber || !historyItem?.duration) return 0
        return continuity.getEpisodeContinuitySeekTo(progressNumber, 0, historyItem.duration)
    }, [offlineStart, info, progressNumber, historyItem, continuity])
    // mpv options that only apply when a file opens go in first, into every mpv view: a refreshed online stream gets a
    // new view (its key below), which starts without them and without the subtitle look
    const viewKey = (online ? `online-${online.reload}` : "file") + (retry.count ? `-${retry.count}` : "")
    // a stream played without the server's proxy brings the provider's headers; they are open options too. Through the
    // proxy (always, unless the core area "streams" is on) there are none and the key is the view's key as before
    // a file of a Nakama host brings its token as a header; any other file clears the fields of the one before,
    // so a host's token never goes to another address
    const fileHeaders = online ? undefined : streamHeadersOf(info)
    const headerOptions = React.useMemo(() => mpvHeaderOptions(online ? online.headers : fileHeaders), [online, fileHeaders])
    // the source's own mpv options (only those of player-logic's fixed list); kept by their text so a new info object
    // with the same options does not set them again. A source without them leaves the key as before
    const sourceOptionsKey = JSON.stringify(sourceMpvOptions(info))
    const sourceOptions = React.useMemo(() => JSON.parse(sourceOptionsKey) as [string, string][], [sourceOptionsKey])
    // every option of the list is set, the ones the source leaves out to their defaults: a quality/server change in the
    // same view never keeps the options of the source before
    const sourceOptionValues = React.useMemo(() => sourceMpvOptionValues(sourceOptions), [sourceOptions])
    const optionsKey = (headerOptions.length ? `${viewKey}|${headerOptions[0][1]}` : viewKey) + (sourceOptions.length ? `|${sourceOptionsKey}` : "")
    const [optionsView, setOptionsView] = React.useState<string | null>(null)
    const mpvOptionsSet = optionsView === optionsKey
    // Anime4K shaders (settings → Playback) go in with the open options; a shader file that cannot be provided gives an
    // empty list and the episode plays without them (player-anime4k-files.ts)
    const anime4k = anime4kModeOf(useAtomValue(playerAnime4kAtom))
    const hwdec = mpvHwdec(videoDecodingOf(useAtomValue(playerDecodingAtom)))
    const videoOutput = videoOutputOf(useAtomValue(playerVideoOutputAtom))
    const streamed = !!online
    React.useEffect(() => {
        const view = mpv.current
        if (!view) return
        let alive = true
        // the bundled subtitle font goes in with them, before any subtitle track loads (player-subtitle-font.ts)
        void Promise.all([anime4kOpenOptions(anime4k), subtitleFontOpenOptions()])
            .then(([shaderOptions, fontOptions]) => Promise.all([...MPV_OPEN_OPTIONS, ...streamOpenOptions(streamed), ...headerOptions, ...sourceOptionValues, ...shaderOptions, ...fontOptions]
                .map(([name, value]) => view.setPropertyString(name, value).catch(() => {}))))
            .then(() => alive && setOptionsView(optionsKey))
        return () => {
            alive = false
        }
    }, [optionsKey, streamed, headerOptions, sourceOptionValues, anime4k, mpv])

    return { waiting, startPosition, viewKey, fileHeaders, hwdec, videoOutput, mpvOptionsSet }
}

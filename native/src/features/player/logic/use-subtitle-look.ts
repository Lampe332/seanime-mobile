import type { PlaybackInfo } from "@/api/types"
import { pictureArea, restingSubtitleMargin } from "./control-sizes"
import { playerBeautifyImageAtom, playerSettingsAtom, type VideoCoreFit } from "@/features/player/logic/video-core.atoms"
import { useAtomValue } from "jotai"
import React from "react"
import { assStyleCount, colourProperties, subtitleKind, subtitleLookProperties } from "./player-menu-logic"
import { mpvIdToMkvNumber, type PlayerTrack, pictureFitProperties } from "./player-logic"
import type { MpvRef } from "./player-refs"

/** The subtitle's look, the picture fit and the colours as mpv properties, set on every load, track change and settings change */
export function useSubtitleLook({ mpv, tracks, subId, mkvSubs, loaded, videoFit, frame }: {
    mpv: MpvRef
    tracks: PlayerTrack[]
    subId: number
    mkvSubs: NonNullable<PlaybackInfo["mkvMetadata"]>["subtitleTracks"] | undefined
    loaded: boolean
    videoFit: VideoCoreFit
    /** what the picture stands in, null where no bars or lines are placed */
    frame: { width: number, height: number } | null
}) {
    const settings = useAtomValue(playerSettingsAtom)
    const subtitleDelay = settings.subtitleDelay ?? 0
    const strongerColours = useAtomValue(playerBeautifyImageAtom)
    const playingSub = tracks.find(track => track.type === "sub" && track.id === subId)
    const playingSubKind = subtitleKind(playingSub?.codec)
    const playingSubStyles = assStyleCount(mkvSubs?.find(track => track.number === mpvIdToMkvNumber(mkvSubs, subId))?.codecPrivate)
    // the picture in the frame the player stands in: the subtitles' size and place count by it, not by the window
    const [aspect, setAspect] = React.useState(16 / 9)
    const areaWidth = frame?.width ?? 0
    const areaHeight = frame?.height ?? 0
    const picture = React.useMemo(() => pictureArea({ width: areaWidth, height: areaHeight, aspect, fit: videoFit }), [areaWidth, areaHeight, aspect, videoFit])
    const pictureHeight = areaHeight > 0 ? picture.height : null
    // sub-pos counts by the frame, which the zoomed picture's own height is smaller than (assSubtitlePos)
    const posShare = videoFit === "cover" && areaHeight > 0 ? picture.height / areaHeight : 1
    // low in the picture everywhere, moved by the setting "Height"; the shown bars lift them (barsSubMargin below)
    const subMargin = restingSubtitleMargin(settings.subtitleHeight ?? 0)
    // the size mpv draws the lines with, null while the track keeps its own style
    const subFontSize = React.useMemo(() => {
        const size = subtitleLookProperties(settings, playingSubKind, playingSubStyles, undefined, undefined, pictureHeight).find(([name]) => name === "sub-font-size")
        return size ? Number(size[1]) : null
    }, [settings, playingSubKind, playingSubStyles, pictureHeight])
    const applySubtitleStyle = React.useCallback(() => {
        const look = subtitleLookProperties(settings, playingSubKind, playingSubStyles, subMargin, undefined, pictureHeight, posShare)
        for (const [name, value] of [...look, ...pictureFitProperties(videoFit), ["sub-delay", String(subtitleDelay)],
            ...colourProperties(strongerColours, settings.videoEnhancement)]) {
            mpv.current?.setPropertyString(name, value).catch(() => {})
        }
    }, [settings, playingSubKind, playingSubStyles, subMargin, pictureHeight, posShare, videoFit, subtitleDelay, strongerColours, mpv])
    React.useEffect(() => {
        if (loaded) applySubtitleStyle()
    }, [loaded, applySubtitleStyle])

    return { aspect, setAspect, picture, posShare, subMargin, subFontSize, playingSubKind, playingSubStyles, applySubtitleStyle }
}

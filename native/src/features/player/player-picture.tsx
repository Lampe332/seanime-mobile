import type { PlaybackInfo } from "@/api/types"
import { useThemeColors } from "@/lib/theme/appearance"
import { backdropImageOf } from "@/lib/helpers/media-images"
import { getImageUrl } from "@/lib/server/assets"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { ExpoMpvView, type ExpoMpvViewProps, type ExpoMpvViewRef } from "expo-mpv"
import { Image } from "expo-image"
import { useKeepAwake } from "expo-keep-awake"
import React from "react"
import { StyleSheet, View, type ViewStyle } from "react-native"
import Animated from "react-native-reanimated"
import Svg, { Path } from "react-native-svg"

/**
 * The mpv view whose speed the UI thread sets (useAnimatedProps), so a held finger gets 2x on time even while JS is busy.
 * A class: Reanimated finds the native view through it (ExpoMpvView's own ref is only its command object).
 */
class MpvHost extends React.Component<ExpoMpvViewProps & { player: React.Ref<ExpoMpvViewRef> }> {
    render() {
        const { player, ...props } = this.props
        return <ExpoMpvView ref={player} {...props} />
    }
}

export const AnimatedMpvView = Animated.createAnimatedComponent(MpvHost)

export function KeepScreenOn() {
    useKeepAwake("seanime-player")
    return null
}

/** The episode's picture, darkened, while its video loads; a hidden spoiler picture gives way to the anime's */
export function EpisodePicture({ info }: { info: PlaybackInfo | null | undefined }) {
    const ts = useThemeSettings()
    const spoiler = useEpisodeSpoilerState(ts, {
        mediaId: info?.media?.id, episodeNumber: info?.episode?.progressNumber, watchedProgress: info?.entryListData?.progress,
    })
    const picture = (spoiler.isSpoiler && ts.hideAnimeSpoilerThumbnails ? "" : info?.episode?.episodeMetadata?.image) || (info?.media ? backdropImageOf(info.media) : "")
    if (!picture) return null
    return <>
        <Image source={getImageUrl(picture)} contentFit="cover" style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        <View style={StyleSheet.absoluteFill} className="bg-black/50" />
    </>
}

const BOX_CORNERS: ViewStyle[] = [
    { left: 0, top: 0 },
    { right: 0, top: 0, transform: [{ rotate: "90deg" }] },
    { right: 0, bottom: 0, transform: [{ rotate: "180deg" }] },
    { left: 0, bottom: 0, transform: [{ rotate: "270deg" }] },
]

/** The card's round corners (`rounded-surface`, 16dp): the video's own surface ignores a clip, so the page's ground covers them */
export function BoxCorners() {
    const ground = useThemeColors().background
    return BOX_CORNERS.map((place, index) => (
        <View key={index} pointerEvents="none" style={[{ position: "absolute", width: 16, height: 16 }, place]}>
            <Svg width={16} height={16}><Path d="M0 0H16A16 16 0 0 0 0 16Z" fill={ground} /></Svg>
        </View>
    ))
}

import * as React from "react"
import { StyleSheet } from "react-native"
import { AmbientLight, type AmbientLightProps } from "../../../modules/ambient-light"
import { pictureRect, type PictureSize } from "./logic/player-ambient"

/** The glow around the player's picture; `video` null (nothing loaded) = black. Lies over the video in the same parent. */
export function PlayerAmbientLight({ mode, playing, video, alignY }: Pick<AmbientLightProps, "mode" | "playing"> & {
    video: PictureSize | null
    alignY: number
}) {
    // the size of mpv's surface, which on a tablet is smaller than the window
    const [surface, setSurface] = React.useState<PictureSize | null>(null)
    const picture = surface && video && surface.width > 0 && surface.height > 0
        ? [surface.width, surface.height, ...pictureRect(surface, video, alignY)]
        : []
    return <AmbientLight style={StyleSheet.absoluteFill} pointerEvents="none" mode={mode} playing={playing} picture={picture}
        onSurface={({ nativeEvent: { width, height } }) => setSurface({ width, height })} />
}

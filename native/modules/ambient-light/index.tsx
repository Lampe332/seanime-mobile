// geschrieben nach: modules/liquid-glass/index.tsx (requireNativeView)
import { requireNativeView, requireOptionalNativeModule } from "expo"
import * as React from "react"
import type { ViewProps } from "react-native"

/*
 * Ambient light (4.6.2): a layer beside the player's video that lets everything around the picture glow in its colours.
 * Sampling, easing and drawing are native (android/: PixelCopy of the SurfaceView, AmbientStyle); JavaScript only says
 * where the picture stands.
 */

export type AmbientLightProps = ViewProps & {
    mode: "soft" | "vivid"
    /** New samples are only taken while it plays; paused, the last glow stays */
    playing: boolean
    /** The video surface's width and height the rest was computed for, then the picture in it: left, top, right, bottom (px).
     *  Empty: nothing is drawn, and the next picture starts from black */
    picture: number[]
    /** The video surface next to this view has a new size (px) */
    onSurface?: (event: { nativeEvent: { width: number, height: number } }) => void
}

const NativeLight = requireOptionalNativeModule("SeanimeAmbientLight") ? requireNativeView<AmbientLightProps>("SeanimeAmbientLight") : null

export function AmbientLight(props: AmbientLightProps) {
    return NativeLight ? <NativeLight {...props} /> : null
}

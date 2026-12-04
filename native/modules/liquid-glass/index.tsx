// geschrieben nach: Expo Modules API (requireNativeView), Muster von modules/app-lock-recents/index.ts
import { requireNativeView, requireOptionalNativeModule } from "expo"
import * as React from "react"
import { View, type ViewProps } from "react-native"

/*
 * Glass level C (4.6.0 package 13a): the holder of the pages that draws the liquid glass of the bottom bar into the pages'
 * own layer (Kotlin, android/: AGSL RuntimeShader as a RenderEffect, Android 13+). The page is drawn once; the shader
 * bends, tints and lights the strip under the bar; it is still while idle (no swaths, no frames). Missing module or older Android: a plain View.
 */

export type LiquidGlassHostProps = ViewProps & {
    /** Height of the glass strip at the bottom edge, in dp */
    barHeight: number
    /** False while the bar is not shown (fullscreen player): no effect, no frames */
    active?: boolean
    /** Kept for older callers: the iOS 27 glass has no flowing pattern any more, so this changes nothing */
    flow?: boolean
    light?: boolean
    /** Luminance bound of the glass body below the rim: a maximum on dark glass, a minimum on light (LIQUID_READABLE) */
    readable?: number
    /** The open More panel's glass (package 13c): x, y, width, height, corner radius in dp; empty while closed */
    panel?: number[]
    /** The New layout's floating pill (package 7) instead of the strip: side margin, gap above the bottom, height, radius in dp */
    pill?: number[]
    /** The pill shrunk while a page scrolls down: the glass eases to 48 / 62 of its size around its bottom centre */
    compact?: boolean
}

const native = requireOptionalNativeModule<{ supported: boolean }>("SeanimeLiquidGlass")

/** Android 13+ and the shader compiled on this device */
export const liquidGlassSupported = !!native?.supported

const NativeHost = native ? requireNativeView<LiquidGlassHostProps>("SeanimeLiquidGlass") : null

const NO_PANEL: number[] = []

export function LiquidGlassHost({ barHeight, active = true, flow = true, light = false, readable = 0.15, panel = NO_PANEL, pill = NO_PANEL, compact = false, ...rest }: LiquidGlassHostProps) {
    if (!NativeHost) return <View {...rest} />
    return <NativeHost barHeight={barHeight} active={active} flow={flow} light={light} readable={readable} panel={panel} pill={pill} compact={compact} {...rest} />
}

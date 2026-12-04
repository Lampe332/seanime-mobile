import { usePalette } from "@/lib/theme/appearance"
import { glassBlurs, glassOn, sheenLeft } from "@/lib/theme/glass-rules"
import { glassGradient, rgbaText, type GlassFlavor } from "@/lib/theme/palette"
import { useGlassTokens } from "@/lib/theme/use-glass-tokens"
import { BlurView } from "expo-blur"
import React from "react"
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewProps, type ViewStyle } from "react-native"

/*
 * 4.6.0 package 4b: the glass of the large floating surfaces (bar, rail, sheets, dialogs, toast, mini player, menus).
 * GlassFill draws the glass behind a surface's own content; GlassSurface is a View with it. Off (the default) neither
 * draws anything, so every surface stays as it was. Layers, bottom up: the ground (keeps labels at 4.5:1), the blur
 * (level B, only where a blurTarget is given: phone bar), the tint (the denser level A tint unless the surface lies over a
 * blur), the rim and bevel as inset shadows, the sheen under the screen's one light (glass-rules LIGHT_X).
 */

/** The pages' BlurTargetView while glass blurs (main layout); the bar and the sheet scrim read it */
export type GlassBlurTargetRef = React.RefObject<React.ComponentRef<typeof View> | null>
export const glassBlurTarget: GlassBlurTargetRef = React.createRef<React.ComponentRef<typeof View>>()

/** The shown glass level and whether it blurs; on is false while the setting is off */
export function useGlass(flavor?: GlassFlavor) {
    const g = useGlassTokens("float", flavor ? { flavor } : undefined)
    return { on: glassOn(g.level), blurs: glassBlurs(g.level), level: g.level, set: g.set }
}

type FillProps = {
    /** The page to blur behind the surface (level B, phone bar only) */
    blurTarget?: GlassBlurTargetRef
    /** The surface lies over a blur (a sheet over the blurred scrim): the lighter level B tint */
    overBlur?: boolean
    /** Corners of the surface (borderRadius or single corners) */
    shape?: StyleProp<ViewStyle>
    /** Without the outer shadow (surfaces with their own elevation, or at a screen edge) */
    flat?: boolean
    flavor?: GlassFlavor
}

export function GlassFill({ blurTarget, overBlur, shape, flat, flavor }: FillProps) {
    const { on, blurs, set: g } = useGlass(flavor)
    const light = usePalette().mode === "light"
    const window = useWindowDimensions()
    const [frame, setFrame] = React.useState({ x: 0, width: 0 })
    if (!on) return null
    const f = g.float
    const blur = blurs && !!blurTarget
    const tint = glassGradient(blur || (blurs && overBlur) ? f.tint : f.tintA)
    const rimTop = f.rim[0]
    const rimBottom = f.rim[f.rim.length - 2]
    const edge = `inset 0px 1px 0px 0px rgba(${rimTop[0]},${rimTop[1]},${rimTop[2]},${rimTop[3]}), `
        + `inset 0px -1px 0px 0px rgba(${rimBottom[0]},${rimBottom[1]},${rimBottom[2]},${rimBottom[3] * 0.5}), `
        + `inset 0px 0px 0px 1px rgba(${f.rimSide[0]},${f.rimSide[1]},${f.rimSide[2]},${f.rimSide[3] * 0.3})`
    const sheen = f.sheen
    const left = `${sheenLeft(frame.x, frame.width, window.width, sheen.width) * 100}%` as const
    const onLayout = (e: LayoutChangeEvent) => {
        const { x, width } = e.nativeEvent.layout
        if (x !== frame.x || width !== frame.width) setFrame({ x, width })
    }
    return (
        <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, shape, flat ? null : { boxShadow: f.shadow }]}>
            <View style={[StyleSheet.absoluteFill, shape, { overflow: "hidden" }]}>
                <View style={[StyleSheet.absoluteFill, { backgroundColor: rgbaText(g.ground) }]} />
                {blur && <BlurView blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" intensity={60} tint={light ? "light" : "dark"} style={StyleSheet.absoluteFill} />}
                <View style={[StyleSheet.absoluteFill, shape, { experimental_backgroundImage: tint, boxShadow: `${edge}, ${f.reflections}` }]} />
                <View style={{ position: "absolute", top: 0, left, width: `${sheen.width * 100}%`, height: sheen.height, experimental_backgroundImage: `radial-gradient(ellipse at 50% 0%, ${rgbaText(sheen.glow)} 0%, transparent 70%)` }} />
                <View style={{ position: "absolute", top: 1, left, width: `${sheen.width * 100}%`, height: 1.4, experimental_backgroundImage: glassGradient([[0, 0, 0, 0, 0], ...sheen.rainbow, [0, 0, 0, 0, 1]], 90) }} />
            </View>
        </View>
    )
}

/** A View with the glass behind its children; off it is the View with its own style and className only */
export function GlassSurface({ blurTarget, overBlur, shape, flat, flavor, children, ...rest }: FillProps & ViewProps & { className?: string }) {
    return (
        <View {...rest}>
            <GlassFill blurTarget={blurTarget} overBlur={overBlur} shape={shape} flat={flat} flavor={flavor} />
            {children}
        </View>
    )
}

/** The accent capsule of the active entry (bar, rail): its tint, rim and glow as one style; null while glass is off */
export function useGlassCapsule(): ViewStyle | null {
    const { on, set: g } = useGlass()
    if (!on) return null
    const c = g.capsule
    const rim = c.rim[0]
    return {
        experimental_backgroundImage: glassGradient(c.tint),
        boxShadow: `${c.glow}, inset 0px 0px 0px 1.5px rgba(${rim[0]},${rim[1]},${rim[2]},${rim[3] * 0.7})`,
    }
}

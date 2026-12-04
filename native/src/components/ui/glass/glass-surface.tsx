import { usePalette } from "@/lib/theme/appearance"
import { glassParts, type GlassParts } from "@/lib/theme/glass-parts"
import { type BlurSurface, glassBlurs, glassOn, LIQUID_CAPSULE, sheenLeft, surfaceBlurs } from "@/lib/theme/glass-rules"
import { glassGradient, rgbaText, type GlassFlavor, type GlassStop } from "@/lib/theme/palette"
import { useGlassTokens } from "@/lib/theme/use-glass-tokens"
import { BlurView } from "expo-blur"
import React from "react"
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewProps, type ViewStyle } from "react-native"
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg"

/*
 * 4.6.0 package 4b: the glass of the large floating surfaces (bar, rail, sheets, dialogs, toast, mini player, menus).
 * GlassFill draws the glass behind a surface's own content; GlassSurface is a View with it. Off (the default) neither
 * draws anything, so every surface stays as it was. Layers, bottom up: the ground (keeps labels at 4.5:1), the blur
 * (level B, only where a blurTarget is given: phone bar), the tint (the denser level A tint unless the surface lies over a
 * blur), the bevel and reflections as inset shadows, the sheen under the screen's one light (glass-rules LIGHT_X), and
 * on top the silver rim as a real gradient ring (SVG stroke along the corners, lg.css ::before ring).
 */

type Corners = { tl: number, tr: number, br: number, bl: number }

/** The corner radii of a shape style (borderRadius, overridden by single corners) */
function shapeCorners(shape: StyleProp<ViewStyle>): Corners {
    const s = StyleSheet.flatten(shape) ?? {}
    const r = typeof s.borderRadius === "number" ? s.borderRadius : 0
    const n = (v: unknown) => typeof v === "number" ? v : r
    return { tl: n(s.borderTopLeftRadius), tr: n(s.borderTopRightRadius), br: n(s.borderBottomRightRadius), bl: n(s.borderBottomLeftRadius) }
}

/** A rounded rectangle path for a stroke of width w: its centre line runs w/2 inside the edge, following the outer corners */
export function ringPath(width: number, height: number, c: Corners, w: number) {
    const i = w / 2
    const x0 = i, y0 = i, x1 = width - i, y1 = height - i
    const max = Math.max(0, Math.min((x1 - x0) / 2, (y1 - y0) / 2))
    const k = (r: number) => Math.min(max, Math.max(0, r - i))
    const tl = k(c.tl), tr = k(c.tr), br = k(c.br), bl = k(c.bl)
    return `M${x0 + tl},${y0} H${x1 - tr} A${tr},${tr} 0 0 1 ${x1},${y0 + tr} V${y1 - br} A${br},${br} 0 0 1 ${x1 - br},${y1}`
        + ` H${x0 + bl} A${bl},${bl} 0 0 1 ${x0},${y1 - bl} V${y0 + tl} A${tl},${tl} 0 0 1 ${x0 + tl},${y0} Z`
}

/** The silver rim: a stroke with the rim gradient top to bottom (brighter at top and bottom, lg.css --rim) */
function GlassRing({ width, height, shape, stops, ringWidth }: { width: number, height: number, shape: StyleProp<ViewStyle>, stops: readonly GlassStop[], ringWidth: number }) {
    if (width < 4 || height < 4) return null
    const offset = (at: number) => Math.min(1, at > 1 ? at / height : at)
    return (
        <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
            <Defs>
                <LinearGradient id="glassRim" x1="0" y1="0" x2="0" y2="1">
                    {stops.map((s, i) => <Stop key={i} offset={offset(s[4])} stopColor={`rgb(${s[0]},${s[1]},${s[2]})`} stopOpacity={s[3]} />)}
                </LinearGradient>
            </Defs>
            <Path d={ringPath(width, height, shapeCorners(shape), ringWidth)} stroke="url(#glassRim)" strokeWidth={ringWidth} fill="none" />
        </Svg>
    )
}

/** The pages' BlurTargetView while glass blurs (main layout); the bar and the sheet scrim read it */
export type GlassBlurTargetRef = React.RefObject<React.ComponentRef<typeof View> | null>
export const glassBlurTarget: GlassBlurTargetRef = React.createRef<React.ComponentRef<typeof View>>()

/** The shown glass level and whether it blurs; on is false while the setting is off */
export function useGlass(flavor?: GlassFlavor) {
    const g = useGlassTokens("float", flavor ? { flavor } : undefined)
    return { on: glassOn(g.level), blurs: glassBlurs(g.level), level: g.level, set: g.set }
}

type FillProps = {
    /** Which floating surface this is: it blurs the pages when glass-rules lets it (package 5) */
    surface?: BlurSurface
    /** The page to blur behind the surface (level B, phone bar) */
    blurTarget?: GlassBlurTargetRef
    /** The surface lies over a blur (a sheet over the blurred scrim): the lighter level B tint */
    overBlur?: boolean
    /** Corners of the surface (borderRadius or single corners) */
    shape?: StyleProp<ViewStyle>
    /** Without the outer shadow (surfaces with their own elevation, or at a screen edge) */
    flat?: boolean
    flavor?: GlassFlavor
    /** False while a surface that stays built is hidden (More panel): a hidden BlurView still blurs the page every frame */
    blurOn?: boolean
}

export function GlassFill({ surface, blurTarget: target, overBlur, shape, flat, flavor, blurOn = true }: FillProps) {
    const { on, blurs, level, set: g } = useGlass(flavor)
    // a listed surface reads the pages only while they are a blur source (phone; the tablet does not wrap them)
    const blurTarget = target ?? (surface && surfaceBlurs(level, surface) && glassBlurTarget.current ? glassBlurTarget : undefined)
    const light = usePalette().mode === "light"
    const window = useWindowDimensions()
    const [frame, setFrame] = React.useState({ x: 0, width: 0, height: 0 })
    if (!on) return null
    const f = g.float
    const blur = blurs && blurOn && !!blurTarget
    const tint = glassGradient(blur || (blurs && overBlur) ? f.tint : f.tintA)
    // the large surfaces carry the template's ring (lg.css 1.75 to 2.5 px), menus, toasts and the mini player a finer one
    const large = frame.height >= 120
    const ringWidth = large ? 2.25 : 1.5
    const sheen = f.sheen
    const left = `${sheenLeft(frame.x, frame.width, window.width, sheen.width) * 100}%` as const
    const onLayout = (e: LayoutChangeEvent) => {
        const { x, width, height } = e.nativeEvent.layout
        if (x !== frame.x || width !== frame.width || height !== frame.height) setFrame({ x, width, height })
    }
    return (
        <View pointerEvents="none" onLayout={onLayout} style={[StyleSheet.absoluteFill, shape, flat ? null : { boxShadow: f.shadow }]}>
            <View style={[StyleSheet.absoluteFill, shape, { overflow: "hidden" }]}>
                <View style={[StyleSheet.absoluteFill, { backgroundColor: rgbaText(g.ground) }]} />
                {blur && <BlurView blurTarget={blurTarget} blurMethod="dimezisBlurViewSdk31Plus" intensity={60} tint={light ? "light" : "dark"} style={StyleSheet.absoluteFill} />}
                <View style={[StyleSheet.absoluteFill, shape, { experimental_backgroundImage: tint, boxShadow: large ? `${f.bevel}, ${f.reflections}` : f.reflections }]} />
                <View style={{ position: "absolute", top: 0, left, width: `${sheen.width * 100}%`, height: sheen.height, experimental_backgroundImage: `radial-gradient(ellipse at 50% 0%, ${rgbaText(sheen.glow)} 0%, transparent 70%)` }} />
                <View style={{ position: "absolute", top: 1, left, width: `${sheen.width * 100}%`, height: 1.4, experimental_backgroundImage: glassGradient([[0, 0, 0, 0, 0], ...sheen.rainbow, [0, 0, 0, 0, 1]], 90) }} />
                <View style={{ position: "absolute", top: ringWidth + 1, left, width: `${sheen.width * 100}%`, height: 1.5, borderRadius: 1, experimental_backgroundImage: `linear-gradient(90deg, transparent 0%, ${rgbaText(sheen.halo)} 22%, ${rgbaText(sheen.core)} 50%, ${rgbaText(sheen.halo)} 78%, transparent 100%)` }} />
            </View>
            <GlassRing width={frame.width} height={frame.height} shape={shape} stops={f.rim} ringWidth={ringWidth} />
        </View>
    )
}

/** A View with the glass behind its children; off it is the View with its own style and className only */
export function GlassSurface({ surface, blurTarget, overBlur, shape, flat, flavor, children, ...rest }: FillProps & ViewProps & { className?: string }) {
    return (
        <View {...rest}>
            <GlassFill surface={surface} blurTarget={blurTarget} overBlur={overBlur} shape={shape} flat={flat} flavor={flavor} />
            {children}
        </View>
    )
}

/** The glass styles of the small blocks (glass-parts.ts, package 4c); null while glass is off */
export function useGlassParts(): GlassParts | null {
    const { on, blurs, set } = useGlass()
    return React.useMemo(() => on ? glassParts(set, blurs) : null, [on, blurs, set])
}

/**
 * The capsule of the active entry (bar, rail): the accent's tint, rim and glow as one style; "neutral" is the liquid bar's
 * iOS 27 capsule (LIQUID_CAPSULE: a light or dark film with a 1 px inner rim, no glow). Null while glass is off.
 */
export function useGlassCapsule(edge?: { rimPx: number, rimAlpha: number } | { neutral: "dark" | "light" }): ViewStyle | null {
    const { on, set: g } = useGlass()
    if (!on) return null
    if (edge && "neutral" in edge) {
        const { fill, rim } = LIQUID_CAPSULE[edge.neutral]
        return { backgroundColor: `rgba(${fill.join(",")})`, boxShadow: `inset 0px 0px 0px 1px rgba(${rim.join(",")})` }
    }
    const c = g.capsule
    const rim = c.rim[0]
    const { rimPx, rimAlpha } = edge ?? { rimPx: 1.5, rimAlpha: 0.7 }
    return {
        experimental_backgroundImage: glassGradient(c.tint),
        boxShadow: `${c.glow}, inset 0px 0px 0px ${rimPx}px rgba(${rim[0]},${rim[1]},${rim[2]},${rim[3] * rimAlpha})`,
    }
}

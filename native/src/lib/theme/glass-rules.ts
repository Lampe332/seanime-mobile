import type { Rgba } from "./palette"
import type { GlassLevel } from "./ui-settings"

/*
 * 4.6.0 package 4b: the rules of the floating glass surfaces (GlassSurface), kept free of React so they can be tested.
 * Off (the default) every surface keeps its old classes and the sheet its old black 80 % scrim.
 */

/** Whether the shown level draws glass at all */
export const glassOn = (level: GlassLevel) => level !== "off"

/** Level B (expo-blur) is on at all; level C counts as B until package 13a */
export const glassBlurs = (level: GlassLevel) => level === "b" || level === "c"

/*
 * Package 5 (plan "Ergebnis Paket 5"): which floating surfaces really blur the pages at level B, after measuring each on the S22.
 * Not: the tablet rail (beside the pages, nothing to blur), the head buttons (inside the blur source, they cannot blur
 * themselves), the mini player and everything over the player (the video is not in the blur source).
 * The bar (04.12.): a BlurView replays the whole page into its own layer on every frame it is shown; the always visible
 * bar did that on every scroll frame (S22 Home scroll 11-20 % janky, p90 27-31 ms against 2.3-2.6 %, p90 12-13 ms tinted),
 * so it stays tinted. The More panel blurred only while open still janked its open/close (50-53 %, p90 73-81 ms against
 * 5.6-8.6 % off) and the card menu before (58-65 %), so both stay tinted too. Surfaces only blur while shown (GlassFill blurOn).
 */
export const BLUR_SURFACES = {
    bar: false,
    sheetScrim: true,
    morePanel: false,
    menu: false,
    toast: true,
    rail: false,
    headButton: false,
    miniPlayer: false,
} as const

export type BlurSurface = keyof typeof BLUR_SURFACES

/** Whether this surface blurs at the shown level */
export const surfaceBlurs = (level: GlassLevel, surface: BlurSurface) => glassBlurs(level) && BLUR_SURFACES[surface]

/** The sheet scrim: off the old bg-black/80; over a blur the glass scrim at 40 % (plan: 35 to 45 %); without a blur the token's own.
 *  Light mode without glass takes the light theme's own scrim: black 80 % turned the bright page almost black (O8). */
export function sheetScrim(level: GlassLevel, scrim: Rgba, light = false): { className: string, color?: string } {
    if (!glassOn(level)) return { className: light ? "bg-sm-scrim" : "bg-black/80" }
    const a = glassBlurs(level) ? 0.4 : scrim[3]
    return { className: "", color: `rgba(${scrim[0]},${scrim[1]},${scrim[2]},${a})` }
}

/** A surface's classes: off its own classes unchanged, on without its opaque fill and border (offOnly) */
export const surfaceClass = (on: boolean, base: string, offOnly: string) => on ? base : `${base} ${offOnly}`.trim()

/** The one light of a screen, at this part of the window's width along the top; every sheen sits under it */
export const LIGHT_X = 0.7

/** Where a surface's sheen starts (0 to 1 of its width): under the light, kept inside the surface */
export function sheenLeft(x: number, width: number, windowWidth: number, sheenWidth: number) {
    if (width <= 0) return 0.5 - sheenWidth / 2
    const under = (windowWidth * LIGHT_X - x) / width - sheenWidth / 2
    return Math.min(Math.max(under, 0.04), 0.96 - sheenWidth)
}

/** A colour as "#rrggbb" or "rgb(a)(r, g, b...)" to its channels; null if it is neither */
export function colorChannels(c?: string | null): [number, number, number] | null {
    if (!c) return null
    const hex = /^#([0-9a-f]{6})$/i.exec(c.trim())
    if (hex) return [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)) as [number, number, number]
    const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c.trim())
    return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null
}

const withAlpha = (c: [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`

/**
 * The screen's light (package 5, template v3 .cgbg): the accent from the top and low on the right, the cover colour (else
 * the accent) on the left, and the page colour fading in towards the bottom so the lower content sits on the plain page.
 * Light mode keeps the glows a step softer so text on the page stays at its contrast.
 */
export function glowStops(accent: string, cover: string | null | undefined, light: boolean) {
    const c = glowTone(colorChannels(cover) ?? colorChannels(accent) ?? [230, 180, 85], light)
    const image = `linear-gradient(180deg, ${GLOW_FADE.map(([k, at]) => `${withAlpha(c, +(glowTop(light) * k).toFixed(3))} ${at}%`).join(", ")})`
    return { image, tone: c }
}

// Kritik 10/13: one colour, one calm linear fade with eased stops, clear before the middle of the screen (no islands, no edge)
const GLOW_FADE: readonly (readonly [number, number])[] = [[1, 0], [0.72, 10], [0.42, 22], [0.18, 33], [0.05, 41], [0, 48]]
const glowTop = (light: boolean) => light ? 0.5 : 0.24

/** The glow's alpha `at` percent down the screen, for a picture that fades into the lit page (Home's hero, O1) */
export function glowAlphaAt(at: number, light: boolean): number {
    const next = GLOW_FADE.findIndex(([, stop]) => stop >= at)
    if (next < 0) return 0
    if (next === 0) return glowTop(light)
    const [from, fromAt] = GLOW_FADE[next - 1], [to, toAt] = GLOW_FADE[next]
    return glowTop(light) * (from + (to - from) * (at - fromAt) / (toAt - fromAt))
}

/** The glow's one colour: light mode keeps it near grey (HSL saturation at most GLOW_LIGHT_SATURATION, Kritik 13) */
export const GLOW_LIGHT_SATURATION = 0.12
export function glowTone(rgb: readonly number[], light: boolean): [number, number, number] {
    const [r, g, b] = rgb.map(v => v / 255)
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
    if (!light || s <= GLOW_LIGHT_SATURATION) return [rgb[0], rgb[1], rgb[2]]
    // the same hue and lightness, the saturation scaled down: every channel moves towards the lightness by the same factor
    const k = GLOW_LIGHT_SATURATION / s
    return [r, g, b].map(v => Math.round((l + (v - l) * k) * 255)) as [number, number, number]
}

/** Glass level C (package 13a): the liquid glass is an AGSL RuntimeShader, which Android has from 13 (API 33) */
export const LIQUID_MIN_API = 33

/**
 * Package 13b/13d: the liquid glass body's luminance bound below its rim (WCAG relative luminance). The shader darkens (dark
 * glass) or lightens (light glass) every pixel past it, only to stop a white or black poster: the grey glass and its smoke
 * swaths stay visible. Readability is local: the liquid bar's labels are the template's full colour (LIQUID_LABEL, lg.css
 * .cit:not(.act) #EEF2F5) with a soft shadow behind each glyph, and keep 4.5:1 at the bound without it (glass-rules.test.ts).
 */
// light .7 -> .8 (stress 10): a dark poster under the bar is lifted to a clear near-white, not a muddy grey-beige
export const LIQUID_READABLE = { dark: 0.12, light: 0.8 } as const

/**
 * iOS 27 (Seanime_Glas_vs_iOS27.md 2.2): the liquid bar's active capsule is neutral, a little lighter (dark) or darker (light)
 * than the glass with a 1 px light inner rim and no glow; the accent stays on the icon and the label only. The dark bound
 * above dropped from .15 to .12 so an accent label keeps 4.5:1 on the lighter capsule (glass-rules.test.ts).
 */
export const LIQUID_CAPSULE = {
    // Kritik 31: the active entry as lightened glass, white .18
    dark: { fill: [255, 255, 255, 0.18], rim: [255, 255, 255, 0.28] },
    light: { fill: [0, 0, 0, 0.07], rim: [255, 255, 255, 0.7] },
} as const satisfies Record<"dark" | "light", { fill: Rgba4, rim: Rgba4 }>

type Rgba4 = readonly [number, number, number, number]

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const encode = (l: number) => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)
const luminance = ([r, g, b]: readonly number[]) => 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255)
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/**
 * The luminance under the active label at the glass' worst case: the body at its bound (LIQUID_READABLE), the capsule's fill
 * over it, then the glyph's shadow (LIQUID_LABEL, counted at half its opacity as for the resting labels)
 */
export function liquidCapsuleGround(light: boolean, shadow = 0.3) {
    const mode = light ? "light" : "dark"
    const [fr, , , fa] = LIQUID_CAPSULE[mode].fill
    const body = encode(LIQUID_READABLE[mode])
    const under = body * (1 - fa) + (fr / 255) * fa
    return linear(under * (1 - shadow) + (light ? 1 : 0) * shadow)
}

/**
 * The active liquid entry's accent for icon and label: the accent itself when it holds 4.5:1 on the capsule's worst case,
 * else mixed towards white (dark) or black (light) in 5 % steps until it does
 */
export function liquidActiveLabel(accent: string, light: boolean): string {
    const rgb = colorChannels(accent) ?? [255, 255, 255]
    const ground = liquidCapsuleGround(light)
    const to = light ? 0 : 255
    for (let k = 0; k <= 20; k++) {
        const mixed = rgb.map(v => Math.round(v + (to - v) * k / 20))
        if (contrast(luminance(mixed), ground) >= 4.5) return `#${mixed.map(v => v.toString(16).padStart(2, "0")).join("")}`
    }
    return light ? "#000000" : "#ffffff"
}

/** The liquid bar's resting labels and icons (dark: template lg.css .cit:not(.act)) and their glyph shadow */
export const LIQUID_LABEL = {
    dark: { color: "#EEF2F5", shadow: "rgba(0,0,0,0.6)" },
    light: { color: "#15171B", shadow: "rgba(255,255,255,0.75)" },
} as const

/**
 * Which surfaces show the liquid glass at level C (modules/liquid-glass). The shader runs on the pages' own layer, so the
 * page is drawn once. A surface is listed true only after its scroll measurement stayed within about 3.5 % janky frames
 * and p90 15 ms (plan "Ergebnis Paket 13a"); the others, and every device the rule below turns away, show level A.
 */
export const LIQUID_SURFACES = {
    // 13a: 3.91 / 4.29 / 3.96 % janky; 13b (4 taps, one warp, flow only while scrolling, 15 steps/s), S22 Home scroll,
    // 3 runs: 3.12 / 2.40 / 2.55 % janky, p90 11-13 ms
    bar: true,
    sheetScrim: false,
    // 13c (Kyant's backdrop shader port): the open More panel is a second surface in the same pass
    morePanel: true,
    menu: false,
    toast: false,
    rail: false,
    headButton: false,
    miniPlayer: false,
} as const satisfies Record<BlurSurface, boolean>

/** Whether a surface is liquid: level C, a measured surface, Android 13+ and a device that compiled the shader; else level A */
export const surfaceLiquid = (level: GlassLevel, surface: BlurSurface, api: number, supported: boolean) =>
    level === "c" && LIQUID_SURFACES[surface] && api >= LIQUID_MIN_API && supported

import { accentGlow, type GlowStop, type Palette } from "@/lib/theme/palette"

/** The accent glow behind an anime or manga page, from `top` dp down */
export function pageTint(top: number, palette: Palette) {
    const stops: GlowStop[] = [[0.16, 0], [0.11, 56], [0.085, 172], [0.055, 312], [0.028, 453], [0.01, 581]]
    return accentGlow(stops.map(([alpha, at]) => [alpha, at + top] as const), 696 + top, palette)
}

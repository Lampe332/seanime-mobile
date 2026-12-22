import type { AL_BaseAnime, Anime_Episode } from "@/api/generated/types"
import { colorChannels, glowAlphaAt, glowStops } from "@/lib/theme/glass-rules"
import type { GlowStop, Palette, RGB } from "@/lib/theme/palette"
import type { PartVariant } from "@/lib/theme/ui-settings"

/*
 * 4.6.0 package 10a, part "home-header" (plan decision 5): what Home's head is made of and which titles the New hero shows.
 * No React Native here, so the switch point and the page choice are tested on their own (home-hero-model.test.ts).
 */

/** The hero shows at most 5 pages: up to 2 from your list first, then what is trending */
export const HERO_PAGES = 5
export const HERO_FROM_LIST = 2

export type HeroPage = { media: AL_BaseAnime, kind: "list" | "trending", episode?: number, resume?: Anime_Episode }

/**
 * The switch point of part "home-header". Classic: the page head as it was. New: the hero; with the floating head buttons
 * (part "headers" New) it replaces the title and runs under the status bar, with the Classic head it stands below it.
 */
export function homeHeadSlots(variant: PartVariant, floatingHead: boolean): { pageHead: boolean, hero: "none" | "top" | "below-head" } {
    if (variant === "classic") return { pageHead: true, hero: "none" }
    return floatingHead ? { pageHead: false, hero: "top" } : { pageHead: true, hero: "below-head" }
}

/** Up to 2 "Continue watching" titles, then released trending titles not already shown; without an account only trending */
export function heroPages(continueWatching: Anime_Episode[] | undefined, trending: (AL_BaseAnime | null | undefined)[] | undefined): HeroPage[] {
    const pages: HeroPage[] = []
    const seen = new Set<number>()
    for (const episode of continueWatching ?? []) {
        if (pages.length >= HERO_FROM_LIST) break
        const media = episode?.baseAnime
        if (!media?.id || seen.has(media.id)) continue
        seen.add(media.id)
        pages.push({ media, kind: "list", episode: episode.episodeNumber, resume: episode })
    }
    for (const media of trending ?? []) {
        if (pages.length >= HERO_PAGES) break
        if (!media?.id || seen.has(media.id) || media.status === "NOT_YET_RELEASED") continue
        seen.add(media.id)
        pages.push({ media, kind: "trending" })
    }
    return pages
}

/** The words are gone over this many dp of scrolling */
export const HERO_WORDS_FADE = 32

/**
 * How visible a line of the hero is while Home scrolls: it fades out as its top reaches the floating head's row (`headEnd`),
 * so no half covered title shows behind the round buttons. At rest it is always fully visible.
 */
export function heroWordsOpacity(scroll: number, top: number, headEnd: number): number {
    "worklet"
    const from = Math.max(0, top - headEnd - HERO_WORDS_FADE / 2)
    return Math.min(1, Math.max(0, 1 - (scroll - from) / HERO_WORDS_FADE))
}

/** Where the hero's picture starts to fade (Kritik 9): clear above it, the page's own colour at the foot */
export const HERO_FADE_FROM = 55

/**
 * The hero's ground (Kritik 9/11): the picture stays sharp and unveiled down to HERO_FADE_FROM %, then fades into the page so
 * the words and the button stand on the page's own colour in both modes. No colour wash over the picture.
 */
export function heroFade(page: string | RGB, light: boolean, height?: number): string {
    const p = (typeof page === "string" ? colorChannels(page) : [page[0], page[1], page[2]] as [number, number, number]) ?? (light ? [243, 243, 246] : [7, 7, 7])
    const rgba = (a: number) => `rgba(${p[0]}, ${p[1]}, ${p[2]}, ${a})`
    if (height && height > 0) return footScrim(p, height)
    return `linear-gradient(180deg, ${rgba(0)} 0%, ${rgba(0)} ${HERO_FADE_FROM}%, ${rgba(0.62)} 70%, ${rgba(0.9)} 84%, ${rgba(1)} 100%)`
}

/** Below a Classic head the hero's picture comes up out of the page over this many dp (O1); eased like the banner's fade */
export const HERO_HEAD_FADE: readonly (readonly [number, number])[] = [[1, 0], [0.86, 10], [0.5, 30], [0.16, 52], [0, 72]]

/** The fade at the hero's top edge, from the ground right above it to clear: without it the picture starts with a hard edge */
export function heroHeadFade(ground: RGB | readonly number[]): string {
    return `linear-gradient(180deg, ${HERO_HEAD_FADE.map(([a, at]) => `rgba(${ground[0]}, ${ground[1]}, ${ground[2]}, ${a}) ${at}px`).join(", ")})`
}

/**
 * N3: in light mode the dark title and meta need a light ground under them whatever the picture is, so the light fade is
 * set in dp up from the hero's foot (where the words stand), not in % of its height: [dp above the foot, page alpha].
 * Over a black picture: alpha 0.62 at the title's first line gives the dark title over 4.5:1, alpha 0.88 at the meta row
 * gives smTextMuted (74, 74, 82) over 4.5:1 on the page colour #f3f3f6.
 */
export const HERO_LIGHT_SCRIM: readonly (readonly [number, number])[] = [[270, 0], [215, 0.62], [140, 0.88], [90, 0.97]]

/**
 * Stresstest 4: the same ground in dp up from the foot in dark mode too, for the hero and the anime page's banner, so the
 * light title and the meta row get 4.5:1 over a white picture (alpha 0.62: smText; 0.88: smTextMuted 182, 182, 188).
 */
export function footScrim(ground: readonly [number, number, number] | readonly number[], height: number): string {
    const rgba = (a: number) => `rgba(${ground[0]}, ${ground[1]}, ${ground[2]}, ${a})`
    const stops = HERO_LIGHT_SCRIM.map(([up, alpha]) => `${rgba(alpha)} ${Math.max(0, Math.round((height - up) / height * 1000) / 10)}%`)
    return `linear-gradient(180deg, ${rgba(0)} 0%, ${stops.join(", ")}, ${rgba(1)} 100%)`
}

/** V2: the wide anime page's banner under its right column, where words stand on it: 4.5:1 for smText in both modes */
export const ENTRY_COLUMN_VEIL = 0.66

/** Home's faint accent tint from the top of its content (home-screen.tsx, accentGlow): [alpha, dp], clear at HOME_TINT_CLEAR */
const TINT_HEAD = 110
export const HOME_TINT_STOPS: readonly GlowStop[] = [[0.16, 0], [0.11, TINT_HEAD], [0.085, TINT_HEAD + 115], [0.055, TINT_HEAD + 256], [0.028, TINT_HEAD + 397], [0.01, TINT_HEAD + 525]]
export const HOME_TINT_CLEAR = TINT_HEAD + 640

/** The tint's alpha `y` dp down Home's content: the hero's fade ends in that very ground, so no edge shows below it */
export function homeTintAlpha(y: number): number {
    const s = HOME_TINT_STOPS
    if (y <= s[0][1]) return s[0][0]
    for (let i = 1; i < s.length; i++) {
        if (y <= s[i][1]) return s[i - 1][0] + (s[i][0] - s[i - 1][0]) * (y - s[i - 1][1]) / (s[i][1] - s[i - 1][1])
    }
    const [alpha, at] = s[s.length - 1]
    return y >= HOME_TINT_CLEAR ? 0 : alpha * (HOME_TINT_CLEAR - y) / (HOME_TINT_CLEAR - at)
}

/**
 * The page's ground at `y` dp of Home's content, as the screen draws it: the background, with glass the screen's light over
 * it (screen-glow.tsx), and the accent tint on top. A picture that ends in this colour shows no edge.
 */
export function homeGround(y: number, { palette, cover, glass, tinted, screen }: {
    palette: Palette, cover: string | null, glass: boolean, tinted: boolean, screen: number
}): RGB {
    const light = palette.mode === "light"
    const lit = glass ? glowAlphaAt(y / Math.max(1, screen) * 100, light) : 0
    const { tone } = glowStops(palette.js.smAccent, cover, light)
    const tint = tinted && !palette.amoled ? homeTintAlpha(y) : 0
    return palette.surfaces.background.map((v, i) => {
        const below = v + (tone[i] - v) * lit
        return Math.round(below + (palette.ramp[500][i] - below) * tint)
    }) as [number, number, number]
}

import type { AL_BaseAnime, Anime_Episode } from "@/api/generated/types"
import { colorChannels } from "@/lib/theme/glass-rules"
import type { PartVariant } from "@/lib/theme/ui-settings"

/*
 * 4.6.0 package 10a, part "home-header" (plan decision 5): what Home's head is made of and which titles the New hero shows.
 * No React Native here, so the switch point and the page choice are tested on their own (home-hero-model.test.ts).
 */

/** The hero shows at most 5 pages: up to 2 from your list first, then what is trending */
export const HERO_PAGES = 5
export const HERO_FROM_LIST = 2

export type HeroPage = { media: AL_BaseAnime, kind: "list" | "trending", episode?: number }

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
        pages.push({ media, kind: "list", episode: episode.episodeNumber })
    }
    for (const media of trending ?? []) {
        if (pages.length >= HERO_PAGES) break
        if (!media?.id || seen.has(media.id) || media.status === "NOT_YET_RELEASED") continue
        seen.add(media.id)
        pages.push({ media, kind: "trending" })
    }
    return pages
}

/**
 * The hero's ground: the picture fades into the page towards the bottom so the words stand on the page's own colour in both
 * modes. Part "cover-color" New adds the title's AniList cover colour as a soft glow from the lower left; Classic stays neutral.
 */
export function heroFade(page: string, coverColor: string | null | undefined, light: boolean): string {
    const p = colorChannels(page) ?? (light ? [243, 243, 246] : [7, 7, 7])
    const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`
    const layers = [`linear-gradient(180deg, ${rgba(p, light ? 0.1 : 0.25)} 0%, ${rgba(p, light ? 0.35 : 0.45)} 30%, ${rgba(p, 0.86)} 62%, ${rgba(p, 1)} 100%)`]
    const c = colorChannels(coverColor)
    if (c) layers.unshift(`radial-gradient(ellipse 90% 60% at 10% 100%, ${rgba(c, light ? 0.3 : 0.42)} 0%, transparent 72%)`)
    return layers.join(", ")
}

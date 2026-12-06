import type { Nullish } from "@/api/generated/types"

/*
 * Which of an anime's pictures a surface shows. AniList's `large` cover is 230 px wide, a poster card on a sharp phone
 * (S22: ~120 dp at 3x) is ~360 px: drawn from `large` it is blurred. `extraLarge` (460 px) is the cover of every picture
 * wider than a small thumbnail; `large` and `medium` stay the fallbacks. expo-image decodes at the view's size, so the
 * larger source costs a download, not memory.
 */

type Cover = Nullish<{ extraLarge?: Nullish<string>, large?: Nullish<string>, medium?: Nullish<string> }>

/** The cover of a poster card or any picture wider than ~90 dp: extraLarge, else large, else medium; "" when none */
export function posterImageOf(cover: Cover): string {
    return cover?.extraLarge || cover?.large || cover?.medium || ""
}

type Backdropped = Nullish<{ bannerImage?: Nullish<string>, coverImage?: Cover }>

/**
 * The picture of a tall landscape tile (continue watching, upcoming) when the episode has none: ani.zip's "Fanart"
 * (1920x1080) first, AniList's banner (1900x400, flat: stretched twice in such a tile) after it, then the cover.
 * Flat banner strips keep AniList's banner and do not use this.
 */
export function backdropImageOf(anime: Backdropped, fanart?: Nullish<string>): string {
    return fanart || anime?.bannerImage || posterImageOf(anime?.coverImage)
}

/** How long a hero (discover spotlight, Home's discover card) waits for ani.zip's answer before it shows AniList's picture */
export const HERO_FANART_WAIT_MS = 600

/**
 * The anime a hero asks ani.zip about: the one in view and the next (wrapping when the hero rotates), never more than
 * two, never one per list entry.
 */
export function heroFanartIds(ids: readonly number[], visible: number, wrap = false): number[] {
    if (!ids.length) return []
    const at = Math.min(Math.max(0, Math.round(visible) || 0), ids.length - 1)
    const next = at + 1 < ids.length ? at + 1 : wrap ? 0 : -1
    return [...new Set(next >= 0 ? [ids[at], ids[next]] : [ids[at]])]
}

/**
 * A hero's picture: ani.zip's Fanart once the answer carries it; the banner (else the cover) once the answer came without
 * one, failed or the wait ran out; null while it still waits (the card shows no picture rather than a banner that turns
 * into the Fanart a moment later).
 */
export function heroBackdropOf(anime: Backdropped, state: { fanart?: Nullish<string>, answered: boolean, waitedOut: boolean }): string | null {
    if (state.fanart) return state.fanart
    return state.answered || state.waitedOut ? backdropImageOf(anime) : null
}

type Kept = { id: number, uri: string } | null

/** The picture a hero keeps for an anime: the first one chosen stays (no switch banner → Fanart), a new anime starts over */
export function keptHeroBackdrop(kept: Kept, id: number, candidate: string | null): Kept {
    if (kept && kept.id === id) return kept
    return candidate === null ? null : { id, uri: candidate }
}

type Box = { width: number, height: number }

/** A box at least this high for its width is a tall hero: it shows the cover, whatever the box's size */
export const TALL_HERO_RATIO = 0.75

/** A hero box 3:4 or taller (Home's hero, the anime page's head on a phone) */
export const isTallHero = (box: Box) => box.width > 0 && box.height >= box.width * TALL_HERO_RATIO

/**
 * R6c: no hero enlarges a small picture. A tall hero shows the extraLarge cover's upper part (`top`): AniList's banner
 * (1900x400) would be blown up there 3-4 times and ani.zip's Fanart cropped to a narrow middle strip. A wide hero keeps
 * its picture (`backdrop`, from useHeroBackdrop or backdropImageOf): filling a box flatter than 3:4, the banner is
 * enlarged less than the 460 px wide cover would be (the two meet at about 0.87 high per wide), the Fanart least.
 */
export function heroPictureOf(anime: Backdropped, box: Box, backdrop: { uri: string, fanart: boolean }): { uri: string, top: boolean } {
    const cover = posterImageOf(anime?.coverImage)
    if (cover && isTallHero(box)) return { uri: cover, top: true }
    return { uri: backdrop.uri, top: !backdrop.fanart && !!cover && backdrop.uri === cover }
}

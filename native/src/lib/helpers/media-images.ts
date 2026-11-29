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

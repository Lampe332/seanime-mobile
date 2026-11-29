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

/*
 * The page head's title row (`.ps-header`), the same height on every tab (r16, Nick 10.11., on purpose unlike 2.0.32/2.0.33):
 * the row is as tall as the title's line (Heading, 28/32dp). The 48dp icon buttons beside it overhang the row by 8dp above
 * and below instead of making it 48dp tall, so My lists, Search, Manga and Extensions put title, facts line and first
 * control where Discover, Downloads and Settings have them (before: 8dp / 16dp lower, the head jumped between tabs). The
 * row only gets lower, never higher: nothing moves into the space above the head (page-top.ts stays as it is).
 */
export const HEADING_LINE_HEIGHT = 32
export const HEAD_ACTION_SIZE = 48

/** How far the head's buttons reach above and below the title's line. */
export const HEAD_ACTION_OVERHANG = (HEAD_ACTION_SIZE - HEADING_LINE_HEIGHT) / 2

/** On the view that holds the head's buttons. */
export const HEAD_ACTIONS_STYLE = { marginVertical: -HEAD_ACTION_OVERHANG }

/*
 * Part "headers" (4.6.0 package 8): Classic keeps each page's own head in the scroll view. New puts only the title (and its
 * facts line) in the scroll view, under a free row of HEAD_ACTION_SIZE, and floats the buttons over the page outside the
 * scroll view as single round glass buttons (avatar, actions, search): no glass bar across the top (Nick 04.12.).
 */
export type HeadSlots = { floating: boolean }

/** The one decision of the part: what a page head shows for its variant */
export function headSlots(variant: "classic" | "new"): HeadSlots {
    return { floating: variant === "new" }
}

/** The free row above a New title: the buttons (48) and the scroll edge's fade (24) before the title starts (Kritik 5) */
export const FLOATING_HEAD_ROW = HEAD_ACTION_SIZE + 24

/** Tablet: the floating buttons stand this far below the safe area, so title and Back are never cut (Kritik 30) */
export const TABLET_HEAD_GAP = 24

/**
 * The floating buttons' ground (iOS 27 head buttons, level A until a second shader layer is measured): glass on is a tinted
 * fill with a 1dp light rim (0.55 on its upper edge), a 1dp dark outer edge (0.22) and a soft shadow; glass off is the
 * raised surface with a hairline. Both stay legible over a bright cover and a dark page.
 */
export function floatingHeadGround(glass: boolean, light: boolean, raised: string) {
    if (!glass) return {
        backgroundColor: raised,
        boxShadow: `inset 0px 0px 0px 1px ${light ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)"}, 0px 4px 14px rgba(0,0,0,${light ? 0.14 : 0.32})`,
    }
    return {
        // level A has no blur: below ~0.85 titles scrolling under the buttons read through the icons (tablet check 04.12.);
        // iOS 27 glass (Kritik 7, as the bar): the tint a step cooler and lighter than the raised surface, a white film of .08
        // over the upper 30 %, a 1dp white rim .25 at the top fading to .15, a soft 0/8/24 shadow and no dark outer edge
        backgroundColor: light ? "rgba(255,255,255,0.86)" : "rgba(38,38,42,0.86)",
        experimental_backgroundImage: "linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0) 30%)",
        boxShadow: [
            "inset 0px 1px 0px 0px rgba(255,255,255,0.25)",
            "inset 0px 0px 0px 1px rgba(255,255,255,0.15)",
            `0px 8px 24px rgba(0,0,0,${light ? 0.12 : 0.3})`,
        ].join(", "),
    }
}

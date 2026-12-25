import { coverColumns, gridLayout } from "@/components/shared/cover-layout"

/*
 * 4.6.0 package 12c, part "downloads": the one decision of the Downloads tab. Classic keeps it as it is. New sets the
 * "Continue offline" pictures and the anime covers on glass tiles like Discover New, gives the section titles Discover
 * New's bolder size and turns the empty states into a glass panel with a mark in the accent.
 */
export type DownloadsLook = {
    /** the New look instead of Classic */
    fresh: boolean
    /** the section titles' classes; undefined keeps PhoneSection's own */
    titleClass: string | undefined
    /** the corner of the New empty panel in dp */
    emptyRadius: number
}

export function downloadsLook(variant: "classic" | "new"): DownloadsLook {
    if (variant !== "new") return { fresh: false, titleClass: undefined, emptyRadius: 16 }
    return { fresh: true, titleClass: "text-[22px] leading-[28px] font-bold", emptyRadius: 24 }
}

/** The anime covers of the Downloads tab: on the tablet (`rail`) My lists' grid (V3-4), on the phone 84dp cells of their own */
export function downloadsGrid(contentWidth: number, rail: boolean, zoom: number, factor = 1) {
    if (rail) return gridLayout(contentWidth, true, zoom, factor)
    const gap = 12
    const columns = coverColumns(contentWidth, 84 * zoom, gap, factor)
    return { columns, gap, rowGap: 16, width: contentWidth ? (contentWidth - gap * (columns - 1)) / columns : 0 }
}

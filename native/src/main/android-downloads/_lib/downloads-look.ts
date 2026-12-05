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

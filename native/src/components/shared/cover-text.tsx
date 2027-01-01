import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import React from "react"

/** A dark pill on the cover, so it reads on any picture. */
export const TABULAR = { fontVariant: ["tabular-nums" as const] }

/** Lets a title wrap after "×", "・" or "/" ("NARUTO×UT") instead of the word being cut anywhere when it does not fit */
export function breakableTitle(title: string) {
    return title.replace(/([×・/])(?=\S)/g, "$1​")
}

/**
 * A one-line meta ending in a year ("Summer 2024", "Special · 2019"): on a narrow card (four columns) the front shortens,
 * the year stays whole. The parent is a row.
 */
export function YearEndText({ text, fits, className, style }: { text: string, /** the line has room for it as it is: one text instead of two */ fits?: boolean, className?: string, style?: React.ComponentProps<typeof Text>["style"] }) {
    const match = /^(.*\S)\s+((?:19|20)\d{2})$/.exec(text)
    if (!match || fits) return <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink", className)} style={style}>{text}</Text>
    return <>
        <Text numberOfLines={1} textBreakStrategy="simple" className={cn("shrink", className)} style={style}>{match[1]}</Text>
        <Text numberOfLines={1} className={className} style={style}>{" " + match[2]}</Text>
    </>
}

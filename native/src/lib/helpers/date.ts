import type { FormatDistanceToNowOptions } from "date-fns"
import { differenceInCalendarDays } from "date-fns/differenceInCalendarDays"
import { formatDistance } from "date-fns/formatDistance"
import { formatDistanceToNow } from "date-fns/formatDistanceToNow"

export function formatDistanceToNowSafe(value: string, options: FormatDistanceToNowOptions | undefined = { addSuffix: true }) {
    try {
        return formatDistanceToNow(value, options)
    }
    catch (e) {
        return "N/A"
    }
}

export function normalizeDate(value: string) {
    try {
        let arr = value.split(/[\-\+ :T]/)
        let year = parseInt(arr[0])
        let month = parseInt(arr[1]) - 1
        let day = parseInt(arr[2])

        return new Date(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}T00:00:00`)
    }
    catch (e) {
        return new Date(value)
    }
}

const DAY_MS = 86_400_000

/**
 * "in 11 days" for an airing: from a day on it counts calendar days, so the number and the weekday next to it agree
 * (11.6 days ahead was "in 12 days" with the weekday of the 11th). Under a day the hours stay, over a month the months.
 */
export function formatAiringDistance(at: Date, options?: Pick<FormatDistanceToNowOptions, "locale">, now = new Date()): string {
    const days = differenceInCalendarDays(at, now)
    if (at.getTime() - now.getTime() < DAY_MS || days >= 30) return formatDistance(at, now, { addSuffix: true, ...options })
    return formatDistance(new Date(days * DAY_MS), new Date(0), { addSuffix: true, ...options })
}

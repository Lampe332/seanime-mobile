import type { Locale } from "date-fns"
import { differenceInCalendarDays } from "date-fns/differenceInCalendarDays"
import { formatDistance } from "date-fns/formatDistance"

const DAY = 86_400_000

/** Local midnight of the calendar day a text starts with; time and zone would move the day */
export function normalizeDate(value: string): Date {
    const [, year, month, day] = /^\s*(\d{4})[-+ :T](\d{1,2})[-+ :T](\d{1,2})(?!\d)/.exec(value)?.map(Number) ?? []
    const date = new Date(year, month - 1, day)
    // 31.02. would silently become a day in March
    return date.getMonth() === month - 1 ? date : new Date(NaN)
}

/**
 * "in 11 days". From one day on it counts calendar days, so the number fits the weekday shown next to it: 11.6 days
 * would otherwise read "in 12 days" beside the weekday of the eleventh.
 */
export function formatAiringDistance(at: Date, options?: { locale?: Locale }, now: Date = new Date()): string {
    const withSuffix = { ...options, addSuffix: true }
    const days = differenceInCalendarDays(at, now)
    if (at.getTime() - now.getTime() < DAY || days >= 30) return formatDistance(at, now, withSuffix)
    // counted in January, where no clock change makes a day shorter
    const start = new Date(2001, 0, 1)
    return formatDistance(new Date(start.getTime() + Math.max(days, 1) * DAY), start, withSuffix)
}

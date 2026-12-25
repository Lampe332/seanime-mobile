import { useToday } from "@/lib/use-clock"
import { addDays } from "date-fns/addDays"
import { parseISO } from "date-fns/parseISO"
import { ScheduleCalendar, ScheduleMonthCalendar } from "@/features/schedule/schedule-phone"
import { useGlobalScheduleItems } from "@/features/schedule/logic/use-global-schedule"
import React from "react"

/**
 * Home's "Schedule calendar" (home-screen.tsx AnimeScheduleCalendar / GlobalAnimeScheduleCalendar): with My AniList it is the
 * phone calendar itself, head included, as on Android 2.0.33; with All anime the month grid of AniList's episodes from two
 * weeks back to two weeks ahead.
 */
export function HomeScheduleCalendar({ global }: { global: boolean }) {
    return global ? <GlobalCalendar /> : <ScheduleCalendar />
}

function GlobalCalendar() {
    // the same all day, so the query keeps its key
    const today = useToday()
    const range = React.useMemo(() => ({ start: addDays(parseISO(today), -14), end: addDays(parseISO(today), 15) }), [today])
    const query = useGlobalScheduleItems(range.start, range.end, true)
    return <ScheduleMonthCalendar items={query.data} loading={query.isLoading} error={query.isError && !query.data} onRetry={() => void query.refetch()} />
}

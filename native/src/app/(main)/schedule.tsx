import { headSlots } from "@/components/shared/page-head"
import { useTr } from "@/lib/app-language"
import { usePart } from "@/lib/theme/use-ui-settings"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import { PhoneScreen } from "@/components/shared/phone-screen"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { PluginWebviewSlot } from "@/main/_features/plugin/plugin-webview"
import { ScheduleCalendar } from "@/main/schedule/_screens/schedule-phone"
import { useQueryClient } from "@tanstack/react-query"
import { useLocalSearchParams } from "expo-router"

// Schedule (web app/(main)/schedule/page.tsx → ScheduleCalendar → PhoneSchedule), at "/schedule"; Menu → Schedule.
// The phone column stays 42rem wide like the web page; the tablet uses its width for the day columns.
// Plugin pages above and below the calendar (2.17), as on the web page.
// "?source=all&at=…" (Discover's schedule line, old "/discover?type=schedule" links) shows "All anime" for that visit
// without saving it; `at` makes each open fresh.
// Pull to refresh loads the shown schedule again (my list's or AniList's whole one; read only).
export default function ScheduleScreen() {
    const { rail } = useTabletLayout()
    const t = useTr()
    const newHead = headSlots(usePart("headers")).floating
    const { source, at } = useLocalSearchParams<{ source?: string, at?: string }>()
    const initialSource = source === "all" || source === "list" ? source : undefined
    const queryClient = useQueryClient()
    const refresh = () => Promise.all([API_ENDPOINTS.ANIME_COLLECTION.GetAnimeCollectionSchedule.key, "schedule-global-day", "schedule-global-counts"]
        .map(key => queryClient.refetchQueries({ queryKey: [key], type: "active" })))
    return (
        <PhoneScreen className={rail ? undefined : "max-w-[672px]"} onRefresh={refresh}
            // part "headers" New: the large title with the floating Back like every page under a tab (Stresstest 1)
            title={newHead ? t("Schedule", "Sendeplan") : undefined}>
            <PluginWebviewSlot slot="schedule-screen-top" />
            <ScheduleCalendar key={at ?? "saved"} initialSource={initialSource} />
            <PluginWebviewSlot slot="schedule-screen-bottom" />
        </PhoneScreen>
    )
}

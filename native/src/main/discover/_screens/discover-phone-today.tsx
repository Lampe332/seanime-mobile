import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { useRouter } from "@/lib/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { useToday } from "@/lib/use-clock"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { cn } from "@/components/ui/core/styling"
import { chipInk } from "@/components/shared/card-look"
import { scheduleAllAnimeHref, todayEpisodesLabel } from "@/main/discover/_lib/discover-phone"
import { useGlobalScheduleDay } from "@/main/schedule/_lib/use-global-schedule"
import { parseISO } from "date-fns/parseISO"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import React from "react"
import { Pressable, View } from "react-native"

/**
 * Discover's line to the schedule (4.6.0, in place of the Schedule tab): how many episodes of all anime air today, and the
 * way to the schedule, which opens on "All anime". The count is the schedule's own day query, so the schedule shows today
 * at once; while it loads or after an error the line only offers the schedule.
 */
/** fresh: the New look (part "discover"): a glass tile, today's date filled in the accent, the way there quiet */
export function DiscoverTodayLine({ fresh = false }: { fresh?: boolean }) {
    const t = useTr()
    const router = useRouter()
    const colors = useThemeColors()
    const glass = useGlassParts()
    const date = useToday()
    const today = parseISO(date)
    const day = useGlobalScheduleDay(date, true)
    const label = todayEpisodesLabel(t, day.data?.length)
    const open = t("Open schedule", "Sendeplan öffnen")
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label ? `${label}, ${open}` : open}
            onPress={() => router.push(scheduleAllAnimeHref(Date.now()))}
            className={fresh ? cn("min-h-16 flex-row items-center gap-3.5 rounded-[22px] py-2.5 pl-2.5 pr-4 active:opacity-80", !glass && "bg-sm-surface-raised")
                : "min-h-14 flex-row items-center gap-3 rounded-surface bg-sm-surface-raised py-2 pl-2 pr-3 active:bg-sm-surface-control"}
            style={fresh ? glass?.carrier : undefined}>
            {/* a calendar leaf with today's date, in the accent as today is in the schedule */}
            {/* #34: the accent itself (brand 500, one gold in light and dark) with the ink that contrasts with it */}
            {fresh ? <View className="h-11 w-11 items-center justify-center rounded-full bg-brand-500">
                <Text className="text-[17px] font-bold" style={{ fontVariant: ["tabular-nums"], color: chipInk(colors.brand500) }}>{today.getDate()}</Text>
            </View> : <View className="h-10 w-10 items-center justify-center overflow-hidden rounded-[10px] bg-sm-surface-control">
                <View className="absolute left-0 right-0 top-0 h-1 bg-sm-accent" />
                <Text className="pt-0.5 text-[17px] font-bold text-sm-accent">{today.getDate()}</Text>
            </View>}
            {/* the count over the way there, so neither is cut short on a narrow phone or in German */}
            <View className="min-w-0 flex-1">
                <Text className="text-[15px] font-semibold" numberOfLines={1}>{label ?? open}</Text>
                {!!label && <Text className={fresh ? "text-[13px] font-medium text-sm-text-muted" : "text-[13px] font-semibold text-sm-accent"} numberOfLines={1}>{open}</Text>}
            </View>
            <ChevronRight size={18} color={colors.smTextSubtle} />
        </Pressable>
    )
}

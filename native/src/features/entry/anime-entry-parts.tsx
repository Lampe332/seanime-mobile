import type { AnimeEntry } from "@/api/types"
import { useAnimeFilesAction, useAnimeSilenced, useToggleAnimeSilenced } from "@/api/hooks/anime-entries.hooks"
import { cn } from "@/components/ui/core/styling"
import { formatAiringDistance } from "@/lib/helpers/date"
import { Muted, Text } from "@/components/ui/text/text"
import { useAppLanguage, useTr } from "@/lib/language/app-language"
import { dateFnsLocale } from "@/lib/i18n/format"
import { useNakamaStatus } from "@/features/nakama/nakama-manager"
import { isCustomSource } from "@/lib/server/utils"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { useMediaServerMapping, useMediaServerStatus } from "@/api/hooks/mediaserver.hooks"
import { entryTitle } from "@/features/entry/entry-actions/anime-entry-phone-menu"
import { MediaServerMatchSheet } from "@/features/entry/entry-actions/media-server-match-sheet"
import { subjectOfMapping } from "@/features/entry/logic/media-server-match"
import { addSeconds } from "date-fns/addSeconds"
import { format } from "date-fns/format"
import BadgeCheck from "lucide-react-native/icons/badge-check"
import Bell from "lucide-react-native/icons/bell"
import BellOff from "lucide-react-native/icons/bell-off"
import CalendarDays from "lucide-react-native/icons/calendar-days"
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical"
import Info from "lucide-react-native/icons/info"
import LockOpen from "lucide-react-native/icons/lock-open"
import Server from "lucide-react-native/icons/server"
import Share2 from "lucide-react-native/icons/share-2"
import React from "react"
import { ActivityIndicator, Pressable, View } from "react-native"

/** The anime comes from the Nakama host's library */
export function SharedByChip() {
    const colors = useThemeColors()
    const t = useTr()
    const host = useNakamaStatus()?.hostConnectionStatus?.username
    return (
        <View accessibilityLabel={`${t("Shared by", "Geteilt von")} ${host ?? ""}`.trim()}
            className="min-h-12 flex-row items-center gap-2 rounded-full bg-sm-accent-softer pl-3.5 pr-4">
            <Share2 size={20} color={colors.smAccent} />
            <Text numberOfLines={1} className="text-sm font-semibold">{t("Shared by", "Geteilt von")} {host}</Text>
        </View>
    )
}

/** The same chip for an anime of the media server: "From <server>"; tapping it opens "Change match" (as More does) */
export function FromServerChip({ entry }: { entry: AnimeEntry }) {
    const colors = useThemeColors()
    const t = useTr()
    const server = useMediaServerStatus().data?.serverName || t("media server", "Medienserver")
    const label = t("From {server}", "Von {server}").replace("{server}", server)
    const { data: serverMatch } = useMediaServerMapping(entry.mediaId)
    const [matchOpen, setMatchOpen] = React.useState(false)
    const chip = <>
        <Server size={20} color={colors.smAccent} />
        <Text numberOfLines={1} className="text-sm font-semibold">{label}</Text>
    </>
    if (!serverMatch) return (
        <View accessibilityLabel={label} className="min-h-12 flex-row items-center gap-2 rounded-full bg-sm-accent-softer pl-3.5 pr-4">{chip}</View>
    )
    return <>
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={t("Change match", "Zuordnung ändern")} onPress={() => setMatchOpen(true)}
            className="min-h-12 flex-row items-center gap-2 rounded-full bg-sm-accent-softer pl-3.5 pr-4 active:bg-sm-accent-soft">{chip}</Pressable>
        <MediaServerMatchSheet subject={subjectOfMapping(serverMatch, entryTitle(entry))} open={matchOpen} onOpenChange={setMatchOpen}
            cover={entry.media?.coverImage?.medium || entry.media?.coverImage?.large} />
    </>
}

export function MoreButton({ tablet, floating, onPress }: { tablet: boolean, floating?: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return <Pressable accessibilityRole="button" accessibilityLabel={t("More for this anime", "Mehr zu diesem Anime")} onPress={onPress}
        className={cn("h-12 flex-row items-center justify-center gap-2 rounded-full active:bg-sm-accent-soft", floating ? "" : "bg-sm-surface-raised", tablet ? "pl-3.5 pr-[18px]" : "w-12")}>
        <EllipsisVertical size={tablet ? 18 : 22} color={tablet || floating ? colors.smText : colors.smTextMuted} />
        {tablet && <Text className="text-sm font-semibold">{t("More", "Mehr")}</Text>}
    </Pressable>
}

/** Notifications for new episodes of this anime on or off */
export function SilenceToggle({ mediaId }: { mediaId: number }) {
    const colors = useThemeColors()
    const t = useTr()
    const { isSilenced, isLoading } = useAnimeSilenced(mediaId)
    const { mutate, isPending } = useToggleAnimeSilenced()
    return <Pressable accessibilityRole="button" accessibilityLabel={isSilenced ? t("Unmute notifications", "Benachrichtigungen einschalten") : t("Mute notifications", "Benachrichtigungen stummschalten")}
        disabled={isLoading || isPending} onPress={() => mutate({ mediaId })}
        className="h-12 w-12 items-center justify-center rounded-full bg-sm-surface-raised active:bg-sm-surface-control">
        {isLoading || isPending ? <ActivityIndicator size="small" color={colors.smTextMuted} /> : isSilenced ? <BellOff size={20} color={colors.smWarning} /> : <Bell size={20} color={colors.smTextMuted} />}
    </Pressable>
}

/** Lock or unlock all of this anime's files */
export function LockFilesToggle({ mediaId, allFilesLocked }: { mediaId: number, allFilesLocked: boolean }) {
    const colors = useThemeColors()
    const t = useTr()
    const { mutate, isPending } = useAnimeFilesAction(mediaId)
    const [locked, setLocked] = React.useState(allFilesLocked)
    const [stored, setStored] = React.useState(allFilesLocked)
    if (stored !== allFilesLocked) {
        setStored(allFilesLocked)
        setLocked(allFilesLocked)
    }
    return <Pressable accessibilityRole="button" accessibilityLabel={locked ? t("Unlock all files", "Alle Dateien entsperren") : t("Lock all files", "Alle Dateien sperren")}
        disabled={isPending} onPress={() => {
            // shown at once; a failed toggle puts the icon back (the error toast comes from the request)
            const before = locked
            setLocked(!before)
            mutate({ mediaId, action: "toggle-lock" }, { onError: () => setLocked(before) })
        }}
        className="h-12 w-12 items-center justify-center rounded-full bg-sm-surface-raised active:bg-sm-surface-control">
        {isPending ? <ActivityIndicator size="small" color={colors.smTextMuted} /> : locked ? <BadgeCheck size={20} color={colors.smSuccess} /> : <LockOpen size={20} color={colors.smWarning} />}
    </Pressable>
}

/** "Episode 9 in 3 days · Friday" */
export function NextAiringEpisode({ entry, glass }: { entry: AnimeEntry, glass?: boolean }) {
    const language = useAppLanguage()
    const colors = useThemeColors()
    const t = useTr()
    const next = entry.media?.nextAiringEpisode
    if (!next) return null
    const locale = dateFnsLocale(language)
    // airingAt is the fixed moment; timeUntilAiring was only right when the entry was fetched
    const at = next.airingAt ? new Date(next.airingAt * 1000) : addSeconds(new Date(), next.timeUntilAiring || 0)
    // New: a calm pill on its own ground, legible over the banner's light part in light mode too
    if (glass) return <View className="flex-row flex-wrap items-center gap-2 self-start rounded-full bg-sm-surface-raised/95 px-4 py-2.5">
        <CalendarDays size={16} color={colors.smTextMuted} />
        <Text className="text-[15px] font-semibold text-sm-text">{t("Episode", "Folge")} {next.episode}</Text>
        <Text className="text-[15px] text-sm-text">{formatAiringDistance(at, locale)}</Text>
        <Text className="text-[15px] text-sm-text-muted">{format(at, "EEEE", locale)}</Text>
    </View>
    return <View className="flex-row flex-wrap items-center gap-2">
        <Text className="text-lg font-semibold">{t("Episode", "Folge")} {next.episode}</Text>
        <Text className="text-lg">{formatAiringDistance(at, locale)}</Text>
        <CalendarDays size={18} color={colors.smTextMuted} />
        <Text className="text-lg text-sm-text-muted">{format(at, "EEEE", locale)}</Text>
    </View>
}

export function EntryNotes({ entry }: { entry: AnimeEntry }) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    return <>
        {entry.downloadInfo?.hasInaccurateSchedule && <View>
            <Muted>{t("There is no exact schedule for this anime.", "Für diesen Anime gibt es keinen genauen Sendeplan.")}</Muted>
            <Muted>{t("Look online for the exact air dates.", "Die genauen Termine findest du im Internet.")}</Muted>
        </View>}
        {(!entry.anidbId || entry.anidbId === 0) && !isCustomSource(entry.mediaId) && entry.media?.status !== "NOT_YET_RELEASED" &&
            <View className="flex-row items-center gap-1 opacity-50">
                <Info size={14} color={light ? colors.smText : "#e5e7eb"} />
                <Text className={cn("text-sm", light ? "text-sm-text" : "text-[#e5e7eb]")}>{t("There are no episode details for this anime.", "Für diesen Anime gibt es keine Angaben zu den Folgen.")}</Text>
            </View>}
    </>
}

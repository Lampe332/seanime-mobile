// geschrieben nach: Mihon/Kotatsu Verlauf-Seite (zuletzt gesehen/gelesen nach Tag, Eintrag entfernen, alles löschen) und dem Stil von scan-summaries-phone.tsx (Zeilen mit Cover)

import { useClearWatchPositions, useHistoryMedia, useIncognito, useForgetWatchPosition } from "@/api/hooks/app-switches.hooks"
import { useWatchPositions } from "@/api/hooks/continuity.hooks"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { useOfflineAware } from "@/hooks/use-offline-aware"
import { LoadingRows, Notice, TextAction } from "@/components/shared/phone-kit"
import { PhoneScreen } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { Text } from "@/components/ui/text/text"
import { appLanguageAtom, plural, type Translate, useTr } from "@/lib/language/app-language"
import { useRouter } from "@/lib/nav/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { useClock } from "@/lib/helpers/use-clock"
import { usePlayNext } from "@/state/playback.atoms"
import { mangaResumeLocationsAtom } from "@/features/manga/logic/manga-chapter-reader.atoms"
import { ConfirmSheet } from "@/features/settings/settings-confirm"
import { Image } from "expo-image"
import { useAtom, useAtomValue } from "jotai"
import HatGlasses from "lucide-react-native/icons/hat-glasses"
import X from "lucide-react-native/icons/x"
import React from "react"
import { Pressable, View } from "react-native"
import { type HistoryEntry, type HistoryMedia, animeHistory, entryLine, groupByDay, historyCover, historyEntries, historyTitle, mangaHistory, timeOfDay, titledEntries, withoutManga } from "./logic/history"

/**
 * History (Menu › History): what was watched and read last, by day. A tap goes on (anime: plays the next episode on its
 * page, manga: its page with "Continue reading"); × or a long press takes an entry out, "Clear history" all of them.
 * Only the app's own history changes, never AniList.
 */
export function HistoryPhone() {
    const colors = useThemeColors()
    const offlineAware = useOfflineAware()
    const t = useTr()
    const language = useAtomValue(appLanguageAtom)
    const router = useRouter()
    const { setPlayNext } = usePlayNext()
    const incognito = useIncognito()
    const { data: watchHistory, isLoading, isError, refetch: refetchHistory } = useWatchPositions()
    const [locations, setLocations] = useAtom(mangaResumeLocationsAtom)
    const entries = React.useMemo(() => historyEntries(animeHistory(watchHistory), mangaHistory(locations)), [watchHistory, locations])
    const ids = React.useMemo(() => [...new Set(entries.map(entry => entry.mediaId))].sort((a, b) => a - b), [entries])
    const { data, isFetched: mediaLoaded, refetch: refetchMedia } = useHistoryMedia(ids)
    const media = data as Record<string, HistoryMedia> | undefined
    // an entry shows with its title and cover from the core's kept copy; one without (never seen, offline) waits
    const { shown, hidden } = React.useMemo(() => titledEntries(entries, media, mediaLoaded), [entries, media, mediaLoaded])
    // pull to refresh: the watch history and the titles again (read only); manga places live on this device
    const refresh = () => Promise.all([refetchHistory(), ids.length > 0 ? refetchMedia() : null])
    // for "Today": moves on with the day, not on every render
    const now = useClock()
    // the page is one scroll view: a long history mounts in steps
    const [limit, setLimit] = React.useState(PAGE_SIZE)
    const days = React.useMemo(() => groupByDay(shown.slice(0, limit), now, language), [shown, limit, now, language])
    const { mutate: removeAnime } = useForgetWatchPosition()
    const { mutate: clearAnime } = useClearWatchPositions()
    const [removing, setRemoving] = React.useState<HistoryEntry | null>(null)
    const [clearing, setClearing] = React.useState(false)

    const remove = (entry: HistoryEntry) => {
        if (entry.kind === "anime") removeAnime({ mediaId: entry.mediaId })
        else setLocations(prev => withoutManga(prev, entry.mediaId))
    }
    // setPlayNext is new on every render: read from a ref, so the rows keep one `open`
    const playNext = React.useRef(setPlayNext)
    React.useEffect(() => {
        playNext.current = setPlayNext
    })
    const open = React.useCallback((entry: HistoryEntry) => {
        if (entry.kind === "manga") router.push(`/manga/entry?id=${entry.mediaId}`)
        else playNext.current(entry.mediaId, () => router.push(`/entry?id=${entry.mediaId}`))
    }, [router])
    const titleOf = (entry: HistoryEntry) => historyTitle(media?.[String(entry.mediaId)])
        || (entry.kind === "anime" ? t("Anime", "Anime") : t("Manga", "Manga"))

    return (
        <PhoneScreen title={t("History", "Verlauf")} onRefresh={refresh}
            subtitle={shown.length ? plural(t, shown.length, ["1 title", "{0} titles"], ["1 Titel", "{0} Titel"]) : undefined}
            actions={entries.length ? <TextAction label={t("Clear history", "Verlauf löschen")} onPress={() => setClearing(true)} /> : undefined}>
            {incognito && (
                <View accessibilityRole="text" className="flex-row items-center gap-2 self-start rounded-full bg-sm-accent-soft px-3 py-1.5">
                    <HatGlasses size={15} color={colors.smAccent} />
                    <Text className="text-[13px] font-semibold text-sm-accent">{t("Incognito: nothing new is added", "Inkognito: nichts Neues wird gemerkt")}</Text>
                </View>
            )}
            {/* the watched episodes failed to load: said so, the chapters read on this device still show */}
            {isError && !watchHistory && <Notice text={offlineAware(["The watched episodes could not be loaded.", "Die gesehenen Folgen konnten nicht geladen werden."],
                ["No internet connection, so the episodes could not be loaded.", "Keine Internetverbindung, deshalb konnten die Folgen nicht geladen werden."])}>
                <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void refetchHistory()} />
            </Notice>}
            {isLoading || (entries.length > 0 && !media && !mediaLoaded) ? <LoadingRows label={t("Loading history", "Verlauf wird geladen")} count={4} />
                : !shown.length && hidden > 0 ? (
                    <PhoneEmpty title={t("Titles not loaded", "Titel nicht geladen")}
                        text={t("Your history has entries, but their titles could not be loaded. Pull down to try again when you're online.", "Dein Verlauf hat Einträge, aber ihre Titel konnten nicht geladen werden. Zieh nach unten, sobald du online bist, um es erneut zu versuchen.")} />
                ) : !shown.length ? isError && !watchHistory ? null : (
                    <PhoneEmpty title={t("No history yet", "Noch kein Verlauf")}
                        text={t("Episodes you watch and chapters you read show up here.", "Folgen, die du schaust, und Kapitel, die du liest, erscheinen hier.")} />
                ) : days.map(day => (
                    <View key={day.key} className="gap-2">
                        <Text accessibilityRole="header" className="px-1 text-[13px] font-semibold tracking-[0.26px] text-sm-text-muted">{day.label}</Text>
                        <View className="gap-0.5 overflow-hidden rounded-surface">
                            {day.entries.map(entry => {
                                const title = titleOf(entry)
                                const line = entryLine(entry, language)
                                return <HistoryRow key={`${entry.kind}-${entry.mediaId}`} t={t} entry={entry} title={title} line={line}
                                    time={timeOfDay(entry.at, language)} cover={historyCover(media?.[String(entry.mediaId)])} onOpen={open} onRemove={setRemoving} />
                            })}
                        </View>
                    </View>
                ))}
            {shown.length > limit && <View className="items-center">
                <Button intent="secondary" onPress={() => setLimit(limit + PAGE_SIZE)}>{t("Load more", "Mehr laden")}</Button>
            </View>}
            {shown.length > 0 && hidden > 0 && <Text className="px-1 text-[13px] text-sm-text-muted">
                {plural(t, hidden, ["1 more title shows once its name loads. Pull down to try again.", "{0} more titles show once their names load. Pull down to try again."],
                    ["1 weiterer Titel erscheint, sobald sein Name geladen ist. Zieh nach unten, um es erneut zu versuchen.", "{0} weitere Titel erscheinen, sobald ihre Namen geladen sind. Zieh nach unten, um es erneut zu versuchen."])}
            </Text>}
            <ConfirmSheet open={!!removing} onOpenChange={open => { if (!open) setRemoving(null) }}
                title={t("Remove from history?", "Aus dem Verlauf entfernen?")}
                text={removing ? t(`${titleOf(removing)} is removed from your history on this device. Your AniList doesn't change.`,
                    `${titleOf(removing)} wird aus dem Verlauf auf diesem Gerät entfernt. Auf AniList ändert sich nichts.`) : ""}
                action={t("Remove", "Entfernen")} danger onConfirm={() => { if (removing) remove(removing) }} />
            <ConfirmSheet open={clearing} onOpenChange={setClearing}
                title={t("Clear history?", "Verlauf löschen?")}
                text={t("All watched episodes and read chapters are removed from your history on this device. Titles on your list stay in Continue watching. Your AniList doesn't change.",
                    "Alle gesehenen Folgen und gelesenen Kapitel werden aus dem Verlauf auf diesem Gerät entfernt. Titel aus deiner Liste bleiben unter „Weiterschauen“. Auf AniList ändert sich nichts.")}
                action={t("Clear", "Löschen")} danger onConfirm={() => {
                    clearAnime()
                    setLocations({})
                }} />
        </PhoneScreen>
    )
}

/** One entry; memoized, so a removed entry or newly loaded titles do not draw every row again. */
const HistoryRow = React.memo(function HistoryRow({ t, entry, title, line, time, cover, onOpen, onRemove }: {
    t: Translate
    entry: HistoryEntry
    title: string
    line: string
    time: string
    cover: string
    onOpen: (entry: HistoryEntry) => void
    onRemove: (entry: HistoryEntry) => void
}) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button"
            accessibilityLabel={`${title}, ${line}, ${time}`}
            accessibilityHint={entry.kind === "anime" ? t("Continues watching", "Weiterschauen") : t("Opens the manga", "Öffnet den Manga")}
            accessibilityActions={[{ name: "remove", label: t("Remove from history", "Aus dem Verlauf entfernen") }]}
            onAccessibilityAction={() => onRemove(entry)}
            onPress={() => onOpen(entry)} onLongPress={() => onRemove(entry)} delayLongPress={350}
            className="min-h-[76px] flex-row items-center gap-3.5 bg-sm-surface-raised py-2.5 pl-2.5 pr-1 active:bg-sm-surface-control">
            <View className="h-[60px] w-11 overflow-hidden rounded-[6px] bg-sm-surface-control">
                {!!cover && <Image source={{ uri: cover }} style={COVER_STYLE} contentFit="cover" cachePolicy="memory-disk" recyclingKey={cover} />}
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
                <Text numberOfLines={2} className="font-semibold">{title}</Text>
                <Text numberOfLines={1} className="text-[13px] text-sm-text-muted">
                    {`${entry.kind === "anime" ? t("Anime", "Anime") : t("Manga", "Manga")} · ${line}`}
                </Text>
                <Text className="text-[13px] text-sm-text-subtle" style={TABULAR}>{time}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Remove from history", "Aus dem Verlauf entfernen")} hitSlop={6}
                onPress={() => onRemove(entry)} className="h-11 w-11 items-center justify-center rounded-full active:bg-sm-surface-control">
                <X size={18} color={colors.smTextSubtle} />
            </Pressable>
        </Pressable>
    )
})

const PAGE_SIZE = 60
const COVER_STYLE = { width: 44, height: 60 }
const TABULAR = { fontVariant: ["tabular-nums" as const] }

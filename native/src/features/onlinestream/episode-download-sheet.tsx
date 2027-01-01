import { useThemeColors } from "@/lib/theme/appearance"
import { RoundButton } from "@/components/shared/floating-head"
import type { AnilistAnime, OnlineEpisode } from "@/api/types"
import { useOfflineBatch, useOfflinePreview, useOfflineSnapshot } from "@/api/hooks/mobile-offline.hooks"
import { PickRow, RowGroup } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useDebounce } from "@/hooks/use-debounce"
import { plural, useAppLanguage, useTr } from "@/lib/language/app-language"
import { successFeedback } from "@/lib/device/feedback"
import { useRouter } from "@/lib/nav/navigation"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { askForDownloadNotices } from "@/features/android-downloads/logic/download-notifications"
import { activePreset, batchRequest, DOWNLOAD_HEIGHTS, downloadPresets, downloadWish, isHeightMissing, pickerEpisodeTitle, previewText, savedText, sheetQuality, storedEpisodes, wishedHeight } from "@/features/android-downloads/logic/offline-library"
import { ShowAllEpisodes } from "@/features/entry/episode-list/episode-pages"
import { useStagedCount } from "@/features/entry/logic/staged-count"
import { episodeWindow } from "@/features/onlinestream/logic/episode-window"
import { onlinestreamDownloadQualityAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import { Image } from "expo-image"
import { useAtom } from "jotai"
import Download from "lucide-react-native/icons/download"
import React from "react"
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { type DownloadLanguage, sameLanguage } from "@/features/onlinestream/logic/onlinestream-languages"
import { trackLanguageName } from "@/features/player/logic/track-names"

/*
 * "Download" on the online stream page (onlinestream-page.tsx): a button and a sheet
 * to save one episode, the season or the missing ones on the phone. Quick selections Season / From ep. N / This episode,
 * every episode as a check row, saved or queued ones are skipped (shown as "Saved"). Queued on the server
 * (POST /mobile-offline/batch), which resolves each source only once a slot is free and keeps running in the background.
 * Before that the sheet asks the source what it has (POST /mobile-offline/preview): the real quality and about the size.
 * Mounted by the online stream screen with the provider, server, quality and audio it plays with.
 */

/** The sentence under the qualities keeps the room of two lines, so nothing below it moves when the answer comes */
const MUTED_LINE = 19

/** What is no dub, by the anime's country; Japanese everywhere else */
const ORIGINAL_LANGUAGES: Record<string, string> = { CN: "zh", TW: "zh", KR: "ko" }

export function EpisodeDownloadButton({ media, episodes, provider, providerName, server: pageServer, quality, sureQuality, dubbed: pageDubbed, languages = [], heardLanguage, canSwitchAudio, progress, currentEpisode, compact }: {
    media: AnilistAnime
    episodes?: OnlineEpisode[]
    provider?: string | null
    /** the source's name as the page shows it */
    providerName?: string | null
    server?: string | null
    quality?: string | null
    /** What the current episode will be loaded in, when its source tells; `quality` is only the wish */
    sureQuality?: string | null
    dubbed: boolean
    /** The languages to choose from, where the source gives each one a server of its own */
    languages?: DownloadLanguage[]
    /** the language the page plays, marked until another one is picked */
    heardLanguage?: string | null
    /** the source has Sub and Dub */
    canSwitchAudio?: boolean
    /** the watched episodes: the next one is the one chosen at first */
    progress: number
    currentEpisode: number | null
    /** New anime page: a small round glass button with only the icon, the same sheet */
    compact?: boolean
}) {
    const colors = useThemeColors()
    const glass = useGlassParts()
    const t = useTr()
    const language = useAppLanguage()
    const { fontScale } = useWindowDimensions()
    const router = useRouter()
    const [open, setOpen] = React.useState(false)
    const [selected, setSelected] = React.useState<Set<number>>(new Set())
    const [picked, setPicked] = useAtom(onlinestreamDownloadQualityAtom)
    const wish = downloadWish(picked, quality ?? null)
    // the page plays on in its own language
    const [pickedLanguage, setPickedLanguage] = React.useState<string | null>(null)
    const spoken = languages.find(option => !!pickedLanguage && sameLanguage(option.language, pickedLanguage))
    const marked = spoken ?? languages.find(option => !!heardLanguage && sameLanguage(option.language, heardLanguage))
    const original = ORIGINAL_LANGUAGES[media.countryOfOrigin ?? ""] ?? "ja"
    const dubbedIn = (option: DownloadLanguage | undefined) => option && canSwitchAudio ? !sameLanguage(option.language, original) : pageDubbed
    const server = spoken?.server ?? pageServer
    const dubbed = dubbedIn(spoken)
    const [existing, setExisting] = React.useState<Set<number>>(new Set())
    const { data: snapshot } = useOfflineSnapshot()
    const { mutate: queue, isPending: busy } = useOfflineBatch()
    const all = React.useMemo(() => [...(episodes ?? [])].sort((a, b) => a.number - b.number), [episodes])
    const [showAll, setShowAll] = React.useState(false)
    const windowed = React.useMemo(() => episodeWindow(all, progress), [all, progress])
    // a long season's rows come in steps, not all in the tap's frame
    const rows = useStagedCount(all.length, { first: windowed.length + 6, step: 10, active: open && showAll, key: `${media.id}|${showAll}` })
    const listed = showAll ? all.slice(0, rows) : windowed
    const available = all.filter(episode => !existing.has(episode.number)).map(episode => episode.number)
    const presets = downloadPresets(available, currentEpisode)
    // the first picked episode stands for all; asked once the taps on the list are over
    const first = selected.size ? Math.min(...selected) : null
    const settledFirst = useDebounce(first, 400)
    const { data: preview, isPlaceholderData: otherQuality } = useOfflinePreview(open && provider && first !== null && first === settledFirst
        ? { mediaId: media.id, provider, server: server ?? "", quality: wish || "Auto", dubbed, episodeNumber: first }
        : null)
    const known = preview && !otherQuality ? previewText(preview, wish, selected.size, t, language) : null

    const show = () => {
        // what is saved or queued when the sheet opens; the server deduplicates submissions anyway
        const stored = storedEpisodes(snapshot?.items, media.id, dubbed)
        setExisting(stored)
        // one tap must not queue a whole season; "Select all" is one tap away
        const next = all.find(episode => episode.number > progress && !stored.has(episode.number))
        setSelected(new Set(next ? [next.number] : []))
        setShowAll(false)
        setOpen(true)
    }

    const speak = (option: DownloadLanguage) => {
        setPickedLanguage(option.language)
        // the same episode may be saved as Sub and still be wanted as Dub
        const stored = storedEpisodes(snapshot?.items, media.id, dubbedIn(option))
        setExisting(stored)
        setSelected(previous => new Set([...previous].filter(number => !stored.has(number))))
    }

    const submit = () => {
        if (!provider || !selected.size) return
        queue(batchRequest(media, all, selected, { provider, server: server ?? null, quality: wish, dubbed }), {
            onSuccess: added => {
                if (added) successFeedback()
                toast.success(added
                    ? (added === 1 ? t("1 episode queued", "1 Folge in der Warteschlange") : t(`${added} episodes queued`, `${added} Folgen in der Warteschlange`))
                    : t("All selected episodes are already queued or saved", "Alle gewählten Folgen sind schon in der Warteschlange oder gespeichert"),
                { action: { label: "Downloads", onClick: () => router.push("/android-downloads") } })
                setOpen(false)
                // "finished" / "failed" notices need the permission (Android 13+); asked when episodes are queued
                void askForDownloadNotices().catch(() => undefined)
            },
        })
    }

    const toggle = (number: number) => setSelected(previous => {
        const next = new Set(previous)
        if (next.has(number)) next.delete(number)
        else next.add(number)
        return next
    })
    const from = currentEpisode || 1
    const chips = [
        { id: "season", label: t("Select all", "Alle auswählen"), numbers: presets.season },
        { id: "from", label: t(`From ep. ${from}`, `Ab Folge ${from}`), numbers: presets.from },
        ...(currentEpisode !== null ? [{ id: "this", label: t("This episode", "Diese Folge"), numbers: presets.this }] : []),
    ]
    const active = activePreset(selected, chips)
    const cover =media.coverImage?.large || media.coverImage?.medium

    return <>
        {/* a raised 48dp block with --sm-radius-sm, 1rem to the sides, .875rem semibold;
            the UI Button's icon is 1em (14dp) */}
        {/* with glass the button takes the Sub/Dub track's height and its glass, so the row reads as one */}
        {compact ? <RoundButton size={48} disabled={!provider || !all.length} onPress={show} label={t("Download season or episodes", "Staffel oder Folgen herunterladen")}>
            <Download size={19} color={colors.smText} />
        </RoundButton> : <Button intent="secondary" disabled={!provider || !all.length} onPress={show} leftIcon={<Download size={14} color={colors.smText} />}
            wrapperClassName={glass ? "self-stretch" : "self-center"} style={glass?.track}
            className={cn("rounded-[0.75rem] bg-sm-surface-raised px-4 active:bg-sm-surface-control", glass && "flex-1")} labelClassName="text-sm"
            accessibilityLabel={t("Download season or episodes", "Staffel oder Folgen herunterladen")}>
            {t("Download", "Download")}
        </Button>}
        <Sheet compact title={t("Download episodes", "Folgen herunterladen")} open={open} onOpenChange={setOpen}
            footer={<Button wrapperClassName="flex-1" disabled={!selected.size || busy} loading={busy} onPress={submit}>
                {busy ? t("Queuing…", "Wird hinzugefügt …")
                    : (selected.size === 1 ? t("Download 1 episode", "1 Folge herunterladen") : t(`Download ${selected.size} episodes`, `${selected.size} Folgen herunterladen`))}
            </Button>}>
            <View className="gap-4">
                <View className="flex-row items-center gap-3">
                    {!!cover && <Image source={cover} contentFit="cover" style={{ width: 48, height: 68, borderRadius: 8 }} accessibilityIgnoresInvertColors />}
                    <View className="min-w-0 flex-1 gap-0.5">
                        <Text numberOfLines={2} className="text-[15px] font-semibold">{media.title?.userPreferred || media.title?.romaji}</Text>
                        <Muted className="text-[13px]">{[plural(t, all.length, ["1 episode", "{0} episodes"], ["1 Folge", "{0} Folgen"]), (marked && trackLanguageName(marked.language, t)) || (dubbed ? "Dub" : t("Original audio", "Originalton")), providerName ?? provider, known && preview ? preview.quality : sheetQuality(selected, currentEpisode, !spoken && wish === (quality ?? null) ? sureQuality ?? null : null, wish, t)].filter(Boolean).join(" · ")}</Muted>
                    </View>
                </View>
                {languages.length > 1 && <View className="gap-2">
                    <Text className="text-[15px] font-semibold">{t("Language", "Sprache")}</Text>
                    {/* a source may have twenty of them: one row to swipe, the episodes stay in sight */}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={t("Language", "Sprache")}>
                        {languages.map(option => <ChoiceChip key={option.language} label={trackLanguageName(option.language, t) || option.server} checked={option === marked} disabled={busy} onPress={() => speak(option)} />)}
                    </ScrollView>
                </View>}
                <View className="gap-2">
                    <Text className="text-[15px] font-semibold">{t("Quality", "Qualität")}</Text>
                    <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("Quality", "Qualität")}>
                        {DOWNLOAD_HEIGHTS.map(height => <ChoiceChip key={height} label={`${height}p`} checked={height === wishedHeight(wish)} disabled={busy} onPress={() => setPicked(`${height}p`)}
                            hint={isHeightMissing(height, preview) ? t("Not available from this source", "Bei dieser Quelle nicht verfügbar") : undefined} />)}
                    </View>
                    <Muted accessibilityLiveRegion="polite" className="text-[13px]" style={{ minHeight: 2 * MUTED_LINE * fontScale }}>{known ?? t("If the source doesn't have this quality, the nearest available one is loaded.", "Gibt es die Qualität bei der Quelle nicht, wird die nächstliegende verfügbare geladen.")}</Muted>
                </View>
                <View className="flex-row flex-wrap gap-2" accessibilityLabel={t("Quick selection", "Schnellauswahl")}>
                    {chips.map(chip => {
                        const on = chip.id === active
                        return <Pressable key={chip.id} accessibilityRole="togglebutton" accessibilityState={{ checked: on, disabled: busy || !chip.numbers.length }}
                            disabled={busy || !chip.numbers.length} onPress={() => setSelected(new Set(chip.numbers))}
                            className={cn("min-h-12 justify-center rounded-full px-4", on ? "bg-sm-accent-soft" : "bg-sm-surface-raised active:bg-sm-surface-control", !chip.numbers.length && "opacity-45")}>
                            <Text className={cn("text-sm", on ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}>{chip.label}</Text>
                        </Pressable>
                    })}
                </View>
                <View className="flex-row items-center justify-between">
                    <Text className="text-[15px] font-semibold">{t("Episodes", "Folgen")}</Text>
                    <Button intent="text" disabled={busy || !selected.size} onPress={() => setSelected(new Set())}>{t("Clear selection", "Auswahl aufheben")}</Button>
                </View>
                <RowGroup>
                    {listed.map(episode => <EpisodePickRow key={episode.number} mediaId={media.id} episode={episode} progress={progress}
                        saved={existing.has(episode.number) ? savedText(snapshot?.items, media.id, episode.number, dubbed, t) : ""} checked={selected.has(episode.number)} onPress={() => toggle(episode.number)} />)}
                </RowGroup>
                {!showAll && windowed.length < all.length && <ShowAllEpisodes count={all.length} onPress={() => setShowAll(true)} />}
                <Muted accessibilityLiveRegion="polite" className="text-[13px]">
                    {selected.size} {t("selected", "ausgewählt")} · {t("Saved episodes are skipped. The queue keeps running in the background.", "Gespeicherte Folgen werden übersprungen. Die Warteschlange läuft im Hintergrund weiter.")}
                </Muted>
            </View>
        </Sheet>
    </>
}

/** One of several to choose from: a language or a quality. `hint` = it is there to pick, but the source lacks it */
function ChoiceChip({ label, checked, disabled, hint, onPress }: { label: string, checked: boolean, disabled: boolean, hint?: string, onPress: () => void }) {
    return <Pressable accessibilityRole="radio" accessibilityState={{ checked, disabled }} accessibilityHint={hint} disabled={disabled} onPress={onPress}
        className={cn("min-h-12 justify-center rounded-full px-4", checked ? "bg-sm-accent-soft" : "bg-sm-surface-raised active:bg-sm-surface-control", hint && "opacity-60")}>
        <Text className={cn("text-sm", checked ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}>{label}</Text>
    </Pressable>
}

/** One episode to pick. Its title follows the spoiler setting, by the episode list's own rule. */
function EpisodePickRow({ mediaId, episode, progress, saved, checked, onPress }: {
    mediaId: number
    episode: OnlineEpisode
    progress: number
    /** "Saved" and the like; "": it is not */
    saved: string
    checked: boolean
    onPress: () => void
}) {
    const t = useTr()
    const spoiler = useEpisodeSpoilerState(useThemeSettings(), { mediaId, episodeNumber: episode.number, watchedProgress: progress })
    const title = pickerEpisodeTitle(episode, spoiler.blurTitle, t).replaceAll("`", "'")
    if (!saved) return <PickRow checked={checked} onPress={onPress} label={`${episode.number} · ${title}`} />
    return <View className="min-h-[52px] flex-row items-center gap-3.5 bg-sm-surface-raised px-4 py-2.5 opacity-70">
        <Text className="w-[22px] text-center text-sm text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>{episode.number}</Text>
        <Text numberOfLines={1} className="min-w-0 flex-1 text-[15px] text-sm-text-muted">{title}</Text>
        <Text className="text-[13px] text-sm-accent">{saved}</Text>
    </View>
}

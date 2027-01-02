import { useThemeColors } from "@/lib/theme/appearance"
import { RoundButton } from "@/components/shared/floating-head"
import type { AnilistAnime, OnlineEpisode } from "@/api/types"
import { useOfflineBatch, useOfflinePreview, useOfflineSnapshot } from "@/api/hooks/mobile-offline.hooks"
import { PickRow, RowGroup, TextAction } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { accentInput } from "@/lib/theme/tokens"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useDebounce } from "@/hooks/use-debounce"
import { useAppLanguage, useTr } from "@/lib/language/app-language"
import { successFeedback } from "@/lib/device/feedback"
import { useRouter } from "@/lib/nav/navigation"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { askForDownloadNotices } from "@/features/android-downloads/logic/download-notifications"
import { batchRequest, choiceNote, downloadLabel, downloadPresets, downloadStart, episodeRange, formatSize, loadableEpisodes, markedChoice, pickedBeside, pickerEpisodeTitle, qualityChoices, savedText, selectionName, spaceNote, storedEpisodes, typicalEpisode } from "@/features/android-downloads/logic/offline-library"
import { readFreeSpace } from "@/features/android-downloads/downloads-parts"
import { ShowAllEpisodes } from "@/features/entry/episode-list/episode-pages"
import { useStagedCount } from "@/features/entry/logic/staged-count"
import { EPISODE_WINDOW, episodeWindow } from "@/features/onlinestream/logic/episode-window"
import { onlinestreamDownloadQualityAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import { Image } from "expo-image"
import { useAtom } from "jotai"
import Download from "lucide-react-native/icons/download"
import React from "react"
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native"
import { type DownloadLanguage, sameLanguage } from "@/features/onlinestream/logic/onlinestream-languages"
import { trackLanguageName } from "@/features/player/logic/track-names"

/*
 * "Download" on the online stream page (onlinestream-page.tsx): a button and a sheet with three questions, all on one
 * screen: which episodes, in which language, in which quality. Answered from the start (the episode of the page, the
 * language that plays, the last quality), so one tap on the button is enough.
 *
 * The qualities are those the source really has, each with its size (POST /mobile-offline/preview), and the button says
 * how much a tap loads. With "Choose" a range can be typed or single episodes be picked.
 * Queued on the server (POST /mobile-offline/batch), which resolves each source only once a slot is free and keeps
 * running in the background. Mounted by the online stream screen with the provider, server, quality and audio it plays with.
 */

/** What is no dub, by the anime's country; Japanese everywhere else */
const ORIGINAL_LANGUAGES: Record<string, string> = { CN: "zh", TW: "zh", KR: "ko" }

export function EpisodeDownloadButton({ media, episodes, provider, providerName, server: pageServer, quality, dubbed: pageDubbed, languages = [], heardLanguage, canSwitchAudio, progress, currentEpisode, compact }: {
    media: AnilistAnime
    episodes?: OnlineEpisode[]
    provider?: string | null
    /** the source's name as the page shows it */
    providerName?: string | null
    server?: string | null
    quality?: string | null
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
    const router = useRouter()
    const [open, setOpen] = React.useState(false)
    // what was picked, in whichever language; `selected` is what of it is still to load in the chosen one
    const [wanted, setWanted] = React.useState<Set<number>>(new Set())
    const [picked, setPicked] = useAtom(onlinestreamDownloadQualityAtom)
    // "Choose" is open: the list and the two fields
    const [choosing, setChoosing] = React.useState(false)
    // a long show starts with the fields alone, so the quality stays in sight
    const [listing, setListing] = React.useState(false)
    const [from, setFrom] = React.useState("")
    const [to, setTo] = React.useState("")
    // the page plays on in its own language
    const [pickedLanguage, setPickedLanguage] = React.useState<string | null>(null)
    const spoken = languages.find(option => !!pickedLanguage && sameLanguage(option.language, pickedLanguage))
    const heard = spoken ?? languages.find(option => !!heardLanguage && sameLanguage(option.language, heardLanguage))
    const original = ORIGINAL_LANGUAGES[media.countryOfOrigin ?? ""] ?? "ja"
    const dubbedIn = (option: DownloadLanguage | undefined) => option && canSwitchAudio ? !sameLanguage(option.language, original) : pageDubbed
    const server = spoken?.server ?? pageServer
    const dubbed = dubbedIn(spoken)
    const [existing, setExisting] = React.useState<Set<number>>(new Set())
    const { data: snapshot } = useOfflineSnapshot()
    const { mutate: queue, isPending: busy } = useOfflineBatch()
    const all = React.useMemo(() => loadableEpisodes(episodes ?? []).sort((a, b) => a.number - b.number), [episodes])
    const [showAll, setShowAll] = React.useState(false)
    const long = all.length > EPISODE_WINDOW + 2
    // from the typed episode on, else from the next one to watch
    const typed = Number.parseInt(from, 10)
    const windowed = React.useMemo(() => episodeWindow(all, Number.isFinite(typed) ? typed - 1 : progress), [all, typed, progress])
    // a long season's rows come in steps, not all in the tap's frame
    const rows = useStagedCount(all.length, { first: windowed.length + 6, step: 10, active: open && choosing && showAll, key: `${media.id}|${showAll}` })
    const listed = showAll ? all.slice(0, rows) : windowed
    const availableBeside = (stored: Set<number>) => all.filter(episode => !stored.has(episode.number)).map(episode => episode.number)
    const available = availableBeside(existing)
    const start = downloadStart(available, currentEpisode, progress)
    const presets = downloadPresets(available, start)
    // in the list an episode that is there already just shows so; the chips always hold at least one
    const selected = pickedBeside(wanted, existing, choosing ? null : start)
    // one of the picked episodes stands for all; asked once the taps on the list are over
    const typical = typicalEpisode(selected)
    const settled = useDebounce(typical, 400)
    const { data: preview, isPending, isError } = useOfflinePreview(open && provider && typical !== null && typical === settled
        ? { mediaId: media.id, provider, server: server ?? "", dubbed, episodeNumber: typical }
        : null)
    const looking = typical !== null && isPending && !isError
    const choices = qualityChoices(preview)
    const marked = markedChoice(choices, picked ?? quality ?? null)
    const size = looking ? null : marked.bytes
    const noRoom = spaceNote(selected.size, size, open ? readFreeSpace() : null, t, language)
    const only = selected.size === 1 ? all.find(episode => selected.has(episode.number)) : undefined
    const spoiler = useEpisodeSpoilerState(useThemeSettings(), { mediaId: media.id, episodeNumber: only?.number ?? 0, watchedProgress: progress })
    const onlyTitle = only ? pickerEpisodeTitle(only, spoiler.blurTitle, t).replaceAll("`", "'") : ""

    const show = () => {
        // what is saved or queued when the sheet opens; the server deduplicates submissions anyway
        const stored = storedEpisodes(snapshot?.items, media.id, dubbed)
        setExisting(stored)
        // one tap must not queue a whole season; "All" is one tap away
        const first = downloadStart(availableBeside(stored), currentEpisode, progress)
        setWanted(new Set(first === null ? [] : [first]))
        setShowAll(false)
        setChoosing(false)
        setFrom("")
        setTo("")
        setOpen(true)
    }

    const speak = (option: DownloadLanguage) => {
        setPickedLanguage(option.language)
        // the same episode may be saved as Sub and still be wanted as Dub
        setExisting(storedEpisodes(snapshot?.items, media.id, dubbedIn(option)))
    }

    const submit = () => {
        if (!provider || !selected.size) return
        queue(batchRequest(media, all, selected, { provider, server: server ?? null, quality: marked.height ? `${marked.height}p` : null, dubbed }), {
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

    const toggle = (number: number) => setWanted(previous => {
        const next = new Set(previous)
        if (next.has(number)) next.delete(number)
        else next.add(number)
        return next
    })
    const take = (numbers: number[]) => {
        setChoosing(false)
        setWanted(new Set(numbers))
    }
    const choose = () => {
        // the one chosen in place of episodes that are there already is a choice of its own from here on
        if (!pickedBeside(wanted, existing, null).size) setWanted(selected)
        setListing(!long)
        setFrom("")
        setTo("")
        setChoosing(true)
    }
    const typeRange = (first: string, last: string) => {
        setFrom(first)
        setTo(last)
        setShowAll(false)
        // the whole range: what is there already in this language may be missing in the next
        setWanted(new Set(episodeRange(all.map(episode => episode.number), first, last, start ?? 1)))
    }
    const isOn = (numbers: number[]) => !choosing && numbers.length === selected.size && numbers.every(number => selected.has(number))
    const cover = media.coverImage?.large || media.coverImage?.medium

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
            footer={<View className="flex-1 gap-2">
                {/* only said: the queue stops by itself on a full phone and goes on when there is room again */}
                {!!noRoom && <Text accessibilityLiveRegion="polite" className="text-center text-[13px] text-sm-danger">{noRoom}</Text>}
                <Button className="py-2" labelLines={3} disabled={!selected.size || busy} loading={busy} onPress={submit}>
                    {busy ? t("Queuing…", "Wird hinzugefügt …") : downloadLabel(selected.size, size, t, language)}
                </Button>
            </View>}>
            <View className="gap-5">
                <View className="flex-row items-center gap-3">
                    {!!cover && <Image source={cover} contentFit="cover" style={{ width: 48, height: 68, borderRadius: 8 }} accessibilityIgnoresInvertColors />}
                    <View className="min-w-0 flex-1 gap-0.5">
                        <Muted numberOfLines={1} className="text-[13px]">{[media.title?.userPreferred || media.title?.romaji, providerName ?? provider].filter(Boolean).join(" · ")}</Muted>
                        <Text accessibilityLiveRegion="polite" className="text-[17px] font-semibold">{selectionName(selected, t)}</Text>
                        {!!onlyTitle && onlyTitle !== selectionName(selected, t) && <Muted numberOfLines={1} className="text-[13px]">{onlyTitle}</Muted>}
                    </View>
                </View>

                <Question title={t("Episodes", "Folgen")}>
                    <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("Episodes", "Folgen")}>
                        {start !== null && <ChoiceChip wide label={t(`Episode ${start}`, `Folge ${start}`)} checked={isOn(presets.one)} disabled={busy} onPress={() => take(presets.one)} />}
                        {presets.next.length > 0 && <ChoiceChip wide label={t(`Next ${presets.next.length}`, `Nächste ${presets.next.length}`)} checked={isOn(presets.next)} disabled={busy} onPress={() => take(presets.next)} />}
                        {presets.all.length > 0 && <ChoiceChip wide label={t(`All ${presets.all.length}`, `Alle ${presets.all.length}`)} checked={isOn(presets.all)} disabled={busy} onPress={() => take(all.map(episode => episode.number))} />}
                        {all.length > 1 && <ChoiceChip wide label={t("Choose", "Selbst wählen")} checked={choosing} disabled={busy} onPress={choose} />}
                    </View>
                    {choosing && <>
                        {long && <View className="flex-row gap-3">
                            <NumberField label={t("From episode", "Von Folge")} value={from} placeholder={String(start ?? 1)} onChange={value => typeRange(value, to)} />
                            <NumberField label={t("To episode", "Bis Folge")} value={to} placeholder={from || String(all.at(-1)?.number ?? "")} onChange={value => typeRange(from, value)} />
                        </View>}
                        {!listing ? <View className="-ml-2 self-start"><TextAction label={t("Pick single episodes", "Einzelne Folgen auswählen")} onPress={() => setListing(true)} /></View> : <RowGroup>
                            {listed.map(episode => <EpisodePickRow key={episode.number} mediaId={media.id} episode={episode} progress={progress}
                                saved={existing.has(episode.number) ? savedText(snapshot?.items, media.id, episode.number, dubbed, t) : ""} checked={selected.has(episode.number)} onPress={() => toggle(episode.number)} />)}
                        </RowGroup>}
                        {listing && !showAll && windowed.length < all.length && <ShowAllEpisodes count={all.length} onPress={() => setShowAll(true)} />}
                    </>}
                </Question>

                {languages.length > 1 && <Question title={t("Language", "Sprache")}>
                    {/* a source may have twenty of them: one row to swipe */}
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="radiogroup" accessibilityLabel={t("Language", "Sprache")}>
                        {languages.map(option => <ChoiceChip key={option.language} label={trackLanguageName(option.language, t) || option.server} checked={option === heard} disabled={busy} onPress={() => speak(option)} />)}
                    </ScrollView>
                </Question>}

                <Question title={t("Quality and size per episode", "Qualität und Größe pro Folge")}>
                    {/* the room of two rows, so that little moves when they come */}
                    {looking ? <View accessibilityRole="progressbar" className="min-h-[106px] flex-row items-center justify-center gap-3 rounded-surface-sm bg-sm-surface-raised px-4">
                        <ActivityIndicator size="small" color={colors.smTextMuted} />
                        <Muted className="text-[13px]">{t("Looking up qualities and sizes…", "Qualitäten und Größen werden ermittelt …")}</Muted>
                    </View> : <RowGroup>
                        {choices.map(choice => <PickRow key={choice.height} radio checked={choice === marked} onPress={() => setPicked(`${choice.height}p`)}
                            label={choice.height ? `${choice.height}p` : t("Best available", "Beste verfügbare")} note={choiceNote(choice, choices, dubbed, t)}
                            value={choice.bytes ? t(`about ${formatSize(choice.bytes, language)}`, `etwa ${formatSize(choice.bytes, language)}`) : preview ? t("Size unknown", "Größe unbekannt") : undefined} />)}
                    </RowGroup>}
                    {isError ? <Muted className="text-[13px]">{t("The source didn't say what it has. If it lacks a quality, the nearest one is loaded.", "Die Quelle hat nicht gesagt, was sie hat. Fehlt eine Qualität, wird die nächstliegende geladen.")}</Muted>
                        : selected.size > 1 && <Muted className="text-[13px]">{t("If an episode lacks this quality, the nearest one is loaded.", "Fehlt diese Qualität bei einer Folge, wird die nächstliegende geladen.")}</Muted>}
                </Question>
            </View>
        </Sheet>
    </>
}

function Question({ title, children }: { title: string, children: React.ReactNode }) {
    return <View className="gap-2.5">
        <Text accessibilityRole="header" className="text-[15px] font-semibold">{title}</Text>
        {children}
    </View>
}

/** One of several to choose from: a group of episodes (`wide`: two in a row) or a language */
function ChoiceChip({ label, checked, disabled, wide, onPress }: { label: string, checked: boolean, disabled: boolean, wide?: boolean, onPress: () => void }) {
    return <Pressable accessibilityRole="radio" accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress}
        className={cn("min-h-12 justify-center rounded-full px-4", wide && "min-w-[45%] flex-1 items-center", checked ? "bg-sm-accent-soft" : "bg-sm-surface-raised active:bg-sm-surface-control")}>
        <Text className={cn("text-sm", checked ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}>{label}</Text>
    </Pressable>
}

/** An episode's number to type: the way to episode 651 of 1180 without scrolling */
function NumberField({ label, value, placeholder, onChange }: { label: string, value: string, placeholder: string, onChange: (value: string) => void }) {
    const colors = useThemeColors()
    return <View className="min-w-0 flex-1 gap-1.5">
        <Muted className="text-[13px]">{label}</Muted>
        <TextInput {...accentInput} value={value} onChangeText={next => onChange(next.replace(/\D/g, ""))} placeholder={placeholder} placeholderTextColor={colors.smTextSubtle}
            accessibilityLabel={label} keyboardType="number-pad" returnKeyType="done" maxLength={5} selectTextOnFocus
            className="min-h-12 rounded-surface-sm bg-sm-surface-raised px-4 font-sans text-base text-sm-text" />
    </View>
}

/** One episode to pick. Its title follows the spoiler setting, by the episode list's own rule. */
function EpisodePickRow({ mediaId, episode, progress, saved, checked, onPress }: {
    mediaId: number
    episode: OnlineEpisode
    progress: number
    /** "Saved", or how its download stands; "": it is to pick */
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
        <Text className="max-w-[55%] text-right text-[13px] text-sm-accent">{saved}</Text>
    </View>
}

import { useAppSwitches, useSetAppSwitches } from "@/api/hooks/app-switches.hooks"
import { SelectRow } from "@/features/settings/settings-choice-rows"
import { useTorrentSources } from "@/api/hooks/extensions.hooks"
import { useOfflineSnapshot, useOfflineAction, useSaveOfflineSettings } from "@/api/hooks/mobile-offline.hooks"
import { offlineFailureText, offlineWaitingText } from "@/api/hooks/mobile-offline.helpers"
import { useTextZoom } from "@/components/shared/cover-sizes"
import { PhoneEmpty, PhoneSection } from "@/components/shared/phone-section"
import { cardSizeFactor } from "@/components/shared/cover-layout"
import { cardSizeAtom } from "@/lib/theme/card-size-setting"
import { Notice, RowGroup } from "@/components/shared/phone-kit"
import { PhoneScreen } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { cn } from "@/components/ui/core/styling"
import { Dialog } from "@/components/ui/sheet/sheet"
import { SwitchRow } from "@/components/ui/switch/switch"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Muted, Text } from "@/components/ui/text/text"
import { appLanguageAtom, plural, useAppLanguage, useTr } from "@/lib/language/app-language"
import { genreLabel } from "@/features/discover/logic/discover-phone"
import { formatAverageScore } from "@/lib/helpers/score"
import { useRouter } from "@/lib/nav/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { MANGA_FOLDER } from "@/api/client/core-offline"
import { OLD_MANGA_FOLDER } from "@/core"
import { useServerStatus } from "@/state/use-server-status"
import { Directory, Paths } from "expo-file-system"
import { useIsFocused } from "expo-router"
import { useAtomValue } from "jotai"
import ArrowLeft from "lucide-react-native/icons/arrow-left"
import Check from "lucide-react-native/icons/check"
import Pause from "lucide-react-native/icons/pause"
import Play from "lucide-react-native/icons/play"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Trash2 from "lucide-react-native/icons/trash"
import X from "lucide-react-native/icons/x"
import React from "react"
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native"
import {
    animeKey, audioLabel, canResume, clock, type DownloadFilter, filterGroups, folderBytes, formatSize, groupItems, isActive, isStarted, nextEpisode, offlineColumns, pendingMeta,
    type OfflineGroup, type OfflineItem, plainText, resumeAction, savedQuality, savedSummary, downloadPercent, showsProgress, startedItems, totalBytes, watchedShare,
} from "./logic/offline-library"
import { usePlayOffline } from "./logic/use-offline"
import { Artwork, DownloadsEmpty, PlayMark, ProgressLine } from "./downloads-parts"
import { downloadsGrid, type DownloadsLook, downloadsLook } from "@/features/android-downloads/logic/downloads-look"
import { newCoverRadius } from "@/components/shared/card-look"
import { usePart } from "@/lib/theme/use-ui-settings"
import ArrowDownToLine from "lucide-react-native/icons/arrow-down-to-line"
import { MangaDownloads, useNoMangaDownloads } from "./manga-downloads"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { readingColumn } from "@/lib/device/tablet-ui"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { TorrentDownloads } from "./torrent-downloads"

/*
 * The Downloads tab: episodes saved on the
 * phone by the Go server (backend/internal/mobileoffline), kept current by the "mobile-offline-updated" events.
 *   Overview: what loads (pause / resume / retry / remove), "Continue offline", the anime as cover cards (select and
 *   delete several), the "Wi-Fi only" switch and the storage.
 *   Anime (?anime=media-1): cover, facts, the next episode to play, the saved episodes (one column on phones, a grid
 *   from 600dp like OfflineActivity).
 *   Torrents (?kind=torrents): the app's torrent client (torrent-downloads.tsx).
 *   Manga (?kind=manga&manga=ID): chapters downloaded by the server (manga-downloads.tsx, 2.8).
 */

const PATH = "/android-downloads"
// below this the storage line warns (the Go server's minFree, manager.go); a download that fills the storage fails and waits for "Retry"
const MIN_FREE = 256 * 1024 ** 2

export function DownloadsPhone({ kind, animeKey: selectedKey, mangaId = 0 }: {
    kind: "anime" | "torrents" | "manga",
    animeKey: string | null,
    /** the manga opened in the Manga tab (?kind=manga&manga=ID), 0 = its overview */
    mangaId?: number,
}) {
    const colors = useThemeColors()
    const t = useTr()
    const { rail } = useTabletLayout()
    const router = useRouter()
    const focused = useIsFocused()
    // part "downloads": the tab's one switch point, handed down as a plain look
    const look = downloadsLook(usePart("downloads"))
    const { data: torrentProviders } = useTorrentSources()
    // Torrents get a tab once the app can find them (a torrent provider is installed) or one is already open
    const showTorrents = kind === "torrents" || !!torrentProviders?.length
    // Manga only with manga turned on in the settings, like the old page (or when a link opens it)
    const mangaEnabled = !!useServerStatus()?.settings?.library?.enableManga
    const showManga = kind === "manga" || mangaEnabled

    const { data: snapshot, isLoading, isError, refetch } = useOfflineSnapshot()
    const items = React.useMemo(() => snapshot?.items ?? [], [snapshot?.items])
    const groups = React.useMemo(() => groupItems(items), [items])
    const selected = selectedKey ? groups.find(group => group.key === selectedKey) : undefined

    const [selecting, setSelecting] = React.useState(false)
    const [picked, setPicked] = React.useState<Set<string>>(new Set())
    const [deletingAnime, setDeletingAnime] = React.useState<string[]>([])
    const [deleting, setDeleting] = React.useState<OfflineItem | null>(null)

    // Selection belongs to the anime overview; switching tab or opening an anime ends it
    const [selectionScope, setSelectionScope] = React.useState(`${kind}:${selectedKey}`)
    if (selectionScope !== `${kind}:${selectedKey}`) {
        setSelectionScope(`${kind}:${selectedKey}`)
        setSelecting(false)
        setPicked(new Set())
    }

    const endSelection = () => {
        setSelecting(false)
        setPicked(new Set())
    }
    // Android back: the dialogs close themselves; then the selection ends, then the anime goes back to the overview
    useCloseOnBack(focused && selecting, endSelection)
    useCloseOnBack(focused && !selecting && !!selectedKey, () => router.replace(PATH))
    // a manga (?kind=manga&manga=ID) goes back to the Manga tab's overview, not to the tab visited before
    useCloseOnBack(focused && kind === "manga" && mangaId > 0, () => router.replace(`${PATH}?kind=manga`))

    const { mutate: runAction } = useOfflineAction()
    const act = React.useCallback((item: OfflineItem, action: "pause" | "resume" | "retry" | "remove") => runAction({ id: item.id, action }), [runAction])
    const playOffline = usePlayOffline()

    const deleteAnime = (keys: string[]) => {
        groups.filter(group => keys.includes(group.key)).forEach(group => group.items.forEach(item => act(item, "remove")))
        setDeletingAnime([])
        endSelection()
        if (selectedKey && keys.includes(selectedKey)) router.replace(PATH)
    }

    const language = useAtomValue(appLanguageAtom)
    const size = React.useCallback((bytes: number) => formatSize(bytes, language), [language])

    const overview = kind === "manga" ? !mangaId : !selectedKey
    const noManga = useNoMangaDownloads(kind === "manga")
    // nothing saved yet: one plain line instead of "0 Anime · 0 episodes · 0 MB" (S22 15.11.); the Manga tab the same
    const saved = savedSummary(items)
    const facts = kind === "manga" && noManga ? t("No manga downloaded yet", "Noch keine Manga heruntergeladen")
        : kind === "anime" && snapshot
        ? saved.episodes === 0 ? t("No anime downloaded yet", "Noch keine Anime heruntergeladen")
            : `${t(`${saved.anime} anime`, `${saved.anime} Anime`)} · ${plural(t, saved.episodes, ["1 episode", "{0} episodes"], ["1 Folge", "{0} Folgen"])} · ${size(saved.bytes)}`
        : kind === "torrents" ? t("Saved to your library folder", "In deinem Bibliotheksordner gespeichert") : t("Saved on this device", "Auf diesem Gerät gespeichert")

    let body: React.ReactNode
    if (kind === "torrents") body = <TorrentDownloads active={focused} look={look} />
    else if (kind === "manga") body = <MangaDownloads selectedId={mangaId} look={look} />
    else if (isError && !snapshot) body = <Notice text={t("Downloads could not be loaded.", "Downloads konnten nicht geladen werden.")}>
        <Button intent="text" onPress={() => void refetch()}>{t("Try again", "Erneut versuchen")}</Button>
    </Notice>
    else if (isLoading || !snapshot) body = <View className="items-center py-12">
        <ActivityIndicator color={colors.smTextMuted} accessibilityLabel={t("Loading your downloads…", "Deine Downloads werden geladen …")} />
    </View>
    else if (selectedKey) body = selected
        ? <AnimeDetail group={selected} size={size} onBack={() => router.replace(PATH)} onAction={act} onPlay={playOffline}
            onDelete={setDeleting} onDeleteAll={() => setDeletingAnime([selected.key])} />
        : <View className="gap-4">
            <BackRow label={t("Back to anime overview", "Zur Anime-Übersicht")} onPress={() => router.replace(PATH)} />
            <PhoneEmpty title={t("No downloads are stored for this anime anymore.", "Für diesen Anime sind keine Downloads mehr gespeichert.")}>
                <Button intent="secondary" onPress={() => router.replace(PATH)}>{t("Back to anime overview", "Zur Anime-Übersicht")}</Button>
            </PhoneEmpty>
        </View>
    else body = <Overview look={look} items={items} groups={groups} waiting={snapshot.waiting} wifiOnly={snapshot.wifiOnly} size={size}
        selecting={selecting} picked={picked} setPicked={setPicked}
        onSelect={() => selecting ? endSelection() : setSelecting(true)} onDeletePicked={keys => setDeletingAnime(keys)}
        onOpen={key => router.push(`${PATH}?anime=${encodeURIComponent(key)}`)} onAction={act} onPlay={playOffline} onRemove={setDeleting}
        onSearch={() => router.push("/search")} />

    const deletingGroups = groups.filter(group => deletingAnime.includes(group.key))

    return <PhoneScreen title={overview ? t("Downloads", "Downloads") : undefined} subtitle={overview ? facts : undefined}>
        {/* on the tablet the tabs keep 26rem instead of the full width */}
        {/* the same 24dp under the facts line as every tab */}
        {overview && <Tabs className={cn(rail && "w-full max-w-[416px]")} value={kind} onValueChange={value => router.replace(value === "anime" ? PATH : `${PATH}?kind=${value}`)}
            items={[
                { value: "anime", label: t("Anime", "Anime") },
                ...(showManga ? [{ value: "manga", label: t("Manga", "Manga") }] : []),
                ...(showTorrents ? [{ value: "torrents", label: t("Torrents", "Torrents") }] : []),
            ]} />}
        {/* The lists use the tablet's whole width; only the settings rows and the empty note keep the reading width, so a switch stays near its label */}
        {body}

        <Dialog title={t("Delete anime from device?", "Anime vom Gerät löschen?")} open={deletingAnime.length > 0} onOpenChange={open => { if (!open) setDeletingAnime([]) }}
            description={t("All saved episodes and pending downloads of the selected anime will be removed.", "Alle gespeicherten Folgen und ausstehenden Downloads der gewählten Anime werden entfernt.")}
            footer={<>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => setDeletingAnime([])}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="danger" wrapperClassName="flex-1" onPress={() => deleteAnime(deletingAnime)}>{t("Delete anime", "Anime löschen")}</Button>
            </>}>
            <RowGroup>
                {deletingGroups.map(group => <View key={group.key} className="gap-0.5 bg-sm-surface-raised px-3.5 py-2.5">
                    <Text className="text-[15px] font-semibold">{group.items[0].title}</Text>
                    <Muted className="text-[13px]">{plural(t, group.items.length, ["1 episode", "{0} episodes"], ["1 Folge", "{0} Folgen"])} · {size(totalBytes(group.items))}</Muted>
                </View>)}
            </RowGroup>
        </Dialog>

        <Dialog title={t("Delete episode from device?", "Folge vom Gerät löschen?")} open={!!deleting} onOpenChange={open => { if (!open) setDeleting(null) }}
            description={deleting ? `${deleting.title ?? ""} · ${t(`Episode ${deleting.episode}`, `Folge ${deleting.episode}`)} · ${size(deleting.bytes)}` : undefined}
            footer={<>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => setDeleting(null)}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="danger" wrapperClassName="flex-1" onPress={() => { if (deleting) act(deleting, "remove"); setDeleting(null) }}>{t("Delete", "Löschen")}</Button>
            </>} />
    </PhoneScreen>
}

function BackRow({ label, onPress }: { label: string, onPress: () => void }) {
    const colors = useThemeColors()
    return <View className="-ml-2 min-h-14 flex-row items-center">
        <Button intent="icon" accessibilityLabel={label} onPress={onPress}><ArrowLeft size={22} color={colors.smText} /></Button>
    </View>
}

/** Pause, resume or retry of a download on its way. */
function ToggleButton({ item, onAction }: { item: OfflineItem, onAction: (item: OfflineItem, action: "pause" | "resume" | "retry") => void }) {
    const colors = useThemeColors()
    const t = useTr()
    const resume = canResume(item)
    return <Button intent="icon" onPress={() => onAction(item, resume ? resumeAction(item) : "pause")}
        accessibilityLabel={resume
            ? item.status === "failed" ? t(`Try episode ${item.episode} again`, `Folge ${item.episode} erneut versuchen`) : t(`Resume episode ${item.episode}`, `Folge ${item.episode} fortsetzen`)
            : t(`Pause episode ${item.episode}`, `Folge ${item.episode} pausieren`)}>
        {item.status === "failed" ? <RefreshCw size={20} color={colors.smTextMuted} /> : resume ? <Play size={20} color={colors.smTextMuted} /> : <Pause size={20} color={colors.smTextMuted} />}
    </Button>
}

function Overview({ look, items, groups, waiting, wifiOnly, size, selecting, picked, setPicked, onSelect, onDeletePicked, onOpen, onAction, onPlay, onRemove, onSearch }: {
    items: OfflineItem[]
    groups: OfflineGroup[]
    waiting: string
    wifiOnly: boolean
    size: (bytes: number) => string
    selecting: boolean
    picked: Set<string>
    setPicked: React.Dispatch<React.SetStateAction<Set<string>>>
    onSelect: () => void
    onDeletePicked: (keys: string[]) => void
    onOpen: (key: string) => void
    onAction: (item: OfflineItem, action: "pause" | "resume" | "retry" | "remove") => void
    onPlay: (item: OfflineItem) => void
    onRemove: (item: OfflineItem) => void
    onSearch: () => void
    look: DownloadsLook
}) {
    const colors = useThemeColors()
    const t = useTr()
    const language = useAppLanguage()
    const zoom = useTextZoom()
    const glass = useGlassParts()
    const { rail } = useTabletLayout()
    const cardSize = cardSizeFactor(useAtomValue(cardSizeAtom))
    const [width, setWidth] = React.useState(0)
    const [filter, setFilter] = React.useState<DownloadFilter>("all")
    const active = items.filter(isActive)
    // once nothing is pending the chips disappear; the filter does not jump back to "Active" when the next one starts
    const view: DownloadFilter = active.length ? filter : "all"
    const filtered = filterGroups(groups, view)
    const started = startedItems(items)
    // anime deleted elsewhere drop out of the selection
    const chosen = [...picked].filter(key => groups.some(group => group.key === key))
    const counts = { all: groups.length, ready: filterGroups(groups, "ready").length, active: filterGroups(groups, "active").length }
    const waitingText = offlineWaitingText(waiting, t)
    // Covers of at least 84dp × text zoom × card size (settings → Appearance), 12dp apart (3 columns normally, 2 at 200 %);
    // the tablet's are My lists'
    const { gap, rowGap, width: cardWidth } = downloadsGrid(width, rail, zoom, cardSize)
    const toggle = (key: string) => setPicked(previous => {
        const next = new Set(previous)
        if (next.has(key)) next.delete(key)
        else next.add(key)
        return next
    })

    return <>
        {[
            { title: t("Downloading", "Wird heruntergeladen"), rows: active.filter(item => item.status !== "failed"), failed: false },
            { title: t("Failed", "Fehlgeschlagen"), rows: active.filter(item => item.status === "failed"), failed: true },
        ].map(({ title, rows, failed }) => rows.length > 0 && <PhoneSection key={title} title={title} count={rows.length} titleClassName={look.titleClass}
            note={failed ? undefined : waiting === "wifi" ? `${waitingText}. ${t("Episode downloads continue on Wi-Fi.", "Die Folgen werden im WLAN weiter heruntergeladen.")}` : waitingText || undefined}>
            <RowGroup>
                {rows.map(item => <View key={item.id} className="bg-sm-surface-raised"><View className="flex-row items-center pr-1">
                    <Pressable accessibilityRole="button" onPress={() => onOpen(animeKey(item))}
                        className="min-h-[72px] min-w-0 flex-1 flex-row items-center gap-3.5 px-3 py-2.5 active:bg-sm-surface-control">
                        <Artwork asset={item.episodeImageAsset || item.bannerAsset || item.coverAsset} url={item.episodeImageUrl || item.bannerUrl || item.coverUrl}
                            className="aspect-video w-24 rounded-lg" iconSize={20} />
                        <View className="min-w-0 flex-1 gap-0.5">
                            <Text numberOfLines={1} className="text-xs text-sm-text-subtle">{item.title}</Text>
                            <Text className="text-[15px] font-semibold">{t("Episode", "Folge")} {item.episode}</Text>
                            {showsProgress(item) && <ProgressLine value={downloadPercent(item)} label={t(`Episode ${item.episode} download`, `Download Folge ${item.episode}`)} />}
                            {item.status !== "downloading" && <Text className={cn("text-[13px]", item.status === "failed" ? "text-sm-danger" : "text-sm-text-muted")} style={{ fontVariant: ["tabular-nums"] }}>
                                {pendingMeta(item, t, language)}
                            </Text>}
                        </View>
                    </Pressable>
                    <ToggleButton item={item} onAction={onAction} />
                    <Button intent="icon" onPress={() => onRemove(item)} accessibilityLabel={t(`Remove episode ${item.episode}`, `Folge ${item.episode} entfernen`)}>
                        <X size={20} color={colors.smTextMuted} />
                    </Button>
                </View>
                {item.status === "downloading" && <LoadingLine className="pl-[122px]">{pendingMeta(item, t, language)}</LoadingLine>}
                {/* under the row: between the picture and the two buttons it broke into seven lines */}
                {item.status === "failed" && <Muted className="px-3 pb-3 text-[13px]">{offlineFailureText(item.failure, t)}</Muted>}
                </View>)}
            </RowGroup>
        </PhoneSection>)}

        {started.length > 0 && !selecting && <PhoneSection title={t("Continue offline", "Offline weiterschauen")} titleClassName={look.titleClass}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4 grow-0" contentContainerClassName="gap-3 px-4">
                {started.map(item => {
                    const share = watchedShare(item)
                    // no tile, the picture is the card, rounded like the posters, its title 12dp below
                    const card = <Pressable key={item.id} accessibilityRole="button" onPress={() => onPlay(item)}
                        className="w-64 gap-1 active:opacity-85"
                        accessibilityLabel={t(`${item.title}: resume episode ${item.episode} at ${clock(item.position)}`, `${item.title}: Folge ${item.episode} bei ${clock(item.position)} fortsetzen`)}>
                        <View className={cn("aspect-video overflow-hidden", !look.fresh && "mb-1 rounded-surface-sm")} style={look.fresh ? { borderRadius: newCoverRadius(256), marginBottom: 8 } : undefined}>
                            <Artwork asset={item.episodeImageAsset || item.bannerAsset || item.coverAsset} url={item.episodeImageUrl || item.bannerUrl || item.coverUrl} className="absolute inset-0" />
                            <PlayMark size={44} />
                            {share !== undefined && <ProgressLine overlay value={share * 100} label={t("Watched", "Gesehen")} />}
                        </View>
                        <Text numberOfLines={1} className="text-[15px] font-semibold">{item.title}</Text>
                        <Muted className="text-[13px]">{t("Episode", "Folge")} {item.episode} · {t(`at ${clock(item.position)}`, `bei ${clock(item.position)}`)}</Muted>
                    </Pressable>
                    return card
                })}
            </ScrollView>
        </PhoneSection>}

        <PhoneSection title={selecting ? t(`${chosen.length} anime selected`, `${chosen.length} Anime ausgewählt`) : t("Your anime", "Deine Anime")} titleClassName={look.titleClass}
            action={groups.length > 0 ? <Button intent="text" onPress={onSelect}>{selecting ? t("Cancel", "Abbrechen") : t("Select", "Auswählen")}</Button> : undefined}>
            {selecting && <View className="flex-row flex-wrap gap-2">
                <Button intent="secondary" wrapperClassName="min-w-36 flex-1" onPress={() => setPicked(new Set(filtered.map(group => group.key)))}>{t("Select all", "Alle auswählen")}</Button>
                <Button intent="secondary" wrapperClassName="min-w-36 flex-1" labelClassName="text-sm-danger" disabled={!chosen.length} onPress={() => onDeletePicked(chosen)}>
                    {`${t("Delete selected", "Ausgewählte löschen")} (${chosen.length})`}
                </Button>
            </View>}
            {active.length > 0 && !selecting && <View className="flex-row flex-wrap gap-2" accessibilityLabel={t("Filter downloads", "Downloads filtern")}>
                {([["all", t("All", "Alle")], ["ready", t("Ready", "Bereit")], ["active", t("Active", "Aktiv")]] as const).map(([name, label]) => {
                    const on = view === name
                    return <Pressable key={name} accessibilityRole="togglebutton" accessibilityState={{ checked: on }} onPress={() => setFilter(name)}
                        className={cn("min-h-12 flex-row items-center gap-1.5 rounded-full px-4", on ? "bg-sm-accent-soft" : "bg-sm-surface-raised active:bg-sm-surface-control")}>
                        <Text className={cn("text-sm", on ? "font-semibold text-sm-accent" : "font-medium text-sm-text-muted")}>{label}</Text>
                        <Text className={cn("text-sm", on ? "text-sm-accent" : "text-sm-text-subtle")} style={{ fontVariant: ["tabular-nums"] }}>{counts[name]}</Text>
                    </Pressable>
                })}
            </View>}
            {filtered.length > 0
                ? <View onLayout={event => setWidth(event.nativeEvent.layout.width)} className="flex-row flex-wrap" style={{ columnGap: gap, rowGap }}>
                    {!!cardWidth && filtered.map(group => {
                        const item = group.items.find(entry => entry.coverAsset) ?? group.items[0]
                        const ready = group.items.filter(entry => entry.ready).length
                        const failed = group.items.filter(entry => entry.status === "failed").length
                        const pending = group.items.length - ready - failed
                        const isPicked = picked.has(group.key)
                        const cover = <Pressable key={group.key} style={{ width: cardWidth }} className="gap-1 active:opacity-85"
                            accessibilityRole={selecting ? "checkbox" : "button"} accessibilityState={selecting ? { checked: isPicked } : undefined}
                            accessibilityLabel={t(`${item.title}: open downloaded episodes`, `${item.title}: heruntergeladene Folgen öffnen`)}
                            onPress={() => selecting ? toggle(group.key) : onOpen(group.key)}>
                            <View className={cn("aspect-[2/3] overflow-hidden", !look.fresh && "mb-1 rounded-surface-sm", isPicked && "border-2 border-sm-accent")}
                                style={look.fresh ? { borderRadius: newCoverRadius(cardWidth), marginBottom: 8 } : undefined}>
                                <Artwork asset={item.coverAsset} url={item.coverUrl} className="absolute inset-0" iconSize={28} />
                                {selecting && <View className={cn("absolute right-1.5 top-1.5 h-7 w-7 items-center justify-center rounded-full",
                                    isPicked ? "bg-sm-accent-strong" : "border-2 border-white/70 bg-[rgba(12,12,14,0.78)]")}>
                                    {isPicked && <Check size={16} color="#ffffff" strokeWidth={3} />}
                                </View>}
                            </View>
                            <Text numberOfLines={2} className="text-[13px] font-medium leading-[18px]">{item.title}</Text>
                            {ready > 0 && <Text className="text-xs text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>
                                {`${plural(t, ready, ["1 episode", "{0} episodes"], ["1 Folge", "{0} Folgen"])} · ${size(savedSummary(group.items).bytes)}`}
                            </Text>}
                            {pending > 0 && <Text className="text-xs text-sm-accent">{t(`${pending} pending`, `${pending} ausstehend`)}</Text>}
                            {failed > 0 && <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className="text-xs text-sm-danger">{t("Failed", "Fehlgeschlagen")}</Text>}
                        </Pressable>
                        return cover
                    })}
                </View>
                : <View style={readingColumn(rail)}><DownloadsEmpty look={look} icon={ArrowDownToLine} title={items.length ? t("Nothing here right now", "Hier ist gerade nichts") : t("Your offline library starts here", "Deine Offline-Bibliothek beginnt hier")}
                    text={items.length ? t("Pick another filter to see your anime.", "Wähle einen anderen Filter, um deine Anime zu sehen.")
                        : t("Download an episode on an anime page. Covers, info and episodes will show up here.", "Lade eine Folge auf einer Anime-Seite herunter. Cover, Infos und Folgen erscheinen dann hier.")}>
                    {/* with glass the button wears the chosen glass (CHOSEN_GLASS), so it reads filled on the glass note, not as a rim */}
                    {!items.length && <Button intent="secondary" style={glass?.capsule} onPress={onSearch}>{t("Search anime", "Anime suchen")}</Button>}
                </DownloadsEmpty></View>}
        </PhoneSection>

        {!selecting && <View style={readingColumn(rail)}>
            <DownloadSettings wifiOnly={wifiOnly} episodeBytes={totalBytes(items)} size={size} titleClass={look.titleClass} />
        </View>}
    </>
}

function readFreeSpace(): number | null {
    try {
        return Paths.availableDiskSpace
    } catch {
        return null
    }
}

/**
 * The saved manga chapters on the device: the core's folder and the server's old one (read in place). Directory.size walks
 * every page file synchronously, so it runs once per visit of the tab, after the first frame.
 */
function useMangaBytes(): number {
    const [bytes, setBytes] = React.useState(0)
    React.useEffect(() => {
        const timer = setTimeout(() => setBytes(folderBytes([new Directory(Paths.document, MANGA_FOLDER), new Directory(Paths.document, OLD_MANGA_FOLDER)])), 0)
        return () => clearTimeout(timer)
    }, [])
    return bytes
}

/** "Wi-Fi only" (old SeanimeAndroid get/setDownloadsWifiOnly, now in the Go queue) and the phone's storage. */
function DownloadSettings({ wifiOnly, episodeBytes, size, titleClass }: { wifiOnly: boolean, episodeBytes: number, size: (bytes: number) => string, titleClass?: string }) {
    const t = useTr()
    const usedBytes = episodeBytes + useMangaBytes()
    const { rail } = useTabletLayout()
    const { mutate: saveSettings, isPending } = useSaveOfflineSettings()
    const switches = useAppSwitches().data
    const deleteWatched = switches?.deleteWatchedEpisodes ?? ""
    const prefetch = String(switches?.prefetchEpisodes ?? 0)
    const { mutate: setSwitches, isPending: switching } = useSetAppSwitches()
    // free space of the phone's internal storage (expo-file-system Paths, a quick synchronous read), on every render:
    // each snapshot event re-renders the tab, so it follows the downloads
    const free = readFreeSpace()
    return <PhoneSection title={rail ? t("Downloads on this tablet", "Downloads auf diesem Tablet") : t("Downloads on this phone", "Downloads auf diesem Handy")} titleClassName={titleClass}>
        <RowGroup>
            <SwitchRow label={t("Download on Wi-Fi only", "Nur über WLAN herunterladen")}
                description={t("On mobile data, episode downloads wait until you are on Wi-Fi.", "Mit mobilen Daten warten die Folgen-Downloads, bis du im WLAN bist.")}
                checked={wifiOnly} disabled={isPending} onCheckedChange={checked => saveSettings({ wifiOnly: checked })} />
            <SelectRow label={t("Delete watched episodes", "Gesehene Folgen löschen")} value={deleteWatched} disabled={switching}
                note={t("Deletes only episodes saved here, once you've watched 80%. Never in incognito mode.", "Löscht nur hier gespeicherte Folgen, sobald du 80 % gesehen hast. Nie im Inkognito-Modus.")}
                options={[
                    { value: "", label: t("Off", "Aus") },
                    { value: "watched", label: t("After watching", "Nach dem Ansehen") },
                    { value: "keep-one", label: t("Keep one episode back", "Eine Folge Abstand behalten") },
                ]}
                onChange={value => setSwitches({ deleteWatchedEpisodes: value as "" | "watched" | "keep-one" })} />
            <SelectRow label={t("Download next episodes automatically", "Nächste Folgen automatisch herunterladen")} value={prefetch} disabled={switching}
                note={t("For anime in Watching that you stream online, with the same source. Wi-Fi only, at least 2 GB free, never in incognito mode.",
                    "Für Anime unter „Schaue ich“, die du online streamst, mit derselben Quelle. Nur im WLAN, ab 2 GB freiem Speicher, nie im Inkognito-Modus.")}
                options={[
                    { value: "0", label: t("Off", "Aus") },
                    { value: "1", label: t("1 episode ahead", "1 Folge voraus") },
                    { value: "2", label: t("2 episodes ahead", "2 Folgen voraus") },
                    { value: "3", label: t("3 episodes ahead", "3 Folgen voraus") },
                ]}
                onChange={value => setSwitches({ prefetchEpisodes: Number(value) as 0 | 1 | 2 | 3 })} />
            <View className="min-h-14 justify-center gap-0.5 bg-sm-surface-raised px-4 py-2.5">
                <Text className="text-[15px]">{t("Storage", "Speicher")}</Text>
                <Muted style={{ fontVariant: ["tabular-nums"] }}>
                    {[t(`${size(usedBytes)} used by downloads`, `${size(usedBytes)} durch Downloads belegt`), free !== null ? t(`${size(free)} free`, `${size(free)} frei`) : null].filter(Boolean).join(" · ")}
                </Muted>
                {free !== null && free < MIN_FREE && <Text className="text-[13px] text-sm-danger">
                    {/* Nothing restarts by itself after a full storage (core/download/loader.ts worthAnotherTry) */}
                    {t("Less than 256 MB free. Free up storage, then try the failed downloads again.", "Weniger als 256 MB frei. Gib Speicher frei und versuche die fehlgeschlagenen Downloads dann erneut.")}
                </Text>}
            </View>
        </RowGroup>
    </PhoneSection>
}

function AnimeDetail({ group, size, onBack, onAction, onPlay, onDelete, onDeleteAll }: {
    group: OfflineGroup
    size: (bytes: number) => string
    onBack: () => void
    onAction: (item: OfflineItem, action: "pause" | "resume" | "retry" | "remove") => void
    onPlay: (item: OfflineItem) => void
    onDelete: (item: OfflineItem) => void
    onDeleteAll: () => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const [width, setWidth] = React.useState(0)
    const [about, setAbout] = React.useState(false)
    const items = group.items
    const media = items.find(item => item.coverAsset) ?? items[0]
    const next = nextEpisode(items)
    const saved = savedSummary(items)
    const description = plainText(media.description)
    const facts = [media.year, media.format, media.duration ? t(`${media.duration} min`, `${media.duration} Min.`) : null, media.score ? `★ ${formatAverageScore(media.score, t("en", "de") === "de")}` : null].filter(Boolean).join(" · ")
    // one column on phones, a grid from 600dp (tablets, landscape foldables)
    const columns = offlineColumns(width)
    const gap = 12
    const cellWidth = width ? (width - gap * (columns - 1)) / columns : 0

    return <>
        <BackRow label={t("Back to anime overview", "Zur Anime-Übersicht")} onPress={onBack} />
        <View className="gap-4">
            <View className="flex-row flex-wrap items-end gap-4">
                <Artwork asset={media.coverAsset} url={media.coverUrl} className="h-[124px] w-[88px] rounded-surface-sm" iconSize={28} />
                <View className="min-w-40 flex-1 gap-1">
                    <Text accessibilityRole="header" numberOfLines={4} className="text-[22px] font-bold leading-7 tracking-[-0.44px]">{media.title}</Text>
                    {!!facts && <Muted className="text-[13px]">{facts}</Muted>}
                    {!!media.genres?.length && <Muted className="text-[13px]">{media.genres.slice(0, 4).map(genre => genreLabel(t, genre)).join(" · ")}</Muted>}
                </View>
            </View>
            <View className="min-h-12 flex-row flex-wrap items-center justify-between gap-x-3 border-y border-sm-line py-2.5" style={{ alignContent: "center" }}>
                <View className="flex-row items-center gap-1.5">
                    <Check size={16} color={colors.smAccent} />
                    <Text className="text-sm font-semibold">{plural(t, saved.episodes, ["1 episode saved", "{0} episodes saved"], ["1 Folge gespeichert", "{0} Folgen gespeichert"])}</Text>
                </View>
                <Muted className="text-sm" style={{ fontVariant: ["tabular-nums"] }}>{size(saved.bytes)}</Muted>
            </View>
            {next && <Button size="lg" leftIcon={<Play size={18} color="#ffffff" fill="#ffffff" />} onPress={() => onPlay(next)}>
                {isStarted(next) ? t(`Resume episode ${next.episode} at ${clock(next.position)}`, `Folge ${next.episode} bei ${clock(next.position)} fortsetzen`)
                    : t(`Watch episode ${next.episode}`, `Folge ${next.episode} ansehen`)}
            </Button>}
            {!!description && <Pressable accessibilityRole="button" accessibilityState={{ expanded: about }} onPress={() => setAbout(open => !open)} className="gap-2 py-1 active:opacity-70">
                <Text className="text-[15px] font-semibold">{t("About this anime", "Über diesen Anime")}</Text>
                <Muted numberOfLines={about ? undefined : 3} className="leading-[21px]">{description}</Muted>
            </Pressable>}
        </View>

        <PhoneSection title={t("Saved episodes", "Gespeicherte Folgen")} count={items.length}>
            <View onLayout={event => setWidth(event.nativeEvent.layout.width)} className="flex-row flex-wrap" style={{ columnGap: gap }}>
                {!!cellWidth && items.map(item => <EpisodeRow key={item.id} item={item} width={cellWidth} size={size} onAction={onAction} onPlay={onPlay} onDelete={onDelete} />)}
            </View>
            <Button intent="text" className="self-start" labelClassName="text-sm-danger" leftIcon={<Trash2 size={18} color={colors.smDanger} />} onPress={onDeleteAll}>
                {t("Delete anime", "Anime löschen")}
            </Button>
        </PhoneSection>
    </>
}

/** How a download goes, under its row and in line with its text: beside the two buttons there is no room for it in one line */
function LoadingLine({ className, children }: { className: string, children: string }) {
    return <Text numberOfLines={1} className={cn("-mt-1.5 pb-2.5 text-[13px] text-sm-text-muted", className)} style={{ fontVariant: ["tabular-nums"] }}>{children}</Text>
}

/** Kept as it is while another episode loads: every progress event brings a new list */
const EpisodeRow = React.memo(function EpisodeRow({ item, width, size, onAction, onPlay, onDelete }: {
    item: OfflineItem
    width: number
    size: (bytes: number) => string
    onAction: (item: OfflineItem, action: "pause" | "resume" | "retry" | "remove") => void
    onPlay: (item: OfflineItem) => void
    onDelete: (item: OfflineItem) => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const language = useAppLanguage()
    const share = watchedShare(item)
    const meta = item.ready
        ? [item.watchedAt ? t("Watched", "Gesehen") : isStarted(item) ? t(`at ${clock(item.position)}`, `bei ${clock(item.position)}`) : null, audioLabel(item, t), item.duration ? `${item.duration} ${t("min", "Min.")}` : null, savedQuality(item), size(item.bytes)].filter(Boolean).join(" · ")
        : pendingMeta(item, t, language)
    const loading = item.status === "downloading"
    return <View style={{ width }} className="border-b border-sm-line"><View className="flex-row items-center">
        <Pressable accessibilityRole="button" disabled={!item.ready} onPress={() => onPlay(item)}
            accessibilityLabel={item.ready ? t(`Play episode ${item.episode}`, `Folge ${item.episode} abspielen`) : t(`Episode ${item.episode}`, `Folge ${item.episode}`)}
            className="min-h-[72px] min-w-0 flex-1 flex-row items-center gap-3.5 px-1 py-2.5 active:bg-sm-surface-raised">
            <View className="aspect-video w-24 overflow-hidden rounded-lg">
                <Artwork asset={item.episodeImageAsset || item.bannerAsset} url={item.episodeImageUrl || item.bannerUrl} className="absolute inset-0" iconSize={20} />
                {item.ready && <PlayMark />}
                {share !== undefined && isStarted(item) && <ProgressLine overlay value={share * 100} label={t("Watched", "Gesehen")} />}
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
                {!!item.episodeTitle && <Text numberOfLines={1} className="text-xs text-sm-text-subtle">{t("Episode", "Folge")} {item.episode}</Text>}
                <Text numberOfLines={2} className={cn("text-[15px] font-semibold leading-5", !item.ready && "text-sm-text-muted")}>
                    {item.episodeTitle?.replaceAll("`", "'") || t(`Episode ${item.episode}`, `Folge ${item.episode}`)}
                </Text>
                {showsProgress(item) && <ProgressLine value={downloadPercent(item)} label={t(`Episode ${item.episode} download`, `Download Folge ${item.episode}`)} />}
                {!loading && <Text className={cn("text-[13px]", item.status === "failed" ? "text-sm-danger" : "text-sm-text-muted")} style={{ fontVariant: ["tabular-nums"] }}>{meta}</Text>}
            </View>
        </Pressable>
        {!item.ready && <ToggleButton item={item} onAction={onAction} />}
        <Button intent="icon" onPress={() => onDelete(item)} accessibilityLabel={t(`Delete episode ${item.episode}`, `Folge ${item.episode} löschen`)}>
            <Trash2 size={20} color={colors.smTextMuted} />
        </Button>
    </View>
    {loading && <LoadingLine className="pl-[114px]">{meta}</LoadingLine>}
    {item.status === "failed" && <Muted className="px-1 pb-3 text-[13px]">{offlineFailureText(item.failure, t)}</Muted>}
    </View>
})

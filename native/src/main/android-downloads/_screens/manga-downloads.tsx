import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { AL_BaseManga, Manga_ChapterContainer, Manga_DownloadListItem, Models_ChapterDownloadQueueItem } from "@/api/generated/types"
import { useServerQuery } from "@/api/client/requests"
import { useClearAllChapterDownloadQueue, useDeleteMangaDownloadedChapters, useResetErroredChapterDownloadQueue, useStartMangaDownloadQueue, useStopMangaDownloadQueue } from "@/api/hooks/manga_download.hooks"
import { useGetMangaEntry } from "@/api/hooks/manga.hooks"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { PhoneEmpty, PhoneSection, useGridColumns } from "@/components/shared/phone-cards"
import type { DownloadsLook } from "@/main/android-downloads/_lib/downloads-look"
import { DownloadsEmpty } from "./downloads-parts"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Dialog } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { plural, type Translate, useTr } from "@/lib/app-language"
import { genreLabel } from "@/main/discover/_lib/discover-phone"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { posterImageOf } from "@/lib/helpers/media-images"
import { useThemeColors } from "@/lib/theme/appearance"
import { plainDescription } from "@/main/_features/media/_lib/media-labels"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __manga_selectedChapterAtom, useMangaReaderSource } from "@/main/manga/_lib/handle-chapter-reader"
import { useHandleMangaDownloadData } from "@/main/manga/_lib/handle-manga-downloads"
import { groupMangaDownloads, type MangaDownloadGroup, mangaDownloadRows, mangaNextDelay, mangaQueueCounts, type MangaQueueItem, mangaTitle, readyChapters } from "@/main/manga/_lib/manga-downloads"
import { FlashList } from "@shopify/flash-list"
import { Image } from "expo-image"
import { useSetAtom } from "jotai"
import ArrowLeft from "lucide-react-native/icons/arrow-left"
import BookDown from "lucide-react-native/icons/book-down"
import BookOpen from "lucide-react-native/icons/book-open"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Pause from "lucide-react-native/icons/pause"
import Play from "lucide-react-native/icons/play"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Trash2 from "lucide-react-native/icons/trash"
import X from "lucide-react-native/icons/x"
import React from "react"
import { ActivityIndicator, Pressable, View } from "react-native"

/*
 * The Manga tab of the Downloads screen (android-downloads/manga-downloads.tsx). The Go server downloads the chapters
 * itself (/api/v1/manga/download-chapters, its own queue, files in its data folder); this lists them: the queue with
 * start / pause / retry, the manga as cover cards (FlashList grid), and per manga (?kind=manga&manga=ID) its cover,
 * facts, description and the chapters to read (the reader opens over the page) or delete after a question.
 * The list polls quickly while a chapter loads, slowly while others wait, once more after the queue empties, then idles.
 * The old app kept cover and description through the Android bridge (cacheManga); here they come from the server's
 * download list or the manga entry, and expo-image keeps the covers on disk.
 */

const QUEUE_KEY = API_ENDPOINTS.MANGA_DOWNLOAD.GetMangaDownloadQueue.key
const LIST_KEY = API_ENDPOINTS.MANGA_DOWNLOAD.GetMangaDownloadsList.key

/** For the Downloads header: true once the download list is in and holds no manga (same query as below). */
export function useNoMangaDownloads(enabled: boolean) {
    const listQuery = useServerQuery<Manga_DownloadListItem[]>({
        endpoint: API_ENDPOINTS.MANGA_DOWNLOAD.GetMangaDownloadsList.endpoint,
        method: "GET",
        queryKey: [LIST_KEY],
        enabled,
    })
    return enabled && !!listQuery.data && groupMangaDownloads(listQuery.data, undefined).length === 0
}

export function MangaDownloads({ selectedId, look }: { selectedId: number, look: DownloadsLook }) {
    const colors = useThemeColors()
    const t = useTr()
    const router = useRouter()
    const hadQueue = React.useRef(false)
    const queueQuery = useServerQuery<Models_ChapterDownloadQueueItem[], { summary: boolean }>({
        endpoint: API_ENDPOINTS.MANGA_DOWNLOAD.GetMangaDownloadQueue.endpoint,
        method: "GET",
        params: { summary: true },
        queryKey: [QUEUE_KEY, "summary"],
        refetchInterval: query => {
            const queue = query.state.data ?? []
            const delay = mangaNextDelay(queue, hadQueue.current)
            hadQueue.current = queue.length > 0
            return delay ?? false
        },
    })
    const listQuery = useServerQuery<Manga_DownloadListItem[]>({
        endpoint: API_ENDPOINTS.MANGA_DOWNLOAD.GetMangaDownloadsList.endpoint,
        method: "GET",
        queryKey: [LIST_KEY],
        // follows the queue: a finished chapter moves from the queue into the list
        refetchInterval: () => queueQuery.data?.length || hadQueue.current ? 3000 : false,
    })
    const groups = React.useMemo(() => groupMangaDownloads(listQuery.data, queueQuery.data), [listQuery.data, queueQuery.data])
    const selected = selectedId > 0 ? groups.find(group => group.mediaId === selectedId) : undefined
    const queue = queueQuery.data ?? []
    const loaded = !!listQuery.data && !!queueQuery.data
    const failed = (listQuery.isError && !listQuery.data) || (queueQuery.isError && !queueQuery.data)
    const totalReady = groups.reduce((n, g) => n + readyChapters(g).length, 0)
    const back = () => router.replace("/android-downloads?kind=manga")

    return <View className="gap-6">
        {selectedId > 0 && <Pressable accessibilityRole="button" onPress={back} className="min-h-12 flex-row items-center gap-2 self-start rounded-full pl-1 pr-3 active:bg-sm-surface-control">
            <ArrowLeft size={20} color={colors.smText} />
            <Text className="text-[15px] font-semibold">{t("Back to manga overview", "Zur Manga-Übersicht")}</Text>
        </Pressable>}
        {failed && <Notice text={t("Manga downloads could not be loaded. Trying again…", "Manga-Downloads konnten nicht geladen werden. Neuer Versuch läuft …")}>
            <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => { void listQuery.refetch(); void queueQuery.refetch() }} />
        </Notice>}
        {!loaded && !failed && <View className="items-center py-10"><ActivityIndicator color={colors.smTextMuted} accessibilityLabel={t("Loading your manga…", "Deine Manga werden geladen …")} /></View>}
        {loaded && !selected && queue.length > 0 && <QueueBlock queue={queue} t={t} />}
        {loaded && !selectedId && <PhoneSection title={t("Your manga", "Deine Manga")} titleClassName={look.titleClass}
            count={groups.length ? `${t(`${groups.length} manga`, `${groups.length} Manga`)} · ${plural(t, totalReady, ["1 chapter offline", "{0} chapters offline"], ["1 Kapitel offline", "{0} Kapitel offline"])}` : undefined}>
            {groups.length > 0 ? <MangaGrid groups={groups} t={t} onOpen={id => router.push(`/android-downloads?kind=manga&manga=${id}`)} />
                : <DownloadsEmpty look={look} icon={BookDown} title={t("Your manga to go", "Deine Manga für unterwegs")}
                    text={t("Download chapters on a manga page. They show up here and you can read them offline.", "Lade Kapitel auf einer Manga-Seite herunter. Sie erscheinen dann hier und du kannst sie offline lesen.")}>
                    <Button intent="secondary" onPress={() => router.push(`/search?type=manga&at=${Date.now()}`)}>{t("Search manga", "Manga suchen")}</Button>
                </DownloadsEmpty>}
        </PhoneSection>}
        {loaded && selected && <MangaDetail group={selected} queue={queue} t={t} onChanged={() => { void listQuery.refetch(); void queueQuery.refetch() }} />}
        {selectedId > 0 && loaded && !selected && <PhoneEmpty title={t("No downloads are stored for this manga.", "Für diesen Manga sind keine Downloads gespeichert.")}>
            <Button intent="secondary" onPress={back}>{t("Back to manga overview", "Zur Manga-Übersicht")}</Button>
        </PhoneEmpty>}
    </View>
}

/** A manga's waiting chapters and, apart from them, its failed ones */
function GroupQueueText({ queued, t, size }: { queued: MangaQueueItem[], t: Translate, size: string }) {
    const { pending, failed } = mangaQueueCounts(queued)
    return <>
        {pending > 0 && <Text className={cn(size, "font-semibold text-sm-accent")}>{t(`${pending} pending`, `${pending} ausstehend`)}</Text>}
        {failed > 0 && <Text className={cn(size, "font-semibold text-sm-danger")}>{t(`${failed} failed`, `${failed} fehlgeschlagen`)}</Text>}
    </>
}

function QueueBlock({ queue, t }: { queue: Models_ChapterDownloadQueueItem[], t: Translate }) {
    const colors = useThemeColors()
    const { mutate: start, isPending: starting } = useStartMangaDownloadQueue()
    const { mutate: stop, isPending: stopping } = useStopMangaDownloadQueue()
    const { mutate: resetErrored, isPending: resetting } = useResetErroredChapterDownloadQueue()
    const { mutate: clearQueue, isPending: clearing } = useClearAllChapterDownloadQueue()
    const [confirmClear, setConfirmClear] = React.useState(false)
    const busy = starting || stopping || resetting || clearing
    const { total, loading, failed } = mangaQueueCounts(queue)
    const failedText = failed > 0 ? t(` · ${failed} failed`, ` · ${failed} fehlgeschlagen`) : ""
    // a failure is told once, by the mutation itself (useServerMutation, requests.ts)
    return <PhoneSection title={t("Queue", "Warteschlange")}
        count={(total === 1 ? t(`1 chapter · ${loading} downloading`, `1 Kapitel · ${loading} im Download`) : t(`${total} chapters · ${loading} downloading`, `${total} Kapitel · ${loading} im Download`)) + failedText}>
        <View className="flex-row flex-wrap gap-2">
            <Button intent="secondary" disabled={busy} leftIcon={<Play size={18} color={colors.smText} />} onPress={() => start()}>{t("Start / resume", "Starten / Fortsetzen")}</Button>
            <Button intent="secondary" disabled={busy} leftIcon={<Pause size={18} color={colors.smText} />} onPress={() => stop()}>{t("Pause", "Pausieren")}</Button>
            {queue.some(q => q.status === "errored") && <Button intent="secondary" disabled={busy} leftIcon={<RefreshCw size={18} color={colors.smText} />}
                onPress={() => resetErrored(undefined, { onSuccess: () => start() })}>{t("Try again", "Erneut versuchen")}</Button>}
            <Button intent="secondary" disabled={busy} labelClassName="text-sm-danger" leftIcon={<X size={18} color={colors.smDanger} />}
                onPress={() => setConfirmClear(true)}>{t("Clear queue", "Warteschlange leeren")}</Button>
        </View>
        <Dialog title={t("Clear the download queue?", "Download-Warteschlange leeren?")} open={confirmClear} onOpenChange={value => { if (!value) setConfirmClear(false) }}
            description={t("Chapters that are not saved yet are removed from the queue, including what was already downloaded. Saved chapters stay.",
                "Alle noch nicht gespeicherten Kapitel werden aus der Warteschlange entfernt, auch was davon schon heruntergeladen ist. Gespeicherte Kapitel bleiben.")}
            footer={<>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => setConfirmClear(false)}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="danger" wrapperClassName="flex-1" onPress={() => {
                    clearQueue()
                    setConfirmClear(false)
                }}>{t("Clear queue", "Warteschlange leeren")}</Button>
            </>} />
    </PhoneSection>
}

function MangaGrid({ groups, t, onOpen }: { groups: MangaDownloadGroup[], t: Translate, onOpen: (mediaId: number) => void }) {
    const [width, setWidth] = React.useState(0)
    const grid = useGridColumns(width)
    return <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ marginHorizontal: -grid.gap / 2 }}>
        {width > 0 && <FlashList data={groups} numColumns={grid.columns} scrollEnabled={false} keyExtractor={group => String(group.mediaId)}
            renderItem={({ item }) => <View style={{ paddingHorizontal: grid.gap / 2, paddingBottom: grid.rowGap }}>
                <MangaCard group={item} width={grid.width} t={t} onOpen={onOpen} />
            </View>} />}
    </View>
}

/** The manga of a group: from the download list, or its entry when the list has none (a manga only in the queue). */
function useGroupMedia(group: MangaDownloadGroup): AL_BaseManga | undefined {
    const { data } = useGetMangaEntry(group.media ? null : group.mediaId)
    return group.media ?? data?.media
}

function Cover({ media, width, title }: { media?: AL_BaseManga, width: number, title: string }) {
    const colors = useThemeColors()
    const t = useTr()
    const serverStatus = useServerStatus()
    const veiled = !!serverStatus?.settings?.anilist?.blurAdultContent && !!media?.isAdult
    const cover = posterImageOf(media?.coverImage)
    return <View style={{ width }} className="aspect-[2/3] items-center justify-center overflow-hidden rounded-surface-sm bg-sm-surface-control">
        {cover ? <Image source={getImageUrl(cover)} contentFit="cover" cachePolicy="disk" blurRadius={veiled ? 24 : 0} style={{ position: "absolute", inset: 0 }}
            accessibilityLabel={title || t("Manga cover", "Manga-Cover")} accessibilityIgnoresInvertColors /> : <BookOpen size={28} color={colors.smTextSubtle} />}
    </View>
}

function MangaCard({ group, width, t, onOpen }: { group: MangaDownloadGroup, width: number, t: Translate, onOpen: (mediaId: number) => void }) {
    const media = useGroupMedia(group)
    const title = mangaTitle(media) || `Manga ${group.mediaId}`
    const ready = readyChapters(group).length
    return <Pressable accessibilityRole="button" onPress={() => onOpen(group.mediaId)} style={{ width }} className="gap-1 active:opacity-85">
        <View className="mb-1"><Cover media={media} width={width} title={title} /></View>
        <Text numberOfLines={2} className="text-[13px] font-medium leading-[18px]">{title}</Text>
        <Text className="text-xs text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>{plural(t, ready, ["1 chapter ready", "{0} chapters ready"], ["1 Kapitel bereit", "{0} Kapitel bereit"])}</Text>
        <GroupQueueText queued={group.queued} t={t} size="text-xs" />
    </Pressable>
}

/** So many chapters at once, as in the chapter list of the manga page */
const CHAPTERS_STEP = 30

function MangaDetail({ group, queue, t, onChanged }: { group: MangaDownloadGroup, queue: Models_ChapterDownloadQueueItem[], t: Translate, onChanged: () => void }) {
    // the entry with the list's data: the reader holds the chapter against the saved progress, as from the manga's page (4.3.1)
    const colors = useThemeColors()
    const { data: mangaEntry } = useGetMangaEntry(group.mediaId)
    const media = group.media ?? mangaEntry?.media
    const listData = mangaEntry?.listData
    const title = mangaTitle(media) || `Manga ${group.mediaId}`
    const setChapter = useSetAtom(__manga_selectedChapterAtom)
    const [aboutOpen, setAboutOpen] = React.useState(false)
    const [deleting, setDeleting] = React.useState<{ provider: string, chapterId: string, chapterNumber: string, status: string } | null>(null)
    const { mutate: deleteChapters } = useDeleteMangaDownloadedChapters(group.mediaId, null)
    // the reader steps through this manga's downloaded chapters
    useHandleMangaDownloadData(group.mediaId)
    const queueSignature = queue.filter(q => q.mediaId === group.mediaId).map(q => `${q.provider}:${q.chapterId}:${q.status}`).join("|")
    const { data: containers } = useServerQuery<Manga_ChapterContainer[]>({
        endpoint: API_ENDPOINTS.MANGA.GetMangaEntryDownloadedChapters.endpoint.replace("{id}", String(group.mediaId)),
        method: "GET",
        // read again when the saved chapters or the queue change
        queryKey: [API_ENDPOINTS.MANGA.GetMangaEntryDownloadedChapters.key, String(group.mediaId), JSON.stringify(group.downloads), queueSignature],
    })
    // chapters still in the queue are not readable yet
    const pending = React.useMemo(() => new Set(queue.filter(q => q.mediaId === group.mediaId).map(q => `${q.provider}:${q.chapterId}`)), [queue, group.mediaId])
    const readable = React.useMemo(() => (containers ?? []).map(c => ({ ...c, chapters: c.chapters?.filter(ch => !pending.has(`${c.provider}:${ch.id}`)) })), [containers, pending])
    const [readerContainer, setReaderContainer] = React.useState<Manga_ChapterContainer | null>(null)
    const readerSource = React.useMemo(() => readerContainer ? { entry: { mediaId: group.mediaId, media, listData }, chapterContainer: readerContainer } : null,
        [readerContainer, group.mediaId, media, listData])
    useMangaReaderSource(readerSource)

    const open = (provider: string, chapterId: string) => {
        const container = readable.find(c => c.provider === provider && c.chapters?.some(ch => ch.id === chapterId))
        const chapter = container?.chapters?.find(ch => ch.id === chapterId)
        if (!container || !chapter) return toast.info(t("The chapter is being prepared. Open it again in a moment.", "Das Kapitel wird vorbereitet. Öffne es gleich noch einmal."))
        setReaderContainer(container)
        setChapter({ mediaId: group.mediaId, provider, chapterId, chapterNumber: chapter.chapter })
    }
    const stateText = (status: string) => status === "ready" ? t("Available offline", "Offline verfügbar") : status === "downloading" ? t("Downloading…", "Wird heruntergeladen …")
        : status === "errored" ? t("Failed · try again", "Fehlgeschlagen · erneut versuchen") : t("Waiting to download", "Wartet auf Download")
    const ready = readyChapters(group).length
    const description = plainDescription(media?.description)
    const chapters = mangaDownloadRows(group)
    const [visible, setVisible] = React.useState(CHAPTERS_STEP)
    const queued = !!deleting && deleting.status !== "ready"

    return <View className="gap-6">
        <View className="gap-4">
            <View className="flex-row items-end gap-4">
                <Cover media={media} width={88} title={title} />
                <View className="min-w-0 flex-1 gap-1">
                    <Text accessibilityRole="header" numberOfLines={4} className="text-[22px] font-bold leading-[28px] tracking-[-0.44px]">{title}</Text>
                    {!!media?.genres?.length && <Muted>{media.genres.slice(0, 4).map(genre => genreLabel(t, genre)).join(" · ")}</Muted>}
                </View>
            </View>
            <View className="flex-row flex-wrap gap-x-4">
                <Text className="text-sm text-sm-text-muted">{plural(t, ready, ["1 chapter available offline", "{0} chapters available offline"], ["1 Kapitel offline verfügbar", "{0} Kapitel offline verfügbar"])}</Text>
                <GroupQueueText queued={group.queued} t={t} size="text-sm" />
            </View>
            {!!description && <View className="border-b border-sm-line">
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: aboutOpen }} onPress={() => setAboutOpen(v => !v)} className="min-h-12 flex-row items-center gap-1.5 py-3 active:opacity-70">
                    {aboutOpen ? <ChevronDown size={16} color={colors.smTextSubtle} /> : <ChevronRight size={16} color={colors.smTextSubtle} />}
                    <Text className="text-[15px] font-semibold">{t("About this manga", "Über diesen Manga")}</Text>
                </Pressable>
                {aboutOpen && <Text className="pb-3 text-sm leading-[22px] text-sm-text-muted">{description}</Text>}
            </View>}
        </View>
        {group.queued.length > 0 && <QueueBlock queue={queue} t={t} />}
        <PhoneSection title={t("Your chapters", "Deine Kapitel")}>
            <View className="gap-0.5 overflow-hidden rounded-surface">
                {chapters.slice(0, visible).map(ch => {
                    const isReady = ch.status === "ready"
                    const openable = isReady && readable.some(c => c.provider === ch.provider && c.chapters?.some(item => item.id === ch.chapterId))
                    return <View key={`${ch.provider}:${ch.chapterId}`} className="min-h-14 flex-row items-center bg-sm-surface-raised">
                        <Pressable accessibilityRole="button" disabled={!openable} onPress={() => open(ch.provider, ch.chapterId)}
                            accessibilityLabel={isReady ? t(`Read chapter ${ch.chapterNumber}`, `Kapitel ${ch.chapterNumber} lesen`) : t(`Chapter ${ch.chapterNumber}`, `Kapitel ${ch.chapterNumber}`)}
                            className="min-h-14 min-w-0 flex-1 flex-row items-center gap-3 px-4 py-2 active:bg-sm-surface-control">
                            <View className="min-w-0 flex-1 gap-0.5">
                                <Text className="text-[15px]">{t("Chapter", "Kapitel")} {ch.chapterNumber}</Text>
                                <Text className={cn("text-[13px]", ch.status === "errored" ? "text-sm-danger" : isReady ? "text-sm-text-muted" : "text-sm-accent")}>{stateText(ch.status)}</Text>
                            </View>
                            {isReady && <View className={cn("flex-row items-center gap-1.5", !openable && "opacity-50")}>
                                <BookOpen size={16} color={colors.smAccent} />
                                <Text className="text-sm font-semibold text-sm-accent">{t("Read", "Lesen")}</Text>
                            </View>}
                        </Pressable>
                        {/* a waiting or failed chapter leaves the queue the same way (4.3.1) */}
                        <Pressable accessibilityRole="button" onPress={() => setDeleting(ch)} className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control"
                            accessibilityLabel={isReady ? t(`Delete chapter ${ch.chapterNumber}`, `Kapitel ${ch.chapterNumber} löschen`)
                                : t(`Remove chapter ${ch.chapterNumber} from the queue`, `Kapitel ${ch.chapterNumber} aus der Warteschlange entfernen`)}>
                            {isReady ? <Trash2 size={20} color={colors.smDanger} /> : <X size={20} color={colors.smDanger} />}
                        </Pressable>
                    </View>
                })}
            </View>
            {chapters.length > visible && <Pressable accessibilityRole="button" onPress={() => setVisible(v => v + CHAPTERS_STEP)}
                className="min-h-12 flex-row items-center justify-center gap-2 rounded-surface-sm bg-sm-surface-raised active:bg-sm-surface-control">
                <ChevronDown size={18} color={colors.smText} />
                <Text className="text-sm font-semibold">{t(`Show more (${chapters.length - visible})`, `Mehr anzeigen (${chapters.length - visible})`)}</Text>
            </Pressable>}
        </PhoneSection>
        <Dialog title={queued ? t("Remove chapter from the queue?", "Kapitel aus der Warteschlange entfernen?") : t("Delete chapter from device?", "Kapitel vom Gerät löschen?")}
            open={!!deleting} onOpenChange={value => { if (!value) setDeleting(null) }}
            description={`${title} · ${t(`Chapter ${deleting?.chapterNumber ?? ""}`, `Kapitel ${deleting?.chapterNumber ?? ""}`)}`}
            footer={<>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => setDeleting(null)}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="danger" wrapperClassName="flex-1" onPress={() => {
                    if (!deleting) return
                    const { provider, chapterId, chapterNumber } = deleting
                    // a failure is told once, by the mutation itself
                    deleteChapters({ downloadIds: [{ provider, chapterId, chapterNumber, mediaId: group.mediaId }] }, { onSuccess: onChanged })
                    setDeleting(null)
                }}>{queued ? t("Remove", "Entfernen") : t("Delete", "Löschen")}</Button>
            </>} />
    </View>
}

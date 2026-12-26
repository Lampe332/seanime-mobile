import type { SourceChapter, MangaChapters, MangaEntry, MangaDownloadStatus } from "@/api/types"
import { useDeleteDownloadedChapters } from "@/api/hooks/manga-download.hooks"
import { useMangaSourceRefresh, useStartMangaSourceRefresh } from "@/api/hooks/manga.hooks"
import { ActionRow, RowGroup } from "@/components/shared/phone-kit"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { Button } from "@/components/ui/button/button"
import { useReleaseFocusOnLeave } from "@/components/ui/core/page-focus"
import { cn } from "@/components/ui/core/styling"
import { Select } from "@/components/ui/select/select"
import { Dialog, Sheet } from "@/components/ui/sheet/sheet"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { MENU_ENTRIES } from "@/lib/nav/nav-items"
import { useRouter } from "@/lib/nav/navigation"
import { atomWithStorage } from "@/lib/storage"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import { MangaManualMappingSheet } from "@/features/manga/chapter-list/manga-manual-mapping-sheet"
import {
    CHAPTER_ORDER_STORAGE,
    findChapterIndex,
    isChapterUnread,
    orderChapters,
    parseChapterQuery,
    jumpRows,
} from "@/features/manga/logic/chapter-list-order"
import { mangaSelectedChapterAtom, useMangaReaderSource } from "@/features/manga/logic/use-chapter-reader"
import { useHandleMangaChapters } from "@/features/manga/logic/use-manga-chapters"
import { useHandleDownloadMangaChapter, useMangaEntryDownloadedChapters, useRetryFailedMangaDownloads } from "@/features/manga/logic/use-manga-downloads"
import { mangaPreferencesHydratedAtom } from "@/features/manga/logic/use-manga-selected-provider"
import { getChapterNumberFromChapter, getDecimalFromChapter, useMangaDownloadDataUtils } from "@/features/manga/logic/use-manga-utils"
import { LANGUAGE_NAMES } from "@/lib/language/language-names.generated"
import { mangaResumeLocationsAtom } from "@/features/manga/logic/manga-chapter-reader.atoms"
import { mangaContinueIntentAtom, getMangaResumeChapter, isMangaContinueIntentFor } from "@/features/manga/logic/manga-continue"
import type { MangaDownloadChapterItem } from "@/features/manga/logic/manga-downloads"
import { atom, useAtom, useAtomValue, useSetAtom } from "jotai"
import ArrowDownWideNarrow from "lucide-react-native/icons/arrow-down-wide-narrow"
import ArrowRight from "lucide-react-native/icons/arrow-right"
import ArrowUpNarrowWide from "lucide-react-native/icons/arrow-up-narrow-wide"
import BookOpen from "lucide-react-native/icons/book-open"
import Check from "lucide-react-native/icons/check"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronUp from "lucide-react-native/icons/chevron-up"
import Download from "lucide-react-native/icons/download"
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical"
import Hash from "lucide-react-native/icons/hash"
import Puzzle from "lucide-react-native/icons/puzzle"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import RotateCw from "lucide-react-native/icons/rotate-cw"
import Search from "lucide-react-native/icons/search"
import Trash2 from "lucide-react-native/icons/trash"
import { useAfterPageEnter } from "@/components/shared/cover-flight"
import React from "react"
import { ActivityIndicator, Pressable, TextInput, type TextInputInstance, useWindowDimensions, View } from "react-native"

/*
 * The manga page's chapters:
 * Online reading | Downloaded as tabs. Online: the source with its caption, language and translator when the source has
 * several, "Source options" (reload the source, manual match); then the chapters: Unread | All with counts, one button that flips
 * the order (each view keeps its own: Unread oldest first, All newest first, CHAPTER_ORDER_STORAGE), "Go to chapter",
 * 30 rows at a time with "Show more", a download button per chapter and "Download unread". Downloaded: the chapters on
 * this device, read with a tap, delete with the trash button.
 * Rows stay in steps of 30 inside the page's scroll view (a FlashList in a ScrollView would not window).
 */

const MOBILE_PAGE_SIZE = 30
/** a chapter row's least height (`min-h-14`): a window holds at most its height over this many rows */
const ROW_MIN_HEIGHT = 56
// rows arrive a few per frame: the list landing at once was one 68 ms frame on a phone (37 ms of it drawing the icons)
const ROWS_FIRST = 5
const ROWS_PER_FRAME = 5

function useStagedRows(target: number, key: unknown) {
    const [staged, setStaged] = React.useState({ key, steps: 0 })
    const steps = Object.is(staged.key, key) ? staged.steps : 0
    const count = Math.min(target, ROWS_FIRST + steps * ROWS_PER_FRAME)
    React.useEffect(() => {
        if (count >= target) return
        const frame = requestAnimationFrame(() => setStaged({ key, steps: steps + 1 }))
        return () => cancelAnimationFrame(frame)
    }, [count, target, key, steps])
    return count
}

/** What the rows call; one object that stays the same, so a new batch of rows draws only itself */
type RowActions = { open: (chapter: SourceChapter) => void, download: (chapter: SourceChapter) => void, retry: () => void, layout: (id: string, y: number) => void }

/** titles that only repeat the number ("Chapter 2") do not get the number again underneath */
function chapterMeta(chapter: SourceChapter, showLanguage: boolean, t: ReturnType<typeof useTr>) {
    const language = chapter.language ? LANGUAGE_NAMES[chapter.language]?.nativeName || chapter.language : null
    const repeatsNumber = !chapter.title || chapter.title.trim().toLowerCase().replace(/^(chapter|ch\.?|kapitel)\s*/, "") === String(chapter.chapter).toLowerCase()
    return [repeatsNumber ? null : t(`Chapter ${chapter.chapter}`, `Kapitel ${chapter.chapter}`), chapter.scanlator, showLanguage ? language : null].filter(Boolean).join(" · ")
}

/** The row's download arrow (lucide `download`, 20) from three plain views: an SVG per row cost five native views each */
const RowDownloadIcon = React.memo(function RowDownloadIcon({ color }: { color: string }) {
    return <View style={{ width: 20, height: 20 }}>
        <View style={{ position: "absolute", left: 9.17, top: 2.5, width: 1.67, height: 10, borderRadius: 1, backgroundColor: color }} />
        <View style={{ position: "absolute", left: 7.05, top: 5.39, width: 5.9, height: 5.9, borderRightWidth: 1.67, borderBottomWidth: 1.67,
            borderColor: color, transform: [{ rotate: "45deg" }] }} />
        <View style={{ position: "absolute", left: 1.67, top: 12.5, width: 16.67, height: 5.83, borderLeftWidth: 1.67, borderRightWidth: 1.67,
            borderBottomWidth: 1.67, borderBottomLeftRadius: 2.5, borderBottomRightRadius: 2.5, borderColor: color }} />
    </View>
})

/** The row's "downloaded" mark (lucide `circle-check`, 22), drawn the same way */
const RowCheckIcon = React.memo(function RowCheckIcon({ color }: { color: string }) {
    return <View style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 20.17, height: 20.17, borderRadius: 10.09, borderWidth: 1.83, borderColor: color }} />
        <View style={{ position: "absolute", left: 9.25, top: 7.04, width: 3.5, height: 6.1, borderRightWidth: 1.83, borderBottomWidth: 1.83,
            borderColor: color, transform: [{ rotate: "45deg" }] }} />
    </View>
})

/** One chapter: drawn again only when something of its own changed, not with every batch of rows under it */
const ChapterRow = React.memo(function ChapterRow({ chapter, meta, read, marked, downloaded, queued, failed, local, busy, retrying, actions }: {
    chapter: SourceChapter, meta: string, read: boolean, marked: boolean, downloaded: boolean, queued: boolean, failed: boolean, local: boolean,
    busy: boolean, retrying: boolean, actions: RowActions,
}) {
    const t = useTr()
    const colors = useThemeColors()
    const canDownload = !local && !downloaded && !queued && !failed
    return <View onLayout={event => actions.layout(chapter.id, event.nativeEvent.layout.y)}
        className={cn("flex-row items-center gap-1 border-b border-sm-line", marked && "rounded-lg bg-sm-accent-soft")}>
        <Pressable accessibilityRole="button" onPress={() => actions.open(chapter)} className="min-h-14 min-w-0 flex-1 justify-center gap-0.5 px-1 py-2.5 active:bg-sm-surface-raised">
            <Text numberOfLines={2} className={cn("text-[15px] leading-[20.25px]", read ? "font-medium text-sm-text-subtle" : "font-[550]")}>{chapter.title || t(`Chapter ${chapter.chapter}`, `Kapitel ${chapter.chapter}`)}</Text>
            {!!meta && <Text numberOfLines={1} className="text-xs text-sm-text-subtle">{meta}</Text>}
        </Pressable>
        {canDownload && <Pressable accessibilityRole="button" disabled={busy} onPress={() => actions.download(chapter)}
            accessibilityLabel={t(`Download chapter ${chapter.chapter}`, `Kapitel ${chapter.chapter} herunterladen`)}
            className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
            <RowDownloadIcon color={colors.smTextMuted} />
        </Pressable>}
        {queued && <Text className="px-3 text-xs text-sm-text-subtle">{t("Queued", "In der Warteschlange")}</Text>}
        {failed && <View className="flex-row items-center">
            <Text className="pl-2 text-xs text-sm-danger">{t("Download failed", "Download fehlgeschlagen")}</Text>
            <Pressable accessibilityRole="button" disabled={retrying} onPress={actions.retry} className="min-h-12 justify-center px-3 active:opacity-70">
                <Text className="text-xs font-semibold text-sm-accent">{t("Try again", "Erneut versuchen")}</Text>
            </Pressable>
        </View>}
        {downloaded && <View accessibilityLabel={t("Downloaded", "Heruntergeladen")} className="h-12 w-12 items-center justify-center">
            <RowCheckIcon color={colors.smAccent} />
        </View>}
    </View>
})

const mangaChapterListOrderAtom = atomWithStorage(CHAPTER_ORDER_STORAGE.all.key, CHAPTER_ORDER_STORAGE.all.initial as "newest" | "oldest")
const mangaUnreadChapterListOrderAtom = atomWithStorage(CHAPTER_ORDER_STORAGE.unread.key, CHAPTER_ORDER_STORAGE.unread.initial as "newest" | "oldest")

/** The chapter list publishes its read action (start / continue / resume) for the page header. */
type MangaReadAction = { label: string, detail?: string, onPress: () => void }
export const mangaReadActionAtom = atom<MangaReadAction | null>(null)

export function ChapterList({ mediaId, entry, downloadData, downloadDataLoading, onJumpTo }: {
    mediaId: string
    entry: MangaEntry
    downloadData: MangaDownloadStatus | undefined
    downloadDataLoading: boolean
    /** scrolls the page so the given y (within this list) is in sight */
    onJumpTo: (y: number) => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const router = useRouter()
    const {
        selectedExtension, providerExtensionsLoading, providerOptions, selectedProvider, setSelectedProvider,
        selectedFilters, setSelectedLanguage, setSelectedScanlator, languageOptions, scanlatorOptions,
        chapterContainer, chapterContainerLoading, chapterContainerError, chapterContainerNoMatch, refetchChapterContainer,
    } = useHandleMangaChapters(mediaId)

    // chapter numbers as integers, to tell read from unread
    const chapterIdToNumbersMap = React.useMemo(() => {
        const map = new Map<string, number>()
        for (const chapter of chapterContainer?.chapters ?? []) map.set(chapter.id, getChapterNumberFromChapter(chapter.chapter))
        return map
    }, [chapterContainer?.chapters])

    const setSelectedChapter = useSetAtom(mangaSelectedChapterAtom)
    const { data: sourceRefreshJob } = useMangaSourceRefresh()
    const { mutate: startSourceRefresh, isPending: isStartingSourceRefresh } = useStartMangaSourceRefresh()
    const preferencesHydrated = useAtomValue(mangaPreferencesHydratedAtom)
    const sourceRefreshRunning = sourceRefreshJob?.status === "running" || sourceRefreshJob?.status === "stopping"
    const sourceRefreshEligible = entry.listData?.status === "CURRENT" || entry.listData?.status === "REPEATING"
    const { downloadChapters, isSendingDownloadRequest } = useHandleDownloadMangaChapter(mediaId)
    const { isChapterQueued, isChapterErrored, isChapterDownloaded, isChapterLocal } = useMangaDownloadDataUtils(downloadData, downloadDataLoading)
    const { retryFailed, isRetrying } = useRetryFailedMangaDownloads()

    const [mobileVisible, setMobileVisible] = React.useState(MOBILE_PAGE_SIZE)
    // the list's first row: 0, or shortly before the chapter jumped to
    const [startRow, setStartRow] = React.useState(0)
    const [jumps, setJumps] = React.useState(0)
    const showFromTop = () => {
        setStartRow(0)
        setMobileVisible(MOBILE_PAGE_SIZE)
    }
    // the first screen of rows comes with the page, the rest of the step once it has come in (on a phone a 97 ms frame on opening)
    const rowsReady = useAfterPageEnter(mediaId)
    const windowHeight = useWindowDimensions().height
    const rowCount = rowsReady ? mobileVisible : Math.min(mobileVisible, Math.ceil(windowHeight / ROW_MIN_HEIGHT))
    const [allOrder, setAllOrder] = useAtom(mangaChapterListOrderAtom)
    const [unreadOrder, setUnreadOrder] = useAtom(mangaUnreadChapterListOrderAtom)
    const [jumpText, setJumpText] = React.useState("")
    // the manga page stays mounted under the next one: the field lets go of the keyboard then (page-focus.ts)
    const jumpField = React.useRef<TextInputInstance>(null)
    useReleaseFocusOnLeave(jumpField)
    const [highlightedChapterId, setHighlightedChapterId] = React.useState<string | null>(null)
    const [mobileTab, setMobileTab] = React.useState<"online" | "downloaded">("online")
    const savedChapters = useMangaEntryDownloadedChapters()
    const savedCount = savedChapters.filter(ch => ch.downloaded).length

    const isUnread = React.useCallback((chapter: SourceChapter) => !entry.listData || !chapterIdToNumbersMap.has(chapter.id)
        || isChapterUnread(chapterIdToNumbersMap.get(chapter.id), entry.listData?.progress), [chapterIdToNumbersMap, entry.listData])
    const unreadChapters = React.useMemo(() => chapterContainer?.chapters?.filter(isUnread) ?? [], [chapterContainer?.chapters, isUnread])
    const resumeLocations = useAtomValue(mangaResumeLocationsAtom)
    const resumeLocation = resumeLocations[String(mediaId)]
    const [now] = React.useState(() => Date.now())
    const resumeChapter = React.useMemo(() => getMangaResumeChapter(unreadChapters, resumeLocation, selectedProvider, now),
        [resumeLocation, selectedProvider, unreadChapters, now])
    const readingChapter = resumeChapter || unreadChapters[0]
    const allChapters = React.useMemo(() => orderChapters(chapterContainer?.chapters ?? [], allOrder), [chapterContainer?.chapters, allOrder])

    // Unread is the start view while there are unread chapters (decided anew when their count changes)
    const [showUnreadChapter, setShowUnreadChapter] = React.useState(false)
    const [viewFor, setViewFor] = React.useState<number | null>(null)
    const [unreadSeen, setUnreadSeen] = React.useState(0)
    // the start view once, when the chapters are there; after that the tab is the user's, until nothing is unread any more
    if (chapterContainer && (viewFor !== entry.mediaId || unreadSeen !== unreadChapters.length)) {
        setViewFor(entry.mediaId)
        setUnreadSeen(unreadChapters.length)
        if (viewFor !== entry.mediaId) setShowUnreadChapter(!!unreadChapters.length)
        else if (!unreadChapters.length) setShowUnreadChapter(false)
    }
    const chapterOrder = showUnreadChapter ? unreadOrder : allOrder
    const setChapterOrder = showUnreadChapter ? setUnreadOrder : setAllOrder
    const chapters = React.useMemo(() => showUnreadChapter ? orderChapters(unreadChapters, chapterOrder) : allChapters,
        [showUnreadChapter, unreadChapters, allChapters, chapterOrder])
    const firstRow = startRow < chapters.length ? startRow : 0
    const shownRows = useStagedRows(Math.min(rowCount, chapters.length - firstRow), `${mediaId}|${jumps}`)
    const rowsBelow = chapters.length - firstRow - mobileVisible
    const downloadableUnreadChapters = React.useMemo(() => unreadChapters.filter(chapter => !isChapterLocal(chapter) && !isChapterDownloaded(chapter) && !isChapterQueued(chapter) && !isChapterErrored(chapter)),
        [unreadChapters, isChapterDownloaded, isChapterLocal, isChapterQueued, isChapterErrored])
    const [confirmUnread, setConfirmUnread] = React.useState(false)

    const open = React.useCallback((chapter: { id: string, chapter: string, provider: string }) => setSelectedChapter({
        chapterId: chapter.id, chapterNumber: chapter.chapter, provider: chapter.provider, mediaId: Number(mediaId),
    }), [mediaId, setSelectedChapter])

    // The reader reads from this page's chapter list (or, for a downloaded chapter without one, its own container)
    const [downloadedContainer, setDownloadedContainer] = React.useState<MangaChapters | null>(null)
    const readerContainer = chapterContainer || downloadedContainer
    const readerSource = React.useMemo(() => readerContainer ? { entry, chapterContainer: readerContainer } : null, [entry, readerContainer])
    useMangaReaderSource(readerSource)

    // Rows report where they are, so "Go to chapter" can scroll the page to one
    const rowsY = React.useRef(0)
    const rowY = React.useRef(new Map<string, number>())
    const jumpToChapter = () => {
        const target = parseChapterQuery(jumpText)
        if (target === null) return toast.error(t("Enter a chapter number", "Kapitelnummer eingeben"))
        let list = chapters
        let index = findChapterIndex(list, target)
        if (index < 0 && showUnreadChapter) {
            list = allChapters
            index = findChapterIndex(list, target)
            if (index >= 0) setShowUnreadChapter(false)
        }
        if (index < 0) return toast.error(t(`Chapter ${target} not found in this source`, `Kapitel ${target} in dieser Quelle nicht gefunden`))
        const next = jumpRows(index, { first: list === chapters ? firstRow : 0, visible: mobileVisible, pageSize: MOBILE_PAGE_SIZE })
        if (next.first !== firstRow) setJumps(n => n + 1)
        setStartRow(next.first)
        setMobileVisible(next.visible)
        setHighlightedChapterId(list[index].id)
    }
    // once the jumped-to row is laid out: scroll it into view, and let the mark fade a moment after that
    const fade = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const landOn = React.useCallback((y: number) => {
        onJumpTo(rowsY.current + y)
        clearTimeout(fade.current)
        fade.current = setTimeout(() => setHighlightedChapterId(null), 3500)
    }, [onJumpTo])
    const onRowLayout = (id: string, y: number) => {
        rowY.current.set(id, y)
        if (id === highlightedChapterId) landOn(y)
    }
    React.useEffect(() => {
        if (!highlightedChapterId) return
        const y = rowY.current.get(highlightedChapterId)
        if (y !== undefined) landOn(y)
        return () => clearTimeout(fade.current)
    }, [highlightedChapterId, landOn])
    const latestActions = React.useRef<RowActions | null>(null)
    React.useLayoutEffect(() => {
        latestActions.current = { open, download: chapter => downloadChapters([chapter]), retry: retryFailed, layout: onRowLayout }
    })
    const [rowActions] = React.useState<RowActions>(() => ({
        open: chapter => latestActions.current?.open(chapter),
        download: chapter => latestActions.current?.download(chapter),
        retry: () => latestActions.current?.retry(),
        layout: (id, y) => latestActions.current?.layout(id, y),
    }))

    // The header shows this as the page's main action
    const setReadAction = useSetAtom(mangaReadActionAtom)
    React.useEffect(() => {
        setReadAction(readingChapter ? {
            label: resumeChapter ? t("Continue reading", "Weiterlesen") : entry.listData?.progress ? t("Continue reading", "Weiterlesen") : t("Start reading", "Lesen beginnen"),
            detail: `${t(`Chapter ${readingChapter.chapter}`, `Kapitel ${readingChapter.chapter}`)}${resumeChapter ? ` · ${t(`Page ${resumeLocation.pageIndex + 1}`, `Seite ${resumeLocation.pageIndex + 1}`)}` : ""}`,
            onPress: () => open(readingChapter),
        } : null)
    }, [readingChapter, resumeChapter, resumeLocation, entry.listData?.progress, open, setReadAction, t])
    React.useEffect(() => () => setReadAction(null), [setReadAction])

    // "Continue reading" on the library opens the reading chapter once the saved source has answered
    const [continueIntent, setContinueIntent] = useAtom(mangaContinueIntentAtom)
    React.useEffect(() => {
        if (!continueIntent) return
        // another manga's or an expired intent never opens the reader here
        if (!isMangaContinueIntentFor(continueIntent, mediaId, Date.now())) return setContinueIntent(null)
        // wait for the saved source (server preferences) and its chapters
        if (!preferencesHydrated || (!chapterContainer && !chapterContainerError)) return
        setContinueIntent(null)
        if (readingChapter) open(readingChapter)
    }, [continueIntent, readingChapter, chapterContainer, chapterContainerError, preferencesHydrated, mediaId, open, setContinueIntent])
    React.useEffect(() => () => setContinueIntent(null), [setContinueIntent])

    const [sourceSheet, setSourceSheet] = React.useState<"menu" | "match" | "sources" | null>(null)

    const extensionsReady = MENU_ENTRIES.some(e => e.id === "extensions" && e.ready)
    const multi = selectedExtension?.settings?.supportsMultiLanguage || selectedExtension?.settings?.supportsMultiScanlator
    const byLanguage = !!selectedExtension?.settings?.supportsMultiLanguage && !!selectedFilters.language
    const byTranslator = !!selectedExtension?.settings?.supportsMultiScanlator && !!selectedFilters.scanlators[0]
    // the saved chapters need no source: neither its loading nor its failure may stand in their way
    const online = mobileTab === "online" && !providerExtensionsLoading
    return <View className="gap-4">
        <Tabs value={mobileTab} onValueChange={value => setMobileTab(value as "online" | "downloaded")} items={[
            { value: "online", label: t("Online reading", "Online lesen") },
            { value: "downloaded", label: `${t("Downloaded", "Heruntergeladen")}${savedCount ? ` · ${savedCount}` : ""}` },
        ]} />

        {mobileTab === "online" && providerExtensionsLoading && <View className="items-center py-8"><ActivityIndicator color={colors.smTextMuted} /></View>}

        {mobileTab === "downloaded" && <DownloadedChapters entry={entry} chapters={savedChapters} sources={providerOptions} onRetry={retryFailed} isRetrying={isRetrying} onRead={chapter => {
            setDownloadedContainer({ mediaId: Number(entry.mediaId), provider: chapter.provider, chapters: [] })
            setSelectedChapter({ chapterId: chapter.chapterId, chapterNumber: chapter.chapterNumber, provider: chapter.provider, mediaId: Number(entry.mediaId) })
        }} />}

        {online && <View className="gap-2 pb-3" accessibilityLabel={t("Source and reading options", "Quelle und Leseoptionen")}>
            <SourceField label={t("Source", "Quelle")} accessibilityLabel={t("Source", "Quelle")} placeholder={t("Source", "Quelle")} options={providerOptions}
                value={selectedProvider || ""} disabled={sourceRefreshRunning} onValueChange={v => setSelectedProvider({ mId: mediaId, provider: v })} />
            {multi && <View className="flex-row gap-2">
                {selectedExtension?.settings?.supportsMultiLanguage && <View className="min-w-0 flex-1">
                    <SourceField label={t("Language", "Sprache")} accessibilityLabel={t("Language", "Sprache")} placeholder={t("All languages", "Alle Sprachen")}
                        options={languageOptions} value={selectedFilters.language} onValueChange={v => setSelectedLanguage({ mId: mediaId, language: v })} />
                </View>}
                {selectedExtension?.settings?.supportsMultiScanlator && <View className="min-w-0 flex-1">
                    <SourceField label={t("Translator", "Übersetzer")} accessibilityLabel={t("Translator (scanlator)", "Übersetzer (Scanlator)")} placeholder={t("All translators", "Alle Übersetzer")}
                        options={scanlatorOptions} value={selectedFilters.scanlators[0] || ""} onValueChange={v => setSelectedScanlator({ mId: mediaId, scanlators: [v] })} />
                </View>}
            </View>}
            {/* rarely needed: reloading the source and matching the title by hand wait behind one quiet button */}
            {/* a pill at the start of the line, 48dp to touch */}
            <View className="flex-row">
                <Pressable accessibilityRole="button" accessibilityLabel={t("More source options", "Weitere Quellen-Optionen")} onPress={() => setSourceSheet("menu")}
                    className="min-h-12 flex-row items-center gap-2 rounded-full bg-sm-surface-control pl-3.5 pr-[18px] active:bg-sm-accent-soft">
                    <EllipsisVertical size={16} color={colors.smText} />
                    <Text className="text-sm font-semibold">{sourceRefreshRunning ? t("Refreshing…", "Wird aktualisiert …") : t("Source options", "Quellen-Optionen")}</Text>
                </Pressable>
            </View>
        </View>}

        {online && !selectedExtension && <PhoneEmpty
            title={selectedProvider ? t("Saved source unavailable", "Gespeicherte Quelle nicht verfügbar") : t("No manga source available", "Keine Manga-Quelle verfügbar")}
            text={selectedProvider
                ? t("Your source for this manga is switched off or not installed. Turn it on again or choose another one.", "Deine Quelle für diesen Manga ist ausgeschaltet oder nicht installiert. Schalte sie wieder ein oder wähle eine andere.")
                : t("Install a manga source in Extensions to load chapters.", "Installiere unter Erweiterungen eine Manga-Quelle, um Kapitel zu laden.")}>
            {/* the button shows while the Extensions screen is ready, else the hint names the place */}
            {extensionsReady && <Button leftIcon={<Puzzle size={18} color="#fff" />} onPress={() => router.push("/extensions")}>{t("Open Extensions", "Erweiterungen öffnen")}</Button>}
        </PhoneEmpty>}

        {online && !!selectedExtension && (chapterContainerLoading ? <View className="items-center py-8"><ActivityIndicator color={colors.smTextMuted} /></View>
            : chapterContainerNoMatch ? <PhoneEmpty title={t("No match in this source", "Kein Treffer in dieser Quelle")}
                text={t("This source has no match for this title. Try \"Match by hand\" or choose another source above.", "Diese Quelle hat keinen Treffer für diesen Titel. Probiere „Von Hand zuordnen“ oder wähle oben eine andere Quelle.")}>
                {providerOptions.length > 1 && <Button intent="secondary" disabled={sourceRefreshRunning} leftIcon={<Puzzle size={18} color={colors.smText} />} onPress={() => setSourceSheet("sources")}>{t("Other source", "Andere Quelle")}</Button>}
                <Button intent="secondary" leftIcon={<Search size={18} color={colors.smText} />} onPress={() => setSourceSheet("match")}>{t("Match by hand", "Von Hand zuordnen")}</Button>
            </PhoneEmpty>
            : chapterContainerError ? <PhoneEmpty title={t("Chapters could not be loaded", "Kapitel konnten nicht geladen werden")}
                text={t("The source did not answer. Check your connection or try again.", "Die Quelle hat nicht geantwortet. Prüfe deine Verbindung oder versuch es noch einmal.")}>
                <Button leftIcon={<RefreshCw size={18} color="#fff" />} onPress={() => void refetchChapterContainer()}>{t("Try again", "Erneut versuchen")}</Button>
                {savedCount > 0 && <Button intent="secondary" leftIcon={<BookOpen size={18} color={colors.smText} />} onPress={() => setMobileTab("downloaded")}>{t("Downloaded chapters", "Heruntergeladene Kapitel")}</Button>}
                <Button intent="secondary" leftIcon={<Search size={18} color={colors.smText} />} onPress={() => setSourceSheet("match")}>{t("Match by hand", "Von Hand zuordnen")}</Button>
            </PhoneEmpty>
                : chapterContainer?.chapters?.length === 0 ? <PhoneEmpty title={t("No chapters found", "Keine Kapitel gefunden")}
                    text={byLanguage || byTranslator ? t("No chapter matches the chosen language and translator.", "Kein Kapitel passt zur gewählten Sprache und zum gewählten Übersetzer.")
                        : t("This source has no chapters of this manga. Try another source.", "Diese Quelle hat keine Kapitel dieses Manga. Probiere eine andere Quelle.")}>
                    {byTranslator && <Button intent="secondary" onPress={() => setSelectedScanlator({ mId: mediaId, scanlators: [] })}>{t("All translators", "Alle Übersetzer")}</Button>}
                    {byLanguage && <Button intent="secondary" onPress={() => setSelectedLanguage({ mId: mediaId, language: "" })}>{t("All languages", "Alle Sprachen")}</Button>}
                    {!byLanguage && !byTranslator && <Button intent="secondary" leftIcon={<Search size={18} color={colors.smText} />} onPress={() => setSourceSheet("match")}>{t("Match by hand", "Von Hand zuordnen")}</Button>}
                </PhoneEmpty>
                    : !!chapterContainer?.chapters?.length && <View className="gap-3">
                        {/* the heading with the count beside it */}
                        <Text accessibilityRole="header" className="mb-2 mt-1 text-xl font-bold">
                            {t("Chapters", "Kapitel")}<Text className="text-sm font-medium text-sm-text-subtle">{"  "}{chapterContainer.chapters.length}</Text>
                        </Text>
                        {/* the Unread/All segment, the order
                            button and "Go to chapter" on a line of its own */}
                        <View className="flex-row flex-wrap items-center gap-2">
                            {/* the app's one switch (Tabs, the anime page's Library | Torrent | Online): round gliding bubble,
                                the count inside its option (a hand-made one turned square after a switch) */}
                            <View accessibilityLabel={t("Show chapters", "Kapitel anzeigen")} className="min-w-0 max-w-[352px]"
                                // "Unread 4615" stood out of its half: from a hundred on the switch has a line of its own
                                style={chapterContainer.chapters!.length >= 100 ? { width: "100%" } : { flexGrow: 1, flexShrink: 1, flexBasis: 192 }}>
                                <Tabs value={showUnreadChapter ? "unread" : "all"} onValueChange={value => { setShowUnreadChapter(value === "unread"); showFromTop() }}
                                    items={[
                                        { value: "unread", label: t("Unread", "Ungelesen"), count: unreadChapters.length },
                                        { value: "all", label: t("All", "Alle"), count: chapterContainer.chapters!.length },
                                    ]} />
                            </View>
                            {/* one button flips the order; it names the order that is shown */}
                            <Pressable accessibilityRole="button" onPress={() => { setChapterOrder(chapterOrder === "newest" ? "oldest" : "newest"); showFromTop() }}
                                accessibilityLabel={chapterOrder === "newest" ? t("Newest first. Tap for oldest first", "Neueste zuerst. Tippen, um die ältesten zuerst zu zeigen")
                                    : t("Oldest first. Tap for newest first", "Älteste zuerst. Tippen, um die neuesten zuerst zu zeigen")}
                                className="min-h-12 flex-row items-center gap-2 rounded-surface-sm bg-sm-surface-raised pl-3.5 pr-4 active:bg-sm-surface-control">
                                {chapterOrder === "newest" ? <ArrowDownWideNarrow size={18} color={colors.smTextMuted} /> : <ArrowUpNarrowWide size={18} color={colors.smTextMuted} />}
                                <Text className="text-sm font-semibold">{chapterOrder === "newest" ? t("Newest first", "Neueste zuerst") : t("Oldest first", "Älteste zuerst")}</Text>
                            </Pressable>
                            <View accessibilityRole="search" className="min-h-12 w-full flex-row items-center rounded-full bg-sm-surface-raised pl-4">
                                <Hash size={17} color={colors.smTextSubtle} />
                                <TextInput {...accentInput} ref={jumpField} value={jumpText} onChangeText={setJumpText} placeholder={t("Go to chapter", "Zum Kapitel springen")} placeholderTextColor={colors.smTextSubtle}
                                    accessibilityLabel={t("Chapter number", "Kapitelnummer")} keyboardType="decimal-pad" returnKeyType="go" onSubmitEditing={jumpToChapter}
                                    className="min-h-12 min-w-0 flex-1 pl-2.5 pr-1 font-sans text-base text-sm-text" />
                                <Pressable accessibilityRole="button" accessibilityLabel={t("Go", "Los")} disabled={!jumpText.trim()} onPress={jumpToChapter}
                                    className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                                    <ArrowRight size={20} color={jumpText.trim() ? colors.smAccent : colors.smTextSubtle} />
                                </Pressable>
                            </View>
                        </View>
                        {!chapters.length && <Muted className="py-2 text-center">{t("All chapters are read.", "Alle Kapitel sind gelesen.")}</Muted>}
                        {/* after a jump: the rows above come back page by page */}
                        {firstRow > 0 && <Pressable accessibilityRole="button" onPress={() => {
                            const first = Math.max(0, firstRow - MOBILE_PAGE_SIZE)
                            setStartRow(first)
                            setMobileVisible(visible => visible + firstRow - first)
                        }}
                            className="min-h-12 flex-row items-center justify-center gap-2 rounded-surface-sm bg-sm-surface-raised active:bg-sm-surface-control">
                            <ChevronUp size={18} color={colors.smText} />
                            <Text className="text-sm font-semibold">{t(`Show more (${firstRow})`, `Mehr anzeigen (${firstRow})`)}</Text>
                        </Pressable>}
                        {/* plain rows on the page with a hairline under each, no cards */}
                        <View accessibilityLabel={t("Chapters", "Kapitel")}
                            onLayout={event => { rowsY.current = event.nativeEvent.layout.y }}>
                            {chapters.slice(firstRow, firstRow + shownRows).map(chapter => <ChapterRow key={chapter.id} chapter={chapter}
                                meta={chapterMeta(chapter, !!selectedExtension?.settings?.supportsMultiLanguage, t)}
                                read={!isUnread(chapter)} marked={highlightedChapterId === chapter.id}
                                downloaded={isChapterDownloaded(chapter)} queued={isChapterQueued(chapter)} failed={isChapterErrored(chapter)} local={isChapterLocal(chapter)}
                                busy={isSendingDownloadRequest} retrying={isRetrying} actions={rowActions} />)}
                        </View>
                        {/* "Show more" as a raised block, "Download unread" the same but plain, in the accent */}
                        {rowsReady && rowsBelow > 0 && <Pressable accessibilityRole="button" onPress={() => setMobileVisible(v => v + MOBILE_PAGE_SIZE)}
                            className="min-h-12 flex-row items-center justify-center gap-2 rounded-surface-sm bg-sm-surface-raised active:bg-sm-surface-control">
                            <ChevronDown size={18} color={colors.smText} />
                            <Text className="text-sm font-semibold">{t(`Show more (${rowsBelow})`, `Mehr anzeigen (${rowsBelow})`)}</Text>
                        </Pressable>}
                        {!downloadDataLoading && !!downloadableUnreadChapters.length && <Pressable accessibilityRole="button" disabled={isSendingDownloadRequest}
                            onPress={() => setConfirmUnread(true)} className={cn("min-h-12 flex-row items-center justify-center gap-2 rounded-surface-sm active:bg-sm-surface-raised", isSendingDownloadRequest && "opacity-50")}>
                            <Download size={18} color={colors.smAccent} />
                            <Text className="text-sm font-semibold text-sm-accent">{t(`Download unread (${downloadableUnreadChapters.length})`, `Ungelesene herunterladen (${downloadableUnreadChapters.length})`)}</Text>
                        </Pressable>}
                    </View>)}

        <Sheet title={t("Source", "Quelle")} open={sourceSheet === "menu"} onOpenChange={value => { if (!value) setSourceSheet(null) }}>
            <RowGroup>
                <ActionRow icon={RotateCw} label={sourceRefreshRunning ? t("Refreshing…", "Wird aktualisiert …") : t("Reload source", "Quelle neu laden")}
                    // a disabled row says why, or a tap on it seems to do nothing
                    note={!sourceRefreshRunning && !selectedExtension ? t("Pick a source first", "Zuerst eine Quelle wählen")
                        : !sourceRefreshRunning && !sourceRefreshEligible ? t("Only for manga you are reading or rereading", "Nur für Manga, die du liest oder erneut liest")
                        : t("Looks for new chapters of this manga at the source", "Sucht bei der Quelle nach neuen Kapiteln dieses Manga")}
                    disabled={isStartingSourceRefresh || !preferencesHydrated || !selectedExtension || !sourceRefreshEligible || sourceRefreshRunning}
                    onPress={() => {
                        setSourceSheet(null)
                        startSourceRefresh({ mode: "refresh_selected", mediaIds: [Number(mediaId)] }, {
                            onSuccess: () => toast.info(t("Source refresh started", "Quelle wird aktualisiert")),
                        })
                    }} />
                <ActionRow icon={Search} chevron label={t("Match by hand", "Von Hand zuordnen")} disabled={!selectedExtension}
                    note={t("Choose the right title at this source yourself", "Wähle selbst den passenden Titel bei der Quelle")}
                    // one sheet at a time, as on the anime page's "More": the menu leaves as the match sheet comes in
                    onPress={() => setSourceSheet("match")} />
            </RowGroup>
        </Sheet>
        {/* the source field's choices, one tap from "No match in this source" */}
        <Sheet title={t("Source", "Quelle")} open={sourceSheet === "sources"} onOpenChange={value => { if (!value) setSourceSheet(null) }}>
            <RowGroup>
                {providerOptions.map(option => <ActionRow key={option.value} label={option.label}
                    trailing={option.value === selectedProvider ? <Check size={20} color={colors.smAccent} /> : undefined}
                    onPress={() => {
                        setSourceSheet(null)
                        setSelectedProvider({ mId: mediaId, provider: option.value })
                    }} />)}
            </RowGroup>
        </Sheet>
        <MangaManualMappingSheet entry={entry} noMatch={!!chapterContainerNoMatch} open={sourceSheet === "match"} onOpenChange={value => { if (!value) setSourceSheet(null) }} />

        <Dialog title={t("Download unread chapters", "Ungelesene Kapitel herunterladen")} open={confirmUnread} onOpenChange={setConfirmUnread}
            description={downloadableUnreadChapters.length === 1
                ? t("Add 1 unread chapter to the download queue?", "1 ungelesenes Kapitel zur Download-Warteschlange hinzufügen?")
                : t(`Add ${downloadableUnreadChapters.length} unread chapters to the download queue?`, `${downloadableUnreadChapters.length} ungelesene Kapitel zur Download-Warteschlange hinzufügen?`)}
            footer={<>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => setConfirmUnread(false)}>{t("Cancel", "Abbrechen")}</Button>
                <Button wrapperClassName="flex-1" onPress={() => { setConfirmUnread(false); downloadChapters(downloadableUnreadChapters) }}>{t("Add to queue", "Zur Warteschlange")}</Button>
            </>} />
    </View>
}

/** The "Downloaded" tab: read a saved chapter with a tap, delete one with its trash button (after a question). */
function DownloadedChapters({ entry, chapters, sources, onRetry, isRetrying, onRead }: {
    entry: MangaEntry
    chapters: MangaDownloadChapterItem[]
    /** the sources by name; one that is gone shows its id */
    sources: { label: string, value: string }[]
    onRetry: () => void
    isRetrying: boolean
    onRead: (chapter: MangaDownloadChapterItem) => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const { mutate: deleteChapters, isPending: isDeleting } = useDeleteDownloadedChapters(String(entry.mediaId), null)
    const sorted = React.useMemo(() => chapters.slice().sort((a, b) => getDecimalFromChapter(a.chapterNumber) - getDecimalFromChapter(b.chapterNumber)), [chapters])
    const [deleting, setDeleting] = React.useState<MangaDownloadChapterItem | null>(null)

    const progress = entry.listData?.progress ?? 0

    if (!sorted.length) return <PhoneEmpty title={t("No chapters on this device yet.", "Noch keine Kapitel auf diesem Gerät.")}
        text={t("Tap the download button next to a chapter under \"Online reading\".", "Tippe unter „Online lesen“ neben einem Kapitel auf den Download-Knopf.")} />

    return <View className="gap-0.5 overflow-hidden rounded-surface" accessibilityLabel={t("Downloaded chapters", "Heruntergeladene Kapitel")}>
        {sorted.map(chapter => {
            const read = progress > 0 && getChapterNumberFromChapter(chapter.chapterNumber) <= progress
            return <View key={`${chapter.provider}:${chapter.chapterId}`} className="min-h-14 flex-row items-center bg-sm-surface-raised">
            <Pressable accessibilityRole="button" disabled={!chapter.downloaded} onPress={() => onRead(chapter)}
                className={cn("min-h-14 min-w-0 flex-1 justify-center gap-0.5 px-4 py-2 active:bg-sm-surface-control", !chapter.downloaded && "opacity-70")}>
                <Text className={cn("text-[15px]", read && "text-sm-text-subtle")}>{t("Chapter", "Kapitel")} {chapter.chapterNumber}</Text>
                <Muted numberOfLines={1}>{chapter.downloaded ? [read ? t("Already read", "Gelesen") : t("Saved on this device", "Auf diesem Gerät gespeichert"), sources.find(source => source.value === chapter.provider)?.label ?? chapter.provider].join(" · ") : chapter.errored ? t("Download failed", "Download fehlgeschlagen") : t("Queued", "In der Warteschlange")}</Muted>
            </Pressable>
            {chapter.errored && <Pressable accessibilityRole="button" disabled={isRetrying} onPress={onRetry} className="min-h-12 justify-center px-3 active:opacity-70">
                <Text className="text-xs font-semibold text-sm-accent">{t("Try again", "Erneut versuchen")}</Text>
            </Pressable>}
            {chapter.downloaded && <View className="h-12 w-10 items-center justify-center"><BookOpen size={18} color={colors.smTextMuted} /></View>}
            {chapter.downloaded && <Pressable accessibilityRole="button" disabled={isDeleting} onPress={() => setDeleting(chapter)}
                accessibilityLabel={t(`Delete chapter ${chapter.chapterNumber}`, `Kapitel ${chapter.chapterNumber} löschen`)}
                className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                <Trash2 size={20} color={colors.smDanger} />
            </Pressable>}
            </View>
        })}
        <Dialog title={t("Delete chapter?", "Kapitel löschen?")} open={!!deleting} onOpenChange={value => { if (!value) setDeleting(null) }}
            description={deleting ? t(`Chapter ${deleting.chapterNumber} will be removed from this device.`, `Kapitel ${deleting.chapterNumber} wird von diesem Gerät entfernt.`) : ""}
            footer={<>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => setDeleting(null)}>{t("Cancel", "Abbrechen")}</Button>
                <Button intent="danger" wrapperClassName="flex-1" onPress={() => {
                    if (deleting) deleteChapters({ downloadIds: [{ mediaId: entry.mediaId, provider: deleting.provider, chapterId: deleting.chapterId, chapterNumber: deleting.chapterNumber }] })
                    setDeleting(null)
                }}>{t("Delete", "Löschen")}</Button>
            </>} />
    </View>
}

/**
 * A small caption over the source's combobox, 48dp high with small corners.
 */
function SourceField({ label, ...rest }: React.ComponentProps<typeof Select> & { label: string }) {
    return <View className="gap-1">
        <Text className="px-1 text-xs font-semibold leading-[15.6px] text-sm-text-muted">{label}</Text>
        <Select {...rest} accessibilityLabel={rest.accessibilityLabel ?? label} triggerClassName="min-h-12 rounded-surface-sm pl-2.5 pr-2.5" valueClassName="text-sm" />
    </View>
}

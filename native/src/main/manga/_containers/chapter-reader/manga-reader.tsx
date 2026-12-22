import { holdHost, releaseHost } from "@/aniyomi"
import { useIncognito } from "@/api/hooks/app-switches.hooks"
import { useGetMangaEntryPages, useUpdateMangaProgress } from "@/api/hooks/manga.hooks"
import { PhoneEmpty } from "@/components/shared/phone-cards"
import { Button } from "@/components/ui/button/button"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { cn } from "@/components/ui/core/styling"
import { Slider } from "@/components/ui/slider/slider"
import { Text } from "@/components/ui/text/text"
import { forgetMangaPages } from "@/core/manga/manga"
import { useTr } from "@/lib/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { useIsTabletScreen } from "@/lib/use-tablet-ui"
import { releaseOrientation } from "@/main/_features/player/player-system"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { chapterStartState, mapIndexForPage, secondPageLabel, shouldAutoSaveProgress, showsStripEnd, shouldUpdateMangaProgress } from "@/main/manga/_lib/chapter-reader"
import {
    __manga_readerSourceAtom,
    __manga_selectedChapterAtom,
    type MangaReaderSource,
    useEffectiveReadingMode,
    useHandleChapterPagination,
} from "@/main/manga/_lib/handle-chapter-reader"
import { getChapterNumberFromChapter, useMangaReaderUtils } from "@/main/manga/_lib/handle-manga-utils"
import {
    __manga_currentPageIndexAtom,
    __manga_currentPaginationMapIndexAtom,
    __manga_hiddenBarAtom,
    __manga_isLastPageAtom,
    __manga_keepScreenOnAtom,
    __manga_paginationMapAtom,
    __manga_readerBackgroundAtom,
    __manga_readerBrightnessAtom,
    __manga_readingDirectionAtom,
    __manga_readingModeAtom,
    __manga_resumeLocationsAtom,
    cleanupMangaResumeLocations,
    MangaReadingDirection,
    MangaReadingMode,
} from "@/main/manga/_lib/manga-chapter-reader.atoms"
import { shouldForceLandscape } from "@/main/manga/_lib/reader-mode"
import { useMangaChapterTotal } from "@/main/manga/_lib/use-manga-chapter-total"
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake"
import * as ScreenOrientation from "expo-screen-orientation"
import { atom, useAtom, useAtomValue, useSetAtom } from "jotai"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import PanelBottomOpen from "lucide-react-native/icons/panel-bottom-open"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import Settings from "lucide-react-native/icons/settings"
import X from "lucide-react-native/icons/x"
import React from "react"
import { ActivityIndicator, AppState, Pressable, useWindowDimensions, View } from "react-native"
import Animated, { useAnimatedStyle, useReducedMotion, withTiming } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { ChapterReaderSettings, __manga_readerSettingsOpenAtom, useEntryReaderSettings } from "./chapter-reader-settings"
import { MangaHorizontalReader } from "./chapter-horizontal-reader"
import { __manga_scrollSignalAtom, MangaVerticalReader } from "./chapter-vertical-reader"

/*
 * The chapter reader (chapter-reader-drawer.tsx + manga-reader-bar.tsx), mounted once in the main layout over the page and
 * the bar; a manga page or the Downloads tab hands it its chapters (__manga_readerSourceAtom) and opens it by choosing a
 * chapter. It loads the chapter's pages, restores the saved page and saves the place while reading
 * ("sea-manga-resume-locations"), keeps the screen on, turns a phone sideways for an explicit double page, and offers
 * "Update progress" only once the chapter is really read: on its last page (paged) or near the end of the strip. With
 * "Auto update progress" on (Settings › Manga) it saves by itself at that point, once per chapter, as before.
 * The bar: close, previous / chapter / next (mirrored right to left), the pages, the settings; a page slider above it.
 * Back closes the settings first, then the reader. Not here: Discord presence (desktop) and the keyboard shortcuts.
 */

// the paper behind the pages, as the user picks it: black and white are the page colours themselves, gray the raised surface
const READER_BACKGROUNDS: Record<string, string> = { black: "#000", white: "#f4f4f5" }
/** The chapter (its key) whose start state the reader set; kept with the other reader atoms, so the reset is one step */
const startedForAtom = atom("")
const BAR_HEIGHT = 56
/** The row above the slider at the end of a chapter */
const END_ROW_HEIGHT = 64
/** The bar is dark in both appearances, so what stands on it is light in both */
const ON_BAR = "#fff"
const ON_BAR_MUTED = "rgba(255,255,255,0.7)"
const BAR_EASE = { duration: 240 }

export function MangaReader() {
    const source = useAtomValue(__manga_readerSourceAtom)
    const currentChapter = useAtomValue(__manga_selectedChapterAtom)
    if (!source || !currentChapter) return null
    return <Reader source={source} />
}

function Reader({ source }: { source: MangaReaderSource }) {
    const colors = useThemeColors()
    const { entry, chapterContainer } = source
    const t = useTr()
    const serverStatus = useServerStatus()
    const insets = useSafeAreaInsets()
    // the extension host stays bound while the reader is open (its image server serves the pages); no effect without it
    React.useEffect(() => {
        void holdHost().catch(() => undefined)
        return () => void releaseHost().catch(() => undefined)
    }, [])
    const window = useWindowDimensions()
    const isTablet = useIsTabletScreen()
    const reduceMotion = useReducedMotion()
    const [currentChapter, setCurrentChapter] = useAtom(__manga_selectedChapterAtom)
    const [currentPageIndex, setCurrentPageIndex] = useAtom(__manga_currentPageIndexAtom)
    const setCurrentMapIndex = useSetAtom(__manga_currentPaginationMapIndexAtom)
    const [isLastPage, setIsLastPage] = useAtom(__manga_isLastPageAtom)
    const readingMode = useAtomValue(__manga_readingModeAtom)
    const effectiveMode = useEffectiveReadingMode()
    const readingDirection = useAtomValue(__manga_readingDirectionAtom)
    const [paginationMap, setPaginationMap] = useAtom(__manga_paginationMapAtom)
    const [hiddenBar, setHideBar] = useAtom(__manga_hiddenBarAtom)
    const setSettingsOpen = useSetAtom(__manga_readerSettingsOpenAtom)
    const keepScreenOn = useAtomValue(__manga_keepScreenOnAtom)
    const readerBackground = useAtomValue(__manga_readerBackgroundAtom)
    const readerBrightness = useAtomValue(__manga_readerBrightnessAtom)
    const [resumeLocations, setResumeLocations] = useAtom(__manga_resumeLocationsAtom)
    const incognito = useIncognito()
    const setScrollSignal = useSetAtom(__manga_scrollSignalAtom)
    const { getChapterPageUrl, getChapterPageHeaders, isReady } = useMangaReaderUtils()
    useEntryReaderSettings(entry.mediaId)

    const close = React.useCallback(() => setCurrentChapter(undefined), [setCurrentChapter])
    // the settings sheet answers Back itself (it opened later); then Back closes the reader
    useCloseOnBack(true, close)

    // Phones turn sideways for an explicit double page; tablets are never turned
    React.useEffect(() => {
        if (!shouldForceLandscape(readingMode, isTablet)) return
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {})
        return () => releaseOrientation()
    }, [readingMode, isTablet])

    // Keep the screen on while a chapter is open; the lock is taken again when the app comes back
    React.useEffect(() => {
        if (!keepScreenOn) return
        const tag = "seanime-manga-reader"
        void activateKeepAwakeAsync(tag)
        const sub = AppState.addEventListener("change", state => { if (state === "active") void activateKeepAwakeAsync(tag) })
        return () => {
            sub.remove()
            void deactivateKeepAwake(tag)
        }
    }, [keepScreenOn])

    // The controls come back for every chapter, the settings close with the reader
    React.useEffect(() => () => {
        setHideBar(false)
        setSettingsOpen(false)
    }, [setHideBar, setSettingsOpen])

    React.useEffect(() => {
        setResumeLocations(prev => cleanupMangaResumeLocations(prev))
    }, [setResumeLocations])

    const { data: pageContainer, isLoading: pageContainerLoading, isError: pagesFailed, refetch: retryPages } = useGetMangaEntryPages({
        mediaId: entry.media?.id ?? entry.mediaId,
        chapterId: currentChapter?.chapterId,
        provider: currentChapter?.provider,
        // 4.3.0: the reader pairs the pages itself (chapter-reader.ts), so the same pages serve every mode and turning a
        // tablet in "Automatic" does not load the chapter again
        doublePage: false,
    })

    const { previousChapter, nextChapter, goToChapter } = useHandleChapterPagination(entry.mediaId, chapterContainer)

    // Chapter numbers of the list (the progress compares against them)
    const chapterNumber = React.useMemo(() => {
        const found = chapterContainer.chapters?.find(ch => ch.id === currentChapter?.chapterId)
        return getChapterNumberFromChapter(found?.chapter ?? currentChapter?.chapterNumber ?? "")
    }, [chapterContainer.chapters, currentChapter])
    const shouldUpdateProgress = shouldUpdateMangaProgress(chapterNumber, entry.listData?.progress)
    const total = useMangaChapterTotal(entry.mediaId, entry.media?.chapters, entry.listData?.progress)
    const { mutate: updateProgress, isPending: isUpdatingProgress } = useUpdateMangaProgress(entry.mediaId)
    const handleUpdateProgress = (goToNext: boolean) => {
        if (!shouldUpdateProgress || isUpdatingProgress) return
        updateProgress({
            chapterNumber,
            mediaId: entry.mediaId,
            malId: entry.media?.idMal || undefined,
            // AniList's own count: the server completes the entry with it
            totalChapters: entry.media?.chapters || 0,
        }, { onSuccess: () => { if (goToNext) goToChapter("next") } })
    }

    // "Load the page again": the addresses may have run out, so the core asks the source anew instead of giving the kept ones
    const refreshPages = React.useCallback(() => {
        if (!currentChapter || !pageContainer || pageContainer.isDownloaded) return
        forgetMangaPages(currentChapter.provider, entry.media?.id ?? entry.mediaId, currentChapter.chapterId)
        void retryPages()
    }, [currentChapter, pageContainer, entry.media?.id, entry.mediaId, retryPages])

    // pages that are already here stay when loading them again fails (offline)
    const pageContainerError = pagesFailed && !pageContainer
    const pagesReady = !pageContainerLoading && !pageContainerError

    // Resume: open at the saved page of this chapter, then save the place while reading
    const mediaKey = String(entry.mediaId)
    const chapterKey = currentChapter ? `${currentChapter.mediaId}:${currentChapter.provider}:${currentChapter.chapterId}` : ""
    const saved = resumeLocations[mediaKey]
    const restoresSaved = !!currentChapter && saved?.chapterId === currentChapter.chapterId && saved?.provider === currentChapter.provider
    const [startPage, setStartPage] = React.useState(0)
    const [startFor, setStartFor] = React.useState("")
    const [restoredFor, setRestoredFor] = React.useState("")
    const [draggedPage, setDraggedPage] = React.useState<number | null>(null)
    if (startFor !== chapterKey) {
        // a new chapter: not read, at its saved page or the first
        setStartFor(chapterKey)
        setStartPage(restoresSaved && saved ? saved.pageIndex : 0)
        setRestoredFor("")
        setDraggedPage(null)
    }
    // 4.3.1: the start state is set before the pages are laid out (`started`). Pages from the cache used to mount the
    // reader in the same commit, its effects ran first, and this reset then put the step back to 0 and saved page 1 as the
    // place; the "last page" of the chapter before reached the next one and "Auto update" marked it read at once.
    const [startedFor, setStartedFor] = useAtom(startedForAtom)
    const started = !!chapterKey && startedFor === chapterKey
    React.useEffect(() => {
        const start = chapterStartState(startPage)
        setIsLastPage(start.isLastPage)
        setCurrentPageIndex(start.currentPageIndex)
        setCurrentMapIndex(start.currentMapIndex)
        setPaginationMap(start.paginationMap)
        setStartedFor(chapterKey)
    }, [chapterKey, startPage, setIsLastPage, setCurrentPageIndex, setCurrentMapIndex, setPaginationMap, setStartedFor])
    // closed, the reader forgets it: the same chapter opened again starts over
    React.useEffect(() => () => setStartedFor(""), [setStartedFor])

    // Auto update: once per chapter, only when it is read (last page / end of the strip)
    const lastUpdatedChapter = React.useRef<string | null>(null)
    const autoUpdate = !!serverStatus?.settings?.manga?.mangaAutoUpdateProgress
    React.useEffect(() => {
        // incognito mode: no progress to AniList (the core refuses it too, core/settings/incognito.ts)
        if (!currentChapter || !shouldAutoSaveProgress({ enabled: autoUpdate, incognito, chapterId: currentChapter.chapterId, chapterKey, startedFor,
            shouldUpdate: shouldUpdateProgress, pagesReady, isLastPage, lastSavedChapterId: lastUpdatedChapter.current })) return
        lastUpdatedChapter.current = currentChapter.chapterId
        updateProgress({ chapterNumber, mediaId: entry.mediaId, malId: entry.media?.idMal || undefined, totalChapters: entry.media?.chapters || 0, auto: true })
    }, [incognito, autoUpdate, currentChapter, chapterKey, startedFor, shouldUpdateProgress, pagesReady, isLastPage,
        chapterNumber, entry.mediaId, entry.media?.idMal, entry.media?.chapters, updateProgress])
    // providers can return a different page count between sessions: clamp once the pages are there; saving starts then
    // (the paged reader finds the step of the page itself when it builds its map)
    const pageCount = pageContainer?.pages?.length ?? 0
    const firstPage = Math.min(startPage, Math.max(0, pageCount - 1))
    if (chapterKey && pagesReady && pageCount > 0 && restoredFor !== chapterKey) setRestoredFor(chapterKey)
    React.useEffect(() => {
        if (restoredFor && restoredFor === chapterKey && firstPage !== startPage) setCurrentPageIndex(firstPage)
    }, [restoredFor, chapterKey, firstPage, startPage, setCurrentPageIndex])
    React.useEffect(() => {
        // incognito mode: the page is not kept (no History, no resume)
        if (incognito || !currentChapter || !started || restoredFor !== chapterKey || !pageCount || currentPageIndex < 0 || currentPageIndex > pageCount - 1) return
        setResumeLocations(prev => {
            const location = prev[mediaKey]
            if (location?.chapterId === currentChapter.chapterId && location?.provider === currentChapter.provider && location?.pageIndex === currentPageIndex) return prev
            return cleanupMangaResumeLocations({
                ...prev,
                [mediaKey]: { chapterId: currentChapter.chapterId, provider: currentChapter.provider, pageIndex: currentPageIndex, updatedAt: Date.now(),
                    ...(Number.isFinite(chapterNumber) && chapterNumber > 0 ? { chapterNumber: String(chapterNumber) } : {}) },
            })
        })
    }, [incognito, chapterNumber, currentChapter, chapterKey, started, restoredFor, pageCount, currentPageIndex, mediaKey, setResumeLocations])

    const pageUrl = React.useCallback((index: number) => {
        const page = pageContainer?.pages?.[index]
        if (!page || !isReady) return undefined
        return getChapterPageUrl(page.url, pageContainer?.isDownloaded)
    }, [pageContainer, isReady, getChapterPageUrl])

    // with the area manga on, the headers a page needs go with its picture instead of through the server (§4n)
    const pageHeaders = React.useCallback((index: number) => {
        const page = pageContainer?.pages?.[index]
        return page ? getChapterPageHeaders(page.url, pageContainer?.isDownloaded, page.headers) : undefined
    }, [pageContainer, getChapterPageHeaders])

    const paged = effectiveMode === MangaReadingMode.PAGED || effectiveMode === MangaReadingMode.DOUBLE_PAGE

    // Paged: going on from the last page brings the bar with the way to the next chapter
    const [endFor, setEndFor] = React.useState("")
    const onPastEnd = React.useCallback(() => {
        setEndFor(chapterKey)
        setHideBar(false)
    }, [chapterKey, setHideBar])
    const showEnd = paged && started && pagesReady && isLastPage && endFor === chapterKey

    // The bar and slider slide away when hidden
    const barStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: withTiming(hiddenBar ? BAR_HEIGHT + 64 + (showEnd ? END_ROW_HEIGHT : 0) + insets.bottom : 0, reduceMotion ? { duration: 0 } : BAR_EASE) }],
    }), [hiddenBar, showEnd, insets.bottom, reduceMotion])

    const reversed = readingDirection === MangaReadingDirection.RTL && effectiveMode !== MangaReadingMode.LONG_STRIP
    // 2.0.32 draws the page from the top edge, over the camera cutout (the WebView filled the screen); only the bar is kept free in the long strip;
    // single pages keep their size and the bar lies over them, so showing it never rescales the page
    const readerHeight = window.height - (hiddenBar || paged ? 0 : BAR_HEIGHT + insets.bottom)
    const showSave = started && shouldUpdateProgress && isLastPage && pagesReady
    // the long strip has no "past the end": with nothing left to save, the way on stands where the save button would be
    const showStripEnd = showsStripEnd({ paged, started, isLastPage, pagesReady, shouldUpdate: shouldUpdateProgress, saving: isUpdatingProgress })

    // dragging the slider only shows the page; the reader goes there once it is let go, not to every page on the way
    const shownPage = draggedPage ?? currentPageIndex
    const pageOfValue = (value: number) => reversed ? pageCount - 1 - value : value
    const changePage = (index: number) => {
        setCurrentPageIndex(index)
        if (paged) setCurrentMapIndex(mapIndexForPage(paginationMap, index))
        else setScrollSignal(n => n + 1)
    }

    const previous = <BarButton label={t("Previous chapter", "Vorheriges Kapitel")} disabled={!previousChapter} onPress={() => goToChapter("previous")}>
        {reversed ? <ChevronRight size={20} color={ON_BAR} /> : <ChevronLeft size={20} color={ON_BAR} />}
    </BarButton>
    const next = <BarButton label={t("Next chapter", "Nächstes Kapitel")} disabled={!nextChapter} onPress={() => goToChapter("next")}>
        {reversed ? <ChevronLeft size={20} color={ON_BAR} /> : <ChevronRight size={20} color={ON_BAR} />}
    </BarButton>

    // the button at the top hangs from the screen's edge; under a status bar or camera it stands free with all its corners
    const hangsFromEdge = insets.top === 0
    const topActionAt = hangsFromEdge ? 0 : insets.top + 8

    return <View style={{ position: "absolute", inset: 0, zIndex: 50, backgroundColor: readerBackground === "gray" ? colors.smSurfaceRaised : READER_BACKGROUNDS[readerBackground] ?? "#000" }}
        accessibilityViewIsModal>
        <View style={{ height: readerHeight }} className="overflow-hidden">
            {pageContainerError ? <View className="flex-1 items-center justify-center p-4">
                <View className="w-full max-w-[416px]">
                    <PhoneEmpty title={t("Pages could not be loaded", "Seiten konnten nicht geladen werden")}
                        text={t("Try again or change the source on the manga's page.", "Versuch es erneut oder wechsle auf der Seite des Manga die Quelle.")}>
                        <Button leftIcon={<RefreshCw size={18} color="#fff" />} onPress={() => void retryPages()}>{t("Try again", "Erneut versuchen")}</Button>
                        <Button intent="secondary" onPress={close}>{t("Close chapter", "Kapitel schließen")}</Button>
                    </PhoneEmpty>
                </View>
            </View> : pageContainerLoading || !pageContainer || !started ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={colors.smTextMuted} size="large" /></View>
                : effectiveMode === MangaReadingMode.LONG_STRIP
                    ? <MangaVerticalReader key={chapterKey} pageContainer={pageContainer} pageUrl={pageUrl} pageHeaders={pageHeaders} onRetry={refreshPages} initialPageIndex={firstPage} width={window.width} height={readerHeight} />
                    : <MangaHorizontalReader key={chapterKey} pageContainer={pageContainer} pageUrl={pageUrl} pageHeaders={pageHeaders} onRetry={refreshPages} width={window.width} height={readerHeight} onPastEnd={onPastEnd} />}
        </View>

        {readerBrightness < 100 && <View pointerEvents="none" style={{ position: "absolute", inset: 0, backgroundColor: "#000", opacity: (100 - readerBrightness) / 100 }} />}

        {/* "Update progress" at the top once the chapter is read */}
        {showSave && <View pointerEvents="box-none" style={{ position: "absolute", top: topActionAt, left: 0, right: 0 }} className="items-center">
            <Button size="lg" className={hangsFromEdge ? "rounded-t-none" : undefined} loading={isUpdatingProgress} onPress={() => handleUpdateProgress(true)}>
                {`${nextChapter ? t("Save and continue", "Speichern und weiter") : t("Save progress", "Fortschritt speichern")} (${chapterNumber} / ${total || "-"})`}
            </Button>
        </View>}

        {showStripEnd && <View pointerEvents="box-none" style={{ position: "absolute", top: topActionAt, left: 0, right: 0 }} className="items-center">
            {nextChapter
                ? <Button size="lg" className={hangsFromEdge ? "rounded-t-none" : undefined} onPress={() => goToChapter("next")}>{t("Next chapter", "Nächstes Kapitel")}</Button>
                : <View className={cn("min-h-12 justify-center bg-[rgba(20,20,22,0.9)] px-4 py-2", hangsFromEdge ? "rounded-b-surface" : "rounded-surface")}>
                    <Text accessibilityLiveRegion="polite" className="text-[15px] font-semibold" style={{ color: ON_BAR }}>{t("That was the last chapter", "Das war das letzte Kapitel")}</Text>
                </View>}
        </View>}

        {/* the controls hidden: a quiet button brings them back */}
        {hiddenBar && <View style={{ position: "absolute", right: 16, bottom: 16 + insets.bottom }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Show reading controls", "Lese-Steuerung einblenden")} onPress={() => setHideBar(false)}
                className="h-12 w-12 items-center justify-center rounded-full border border-white/70 bg-black/40 active:bg-black/60">
                <PanelBottomOpen size={20} color="#fff" />
            </Pressable>
        </View>}

        <Animated.View pointerEvents={hiddenBar ? "none" : "box-none"} style={[{ position: "absolute", left: 0, right: 0, bottom: 0 }, barStyle]}>
            {showEnd && <View style={{ height: END_ROW_HEIGHT }} className="items-center justify-center bg-[rgba(20,20,22,0.9)] px-4">
                {nextChapter
                    ? <Button wrapperClassName="w-full max-w-[416px]" onPress={() => goToChapter("next")}>{t("Next chapter", "Nächstes Kapitel")}</Button>
                    : <Text accessibilityLiveRegion="polite" className="text-[15px] font-semibold" style={{ color: ON_BAR }}>{t("That was the last chapter", "Das war das letzte Kapitel")}</Text>}
            </View>}
            {/* right to left: the first page sits at the right end. `.reader-page-slider`: .5rem + the 32px input + .25rem =
                44dp, the knob's middle 24dp from the top; the 48dp touch row reaches 4dp into the bar below */}
            {pageCount > 1 && <View style={{ height: 44 }} className="bg-[rgba(20,20,22,0.9)] px-4">
                <Slider min={0} max={pageCount - 1} step={1} fromRight={reversed}
                    value={reversed ? pageCount - 1 - Math.min(shownPage, pageCount - 1) : Math.min(shownPage, pageCount - 1)}
                    onValueChange={value => setDraggedPage(pageOfValue(value))}
                    onValueCommit={value => {
                        changePage(pageOfValue(value))
                        setDraggedPage(null)
                    }}
                    accessibilityLabel={`${t(`Page ${shownPage + 1}`, `Seite ${shownPage + 1}`)} / ${pageCount}`} />
            </View>}
            <View style={{ height: BAR_HEIGHT + insets.bottom, paddingBottom: insets.bottom }} className="flex-row items-center gap-2 bg-[rgba(20,20,22,0.96)] px-2">
                <BarButton label={t("Close reader", "Leser schließen")} onPress={close}><X size={16} strokeWidth={2.5} color={ON_BAR} /></BarButton>
                <View accessibilityLabel={t("Chapter", "Kapitel")} className="flex-row items-center gap-1.5">
                    {reversed ? next : previous}
                    <Text className="min-w-14 text-center text-sm font-semibold" style={{ color: ON_BAR, fontVariant: ["tabular-nums"] }}>{t(`Ch. ${currentChapter?.chapterNumber ?? ""}`, `Kap. ${currentChapter?.chapterNumber ?? ""}`)}</Text>
                    {reversed ? previous : next}
                </View>
                <View className="flex-1" />
                {pageCount > 0 && <Text accessibilityLiveRegion="polite" className="px-2 text-[15px] font-semibold" style={{ color: ON_BAR, fontVariant: ["tabular-nums"] }}>
                    {shownPage + 1}{secondPageLabel(paginationMap, shownPage)}<Text className="font-medium" style={{ color: ON_BAR_MUTED }}> / {pageCount}</Text>
                </Text>}
                <BarButton label={t("Reader settings", "Lese-Einstellungen")} onPress={() => setSettingsOpen(true)}><Settings size={20} color={ON_BAR} /></BarButton>
            </View>
        </Animated.View>

        <ChapterReaderSettings />
    </View>
}

function BarButton({ label, disabled, onPress, children }: { label: string, disabled?: boolean, onPress: () => void, children: React.ReactNode }) {
    // 44dp to see, 48dp to touch (hitSlop): the bar keeps its width on a 360dp phone
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={2}
        className={`h-11 w-11 items-center justify-center rounded-full bg-white/10 active:bg-white/20 ${disabled ? "opacity-45" : ""}`}>
        {children}
    </Pressable>
}

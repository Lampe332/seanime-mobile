import type { MangaPages } from "@/api/types"
import { DEFAULT_PAGE_RATIO, pageOfStep, pagedPageSize, pagesLeftToRight, readerTapZone, stepPaginationMap, stepsPastEnd } from "@/features/manga/logic/chapter-reader"
import { useEffectiveReadingMode, useHandleChapterPageStatus, useHydrateMangaPaginationMap } from "@/features/manga/logic/use-chapter-reader"
import {
    mangaCurrentPageIndexAtom,
    mangaCurrentSpreadIndexAtom,
    mangaHiddenBarAtom,
    mangaIsLastPageAtom,
    mangaPageFitAtom,
    mangaPageGapAtom,
    mangaPageGapShadowAtom,
    mangaPageOverflowContainerWidthAtom,
    mangaPageZoomAtom,
    mangaSpreadsAtom,
    mangaReadingDirectionAtom,
    mangaTapToggleControlsAtom,
    MangaPageFit,
    MangaReadingMode,
} from "@/features/manga/logic/manga-chapter-reader.atoms"
import { pageStepToSide } from "@/features/manga/logic/reader-gestures"
import { useReaderGestures } from "@/features/manga/logic/use-reader-gestures"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { ScrollView, View } from "react-native"
import Animated from "react-native-reanimated"
import { ChapterPage } from "./chapter-page"
import { mountedPages } from "./logic/reader-pages"

/*
 * Single and double page mode (chapter-horizontal-reader.tsx): the pages of the current step of the pagination map, a
 * pair side by side in the reading direction (right to left: the first page on the right). The sizes of the loaded
 * pictures go into the map, so a spread shows alone once it has loaded (4.3.0: the core gives no sizes). Tap the outer 40 % to turn, the middle to show or hide
 * the controls; swipe to turn; pinch or double tap to zoom, a finger then moves the page (use-reader-gestures.ts). Fit
 * width, Overflow and Original scroll down a page taller than the screen, the Zoom setting scrolls both ways; while a
 * gesture zoom is on, the finger moves the page instead. The pages of the next step are mounted hidden (the web kept
 * every page so).
 */
export function MangaHorizontalReader({ pageContainer, pageUrl, pageHeaders, onRetry, width, height, onPastEnd }: {
    /** a tap or swipe forward on the last page */
    onPastEnd: () => void
    /** a failed page is loaded again */
    onRetry: () => void
    pageContainer: MangaPages | undefined
    pageUrl: (index: number) => string | undefined
    pageHeaders?: (index: number) => Record<string, string> | undefined
    width: number
    height: number
}) {
    const readingMode = useEffectiveReadingMode()
    const setIsLastPage = useSetAtom(mangaIsLastPageAtom)
    const readingDirection = useAtomValue(mangaReadingDirectionAtom)
    const pageFit = useAtomValue(mangaPageFitAtom)
    const pageGap = useAtomValue(mangaPageGapAtom)
    const pageGapShadow = useAtomValue(mangaPageGapShadowAtom)
    const overflowWidth = useAtomValue(mangaPageOverflowContainerWidthAtom)
    const pageZoom = useAtomValue(mangaPageZoomAtom)
    const setHideBar = useSetAtom(mangaHiddenBarAtom)
    const tapToggleControls = useAtomValue(mangaTapToggleControlsAtom)
    const setCurrentPageIndex = useSetAtom(mangaCurrentPageIndexAtom)
    const paginationMap = useAtomValue(mangaSpreadsAtom)
    const [currentMapIndex, setCurrentMapIndex] = useAtom(mangaCurrentSpreadIndexAtom)
    const [sizes, setSizes] = React.useState<Record<number, { width: number, height: number }>>({})
    const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    const box = React.useRef<React.ComponentRef<typeof View>>(null)

    useHydrateMangaPaginationMap(pageContainer, sizes)
    const { handlePageLoad } = useHandleChapterPageStatus(pageContainer)

    const steps = Object.keys(paginationMap).length
    React.useEffect(() => {
        setIsLastPage(steps > 0 && currentMapIndex === steps - 1)
    }, [currentMapIndex, steps, setIsLastPage])

    const onPaginate = React.useCallback((side: "left" | "right") => {
        if (stepsPastEnd(paginationMap, currentMapIndex, side, readingDirection)) return onPastEnd()
        setCurrentMapIndex(current => stepPaginationMap(paginationMap, current, side, readingDirection))
    }, [paginationMap, currentMapIndex, readingDirection, setCurrentMapIndex, onPastEnd])

    const onTap = React.useCallback((x: number) => {
        const zone = readerTapZone(x, width)
        if (zone !== "middle") onPaginate(zone)
        else if (tapToggleControls) setHideBar(prev => !prev)
    }, [onPaginate, tapToggleControls, setHideBar, width])

    const gestures = useReaderGestures({
        direction: readingDirection,
        settingZoomed: pageZoom !== 1,
        onSwipe: step => onPaginate(pageStepToSide(step, readingDirection)),
        onTap,
    })
    const { reset, updateFrame } = gestures

    const { current, ahead } = mountedPages(paginationMap, currentMapIndex)

    // every page starts unzoomed and at its top; a spread found on the next step must not end the zoom of this one
    const shownPages = current.join()
    React.useEffect(() => {
        reset()
        scroll.current?.scrollTo({ x: 0, y: 0, animated: false })
        updateFrame({ scrollX: 0, scrollY: 0 })
    }, [shownPages, pageContainer?.pages, reset, updateFrame])

    // the page index follows the step
    React.useEffect(() => {
        // no step yet (the map of a chapter just opened): the start page stays (4.3.1)
        const first = pageOfStep(paginationMap, currentMapIndex)
        if (first !== undefined && pageContainer?.pages?.length) setCurrentPageIndex(first)
    }, [currentMapIndex, pageContainer?.pages, paginationMap, setCurrentPageIndex])

    // a pair as it stands on the screen: the first page on the left, right to left on the right
    const leftPage = pagesLeftToRight(current, readingDirection)[0]
    const double = readingMode === MangaReadingMode.DOUBLE_PAGE && current.length === 2
    const doubleAhead = readingMode === MangaReadingMode.DOUBLE_PAGE && ahead.length === 2
    const showShadows = double && pageGap && pageGapShadow && !(pageFit === MangaPageFit.COVER || pageFit === MangaPageFit.TRUE_SIZE)
    const scrolls = pageZoom !== 1 || pageFit === MangaPageFit.COVER || pageFit === MangaPageFit.TRUE_SIZE || pageFit === MangaPageFit.LARGER
    const inner = Math.max(1, width - 32)
    const sizeOf = (index: number, inPair: boolean) => {
        const natural = sizes[index] ?? pageContainer?.pageDimensions?.[index]
        const ratio = natural?.width ? natural.height / natural.width : DEFAULT_PAGE_RATIO
        return pagedPageSize({ fit: pageFit, zoom: pageZoom, overflowWidth, width: inner - (inPair && pageGap ? 8 : 0), height, ratio, naturalWidth: natural?.width ?? 0, double: inPair })
    }
    const pageSizes = current.map(index => sizeOf(index, double))
    const contentWidth = Math.max(width, pageSizes.reduce((sum, size) => sum + size.width, 0) + 32 + (double && pageGap ? 8 : 0))
    const contentHeight = Math.max(height, ...pageSizes.map(size => size.height))
    React.useEffect(() => {
        updateFrame({ width, height, contentWidth, contentHeight })
    }, [updateFrame, width, height, contentWidth, contentHeight])

    const onSize = React.useCallback((index: number, size: { width: number, height: number }) => {
        setSizes(prev => prev[index]?.width === size.width && prev[index]?.height === size.height ? prev : { ...prev, [index]: size })
    }, [])

    const pages = <Animated.View pointerEvents="box-none" style={[{ width: contentWidth, minHeight: contentHeight, transformOrigin: "top left" }, gestures.animatedStyle]}
        // the pages stay in page order, so turning moves no view; right to left the row runs the other way
        className={!double ? "items-center justify-center" : leftPage === current[0] ? "flex-row items-center justify-center" : "flex-row-reverse items-center justify-center"}>
        {[...current, ...ahead].map((index, i) => {
            // the next step waits here at its size, unseen: turning keeps its views and so the decoded pictures
            const waits = i >= current.length
            const inPair = waits ? doubleAhead : double
            const size = sizeOf(index, inPair)
            const isLeft = index === leftPage
            return <View key={`${index}-${pageContainer?.pages?.[index]?.url}`} collapsable={false} pointerEvents={waits ? "none" : "auto"}
                accessibilityElementsHidden={waits} importantForAccessibility={waits ? "no-hide-descendants" : "auto"}
                style={[inPair && pageGap ? { marginHorizontal: 4 } : undefined, waits ? { position: "absolute", left: 0, top: 0, opacity: 0 } : undefined]}>
                <ChapterPage url={pageUrl(index)} headers={pageHeaders?.(index)} index={index} width={size.width} height={size.height}
                    onSize={onSize} onLoaded={handlePageLoad} onRetry={onRetry} waits={waits} zoomed={!waits && gestures.zoomed} />
                {/* the shadow on the inner edge of each page, where the two meet */}
                {showShadows && !waits && <View pointerEvents="none" className="absolute bottom-0 top-0 w-[3%]"
                    style={isLeft ? { right: 0, backgroundImage: "linear-gradient(-90deg, rgba(17,17,17,0.3) 0%, rgba(17,17,17,0) 100%)" }
                        : { left: 0, backgroundImage: "linear-gradient(90deg, rgba(17,17,17,0.3) 0%, rgba(17,17,17,0) 100%)" }} />}
            </View>
        })}
    </Animated.View>

    return <View ref={box} className="flex-1" onLayout={() => box.current?.measureInWindow((x, y) => updateFrame({ left: x, top: y }))} {...gestures.handlers}>
        <ScrollView ref={scroll} scrollEnabled={scrolls && !gestures.zoomed} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
            onScroll={event => updateFrame({ scrollY: event.nativeEvent.contentOffset.y })} scrollEventThrottle={32} contentContainerStyle={{ minHeight: height }}>
            {pageZoom !== 1
                ? <ScrollView horizontal scrollEnabled={!gestures.zoomed} showsHorizontalScrollIndicator={false} nestedScrollEnabled
                    onScroll={event => updateFrame({ scrollX: event.nativeEvent.contentOffset.x })} scrollEventThrottle={32}>{pages}</ScrollView>
                : pages}
        </ScrollView>
    </View>
}

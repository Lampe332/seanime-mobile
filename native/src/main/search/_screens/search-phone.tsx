import { PhoneHeadTray, usePageBottomPad, usePageTop, usePhonePageTint } from "@/components/shared/phone-screen"
import { headSlots, HEAD_ACTIONS_STYLE } from "@/components/shared/page-head"
import { usePageHead } from "@/components/shared/floating-head"
import { usePart } from "@/lib/theme/use-ui-settings"
import { buildSeaQuery } from "@/api/client/requests"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { AL_BaseAnime, AL_BaseManga, AL_ListAnime, AL_ListManga, Anime_EntryLibraryData, Anime_EntryListData, Manga_EntryListData } from "@/api/generated/types"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { Notice, SearchField, TextAction } from "@/components/shared/phone-kit"
import { useSearchOtherSources } from "@/api/hooks/other_sources.hooks"
import { ChipRow, GridBones, PhoneCoverCard, PhoneEmpty, PhoneSection, useGridColumns, useLastData, useOfflineAware } from "@/components/shared/phone-cards"
import { gridRowWidth } from "@/components/shared/cover-layout"
import { Button } from "@/components/ui/button/button"
import { swapIn } from "@/components/ui/core/animations"
import { cn } from "@/components/ui/core/styling"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Heading, Muted, Text } from "@/components/ui/text/text"
import { useDebounce } from "@/hooks/use-debounce"
import { type Translate, useAppLanguage, useTr } from "@/lib/app-language"
import { numberRun } from "@/lib/i18n/format"
import { swapTiming } from "@/lib/motion"
import { sizes } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { searchBesideTabs, TABLET_SEARCH_MAX_WIDTH, TABLET_SEGMENT_WIDTH } from "@/lib/tablet-ui"
import { __anilist_userAnimeListDataAtom } from "@/main/_atoms/anilist.atoms"
import { getAnimeLibraryEntryAtom } from "@/main/_atoms/anime-library-collection.atoms"
import { getMangaCollectionEntryAtom } from "@/main/_atoms/manga-collection.atoms"
import { serverAuthTokenAtom } from "@/main/_atoms/server-status.atoms"
import { HomeHeaderAction } from "@/main/_features/home/home-mobile-header"
import { useLibraryExplorer } from "@/main/_features/library-explorer/library-explorer.atoms"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { __mangaLibrary_latestChapterNumbersAtom } from "@/main/manga/_lib/handle-manga-collection"
import {
    activeSearchSort,
    clearSearchFilters,
    nextSearchPage,
    nextSwapFrom,
    removeSearchFilter,
    resultCardFacts,
    SEARCH_DEFAULTS,
    SEARCH_PAGE_SIZE,
    searchAnnouncement,
    type SearchFilterChip,
    searchFilterChips,
    searchParamsKey,
    type SearchPhoneState,
    searchSortChips,
    searchStateFromParams,
    searchTitle,
    type SearchType,
    searchVariables,
    selectSearchSort,
    switchSearchType,
    type TitleSort,
    titleMatchesFirst,
    uniqueMedia,
    unseenCount,
    withSearchFilters,
    freshSearchState,
    withSearchTitle,
    withoutAnilistMatches,
} from "@/main/search/_lib/search-phone"
import { withoutRecentSearch, withRecentSearch } from "@/main/search/_lib/recent-searches"
import { SearchPhoneFilters } from "@/main/search/_screens/search-phone-filters"
import { atomWithStorage } from "@/lib/storage"
import History from "lucide-react-native/icons/rotate-ccw-clock"
import { FlashList, type FlashListRef } from "@shopify/flash-list"
import { useInfiniteQuery } from "@tanstack/react-query"
import { atom, useAtom, useAtomValue } from "jotai"
import ArrowLeft from "lucide-react-native/icons/arrow-left"
import ArrowUp from "lucide-react-native/icons/arrow-up"
import { router } from "expo-router"
import { useOnFreshOpen } from "@/lib/nav/fresh-open"
import FolderOpen from "lucide-react-native/icons/folder-open"
import Library from "lucide-react-native/icons/library"
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal"
import Star from "lucide-react-native/icons/star"
import X from "lucide-react-native/icons/x"
import { useFocusEffect } from "expo-router"
import React from "react"
import { AccessibilityInfo, ActivityIndicator, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type TextInputInstance, useWindowDimensions, View } from "react-native"
import Animated from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"

type Media = AL_BaseAnime | AL_BaseManga
type StoredSearch = {
    state: SearchPhoneState
    /** The link params the search came from (with the stamp of the tap that sent them) */
    applied: string | null
}

/** The phone's own search: kept across pages for the app session (a restart starts fresh), like the desktop atom. */
const searchPhoneAtom = atom<StoredSearch>({ state: SEARCH_DEFAULTS, applied: null })

/** The last searches on this device (recent-searches.ts), kept across starts */
const recentSearchesAtom = atomWithStorage<string[]>("sea-search-recent", [])

export type SearchLinkParams = Record<string, string | string[] | undefined>

/*
 * Android phone Search tab (search-phone.tsx + search-phone.css) in the Home / Manga language: the type, the search field,
 * sort chips, the active filters as removable chips and the results as an endlessly loading cover grid (one FlashList,
 * so only the covers near the screen are drawn); the other filters live in a sheet.
 *
 * Sort while typing (known 2.0.33 bug, see search-phone.ts `titleSort`): a title search has its own order with "Best
 * match" first; any other chip then orders the matches by itself and the browse sort is left alone.
 *
 * "Custom sources" sits on the results head once such an extension is installed. The tab stays mounted, so Back from an entry page lands on the same results without a scroll memory.
 */
export function SearchPhone({ params }: { params: SearchLinkParams }) {
    const colors = useThemeColors()
    const t = useTr()
    const language = useAppLanguage()
    const serverStatus = useServerStatus()
    const adultAllowed = !!serverStatus?.settings?.anilist?.enableAdultContent
    // with a custom-source extension the results head links its screen (search-phone.tsx `data-search-custom-sources`)
    const insets = useSafeAreaInsets()
    const top = usePageTop()
    const pageTint = usePhonePageTint()
    const barHeight = useNavBarHeight()
    const { rail, isTablet, window } = useTabletLayout()
    const pageBottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const { height } = useWindowDimensions()
    const offlineAware = useOfflineAware()

    const [stored, setStored] = useAtom(searchPhoneAtom)
    // A link with search params replaces the search when it arrives (Discover's "See all" stamps each tap with `at`);
    // without params the last search stays. The arriving search is used right away, so the first frame neither shows nor
    // fetches the old one.
    const linkParams = React.useMemo(() => ({ get: (key: string) => {
        const value = params[key]
        return value == null ? null : Array.isArray(value) ? value.join(",") : value
    } }), [params])
    const paramsKey = searchParamsKey(linkParams)
    const arrivalKey = paramsKey ? `${paramsKey}#${linkParams.get("at") ?? ""}` : ""
    const arriving = React.useMemo(() => !arrivalKey || stored.applied === arrivalKey ? null : searchStateFromParams(linkParams, adultAllowed),
        [arrivalKey, stored.applied, linkParams, adultAllowed])
    React.useEffect(() => {
        if (arriving) setStored({ state: arriving, applied: arrivalKey })
    }, [arriving, arrivalKey, setStored])
    const state = arriving ?? stored.state
    const update = React.useCallback((change: (state: SearchPhoneState) => SearchPhoneState) => setStored(prev => {
        const next = change(prev.state)
        return next === prev.state ? prev : { ...prev, state: next }
    }), [setStored])

    // The typed text lives in SearchTitleInput, so a keystroke re-renders only the field, not this screen and its list;
    // the title reaches the state after a pause (Enter and clearing at once), a title from a link replaces the field.
    const inputRef = React.useRef<TextInputInstance>(null)
    const [fieldEmpty, setFieldEmpty] = React.useState(state.title === "")
    const commitTitle = React.useCallback((title: string) => update(current => withSearchTitle(current, title)), [update])
    // A result opens over this screen, which stays mounted: the field lets go of the focus when the screen does (SearchField)
    // The magnifier of Home and Discover stamps its link (searchHeadLink): each tap puts the typing into the field, the
    // first one once the screen has slid in (the keyboard rising inside the page transition shared its frames: first
    // open on the tablet 28 % janky), a later one on the mounted screen at the same delay
    // R17 (Stresstest 22): opened anew (More, a magnifier; not Back from a result) the field starts empty, the last term
    // waits under Recent (it was remembered when the screen was left); a link's own title stays
    useOnFreshOpen(() => update(current => freshSearchState(current, linkParams.get("q"))))
    const focusStamp = linkParams.get("focus")
    React.useEffect(() => {
        if (!focusStamp) return
        const timer = setTimeout(() => inputRef.current?.focus(), swapTiming(isTablet).duration)
        return () => clearTimeout(timer)
    }, [focusStamp, isTablet])

    // The query follows the state one render later: a sort or filter tap first draws its chip, then (interruptible) the
    // new results, instead of both in one long frame
    const queryState = React.useDeferredValue(state)
    const variables = React.useMemo(() => searchVariables(queryState, adultAllowed), [queryState, adultAllowed])
    const searchKey = JSON.stringify([queryState.type, variables])
    const results = useSearchResults(queryState.type, variables)
    const current = React.useMemo(() => results.data ? { type: queryState.type, key: searchKey, pages: results.data.pages } : undefined,
        [results.data, searchKey, queryState.type])
    const last = useLastData(current)
    // While a new search of the same type loads, the previous results stay (dimmed) instead of bones.
    const shown = current ?? (last?.type === queryState.type && !results.isError ? last : undefined)
    const stale = !current && !!shown
    const items = React.useMemo(() => uniqueMedia<Media>((activeSearchSort(queryState) === "SEARCH_MATCH"
        ? titleMatchesFirst<Media>(shown?.pages as never, queryState.title) : shown?.pages) as never), [shown?.pages, queryState])
    const canLoadMore = !stale && !!results.hasNextPage && !results.isFetchNextPageError

    // A search is remembered when it is sent with Enter or when the screen is left over its results (a result opened)
    const [recent, setRecent] = useAtom(recentSearchesAtom)
    const remember = React.useCallback((term: string) => setRecent(list => withRecentSearch(list, term)), [setRecent])
    const foundTitle = React.useRef("")
    const found = !stale && items.length ? state.title : ""
    React.useEffect(() => {
        foundTitle.current = found
    }, [found])
    useFocusEffect(React.useCallback(() => () => {
        if (foundTitle.current) remember(foundTitle.current)
    }, [remember]))
    const searchRecent = (term: string) => {
        commitTitle(term)
        remember(term)
        inputRef.current?.blur()
    }
    const loadMore = () => {
        if (!results.isFetchingNextPage) void results.fetchNextPage({ cancelRefetch: false })
    }

    // Screen readers hear how each new search turned out (a failure is an alert of its own), not every further page.
    const announce = React.useEffectEvent(() => {
        if (current) AccessibilityInfo.announceForAccessibility(searchAnnouncement(t, current.type, items.length, !!results.hasNextPage))
    })
    const currentKey = current?.key
    React.useEffect(() => {
        if (currentKey) announce()
    }, [currentKey])

    // The filter sheet edits a draft that applies when it closes (Show results, Back, ✕): one new search, not one per tap.
    const [sheetOpen, setSheetOpen] = React.useState(false)
    const [draft, setDraft] = React.useState(state)
    const onSheetChange = (open: boolean) => {
        if (open) setDraft(state)
        else update(current => withSearchFilters(current, draft))
        setSheetOpen(open)
    }

    const chips = searchFilterChips(t, state, adultAllowed)
    const removeFilter = (id: string) => update(current => removeSearchFilter(current, id))
    const clearFilters = () => update(clearSearchFilters)
    const title = state.title.trim()
    const sort = activeSearchSort(state)

    // The grid: columns from the content width (onLayout), the cards are the cells' width
    // starts at the width the column will have (window less rail or capped at 1152, less the 16dp gutters), so the first
    // frame already has its grid; onLayout only corrects it (from 0 the grid came one layout pass late)
    const [contentWidth, setContentWidth] = React.useState(() => (rail ? window.width - sizes.tabletRail : Math.min(window.width, 1152)) - 32)
    const grid = useGridColumns(contentWidth)
    // titles AniList does not have (TVmaze), under their own heading after the results; anime only
    const others = useSearchOtherSources(title, state.type === "anime")
    const otherMedia = others.data?.Page?.media
    // a title AniList's results already have stays out: the AniList one keeps the list and tracking
    const otherItems = React.useMemo(() => (state.type === "anime" && title && otherMedia
        ? withoutAnilistMatches(otherMedia.filter(Boolean) as Media[], items)
        : undefined), [state.type, title, otherMedia, items])
    const gutter = 16
    const beside = searchBesideTabs(rail, contentWidth)

    const list = React.useRef<FlashListRef<Media>>(null)
    const [farDown, setFarDown] = React.useState(false)
    // the scroll reports every 100 ms; the screen re-renders only when "far down" flips
    const farDownRef = React.useRef(false)
    const onScroll = React.useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const next = event.nativeEvent.contentOffset.y > height * 2
        if (next === farDownRef.current) return
        farDownRef.current = next
        setFarDown(next)
    }, [height])
    const cellType = shown?.type ?? state.type
    // the dimming of stale results comes from a context: a new sort or filter redraws only the cells' wrappers, not the cards
    const renderItem = React.useCallback(({ item, index }: { item: Media, index: number }) => (
        <ResultSlot media={item} index={index} type={cellType} width={grid.width} paddingHorizontal={grid.gap / 2} paddingBottom={grid.rowGap} />
    ), [grid.gap, grid.rowGap, grid.width, cellType])

    let body: React.ReactNode = null
    if (!shown && results.isError) {
        body = <Notice text={offlineAware(["The search failed.", "Die Suche ist fehlgeschlagen."],
            ["No internet connection, so the search failed.", "Keine Internetverbindung, deshalb ist die Suche fehlgeschlagen."])}>
            <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void results.refetch()} />
        </Notice>
    } else if (!shown || (stale && !items.length)) {
        body = contentWidth ? <GridBones label={t("Searching…", "Suche läuft …")} contentWidth={contentWidth} /> : null
    } else if (!items.length) {
        // several genres narrow down (AND), which the chips alone do not tell
        const allGenres = state.genres.length > 1 ? t("Titles must have every selected genre.", "Titel müssen alle gewählten Genres haben.") : ""
        const text = chips.length && title ? t(`Nothing matches “${title}” with these filters.`, `Mit diesen Filtern passt nichts zu „${title}“.`)
            : chips.length ? t("Try fewer filters.", "Versuch es mit weniger Filtern.")
                : title ? t(`Nothing on AniList matches “${title}”.`, `Auf AniList passt nichts zu „${title}“.`) : undefined
        body = <PhoneEmpty title={searchAnnouncement(t, state.type, 0, false)}
            text={allGenres && text ? (title ? `${text} ${allGenres}` : `${allGenres} ${text}`) : text}>
            {chips.length > 0 && <Button intent="secondary" onPress={clearFilters}>{t("Clear filters", "Filter zurücksetzen")}</Button>}
            {!!title && <Button intent="secondary" onPress={() => {
                commitTitle("")
                inputRef.current?.focus()
            }}>{t("Try other words", "Anderen Suchbegriff versuchen")}</Button>}
        </PhoneEmpty>
    }
    const gridItems = body ? EMPTY : items
    // The first results of a search come in over a few frames: the rows the screen shows under the head first, then one
    // more row per frame (S22 trace 26.11., "naruto": all cells in one commit, 114–133 ms JS, a 34 ms frame; 27.11., first
    // open: the rest of the draw range in the second frame, 38–40 ms on the UI thread).
    // Only when the grid had no cards before; new results over dimmed ones reuse the mounted cells.
    const showing = gridItems.length > 0
    const [wasShowing, setWasShowing] = React.useState(showing)
    const [stagedRows, setStagedRows] = React.useState(0)
    // New results over shown cards (a sort chip, a filter, a typed title) reach the mounted cells a few rows per frame: the
    // rows under the head first, the cells further down keep their dimmed card until their turn (S22 26.11., sort chip:
    // every cell's new card in one commit, 37–48 ms on the UI thread)
    // The cards before come from here, not from each cell: a cell keeping its card in state set it again on every recycle
    // while scrolling (a second render per cell, S22 27.11.: Search's first open 36–46 % janky)
    const shownKey = shown?.key
    const [seen, setSeen] = React.useState({ key: shownKey, items: gridItems, type: cellType })
    const [swap, setSwap] = React.useState<Swap>(NO_SWAP)
    if (shownKey !== seen.key || gridItems !== seen.items || cellType !== seen.type) {
        setSeen({ key: shownKey, items: gridItems, type: cellType })
        if (shownKey !== seen.key) {
            setSwap(wasShowing && showing && !stale && seen.items.length
                ? { from: nextSwapFrom(0, grid.columns * SWAP_ROWS, gridItems.length), before: seen.items, type: seen.type }
                : NO_SWAP)
        }
    }
    const swapping = swap.from !== Infinity
    const swapLength = gridItems.length
    React.useEffect(() => {
        if (!swapping) return
        const frame = requestAnimationFrame(() => setSwap(current => {
            const from = nextSwapFrom(current.from, grid.columns * SWAP_ROWS, swapLength)
            return from === Infinity ? NO_SWAP : { ...current, from }
        }))
        return () => cancelAnimationFrame(frame)
    }, [swapping, swap.from, swapLength, grid.columns])
    if (showing !== wasShowing) {
        setWasShowing(showing)
        setStagedRows(showing ? FIRST_ROWS : 0)
    }
    const firstBatch = stagedRows > 0 && stagedRows * grid.columns < gridItems.length
    if (stagedRows && !firstBatch) setStagedRows(0)
    React.useEffect(() => {
        if (!firstBatch) return
        const frame = requestAnimationFrame(() => setStagedRows(rows => rows && rows < STAGED_ROWS ? rows + 1 : 0))
        return () => cancelAnimationFrame(frame)
    }, [stagedRows, firstBatch])
    const listItems = firstBatch ? gridItems.slice(0, grid.columns * stagedRows) : gridItems

    const filterButton = <HomeHeaderAction icon={SlidersHorizontal} label={t("Filter", "Filter")} dot={chips.length > 0} onPress={() => onSheetChange(true)}
                            accessibilityLabel={chips.length ? `${t("Filters", "Filter")}, ${chips.length} ${t("active", "aktiv")}` : t("Filters", "Filter")} />
    // part "headers": Classic keeps the tab head, New the large title with the floating Back, tray and filter (Stresstest 1/22)
    const pageHead = usePageHead({
        title: t("Search", "Suche"), subtitle: searchTitle(t, state), actions: filterButton, tray: true,
        classic: (
            <View className="flex-row flex-wrap items-center justify-between gap-x-2 pt-1">
                {/* R17 (V20): Classic gets Back to where Search was opened from, as New's floating head */}
                <View className="-ml-2">
                    <Button intent="icon" accessibilityLabel={t("Back", "Zurück")} onPress={() => router.canGoBack() ? router.back() : router.replace("/discover")}>
                        <ArrowLeft size={22} color={colors.smText} />
                    </Button>
                </View>
                <Heading className="min-w-0 flex-1">{t("Search", "Suche")}</Heading>
                {/* the buttons overhang the title's line, so this head is as tall as Discover's (page-head.ts) */}
                <View className="-mr-2 flex-row items-center" style={HEAD_ACTIONS_STYLE}>
                    <PhoneHeadTray />
                    {filterButton}
                </View>
                <Muted className="mt-[3px] w-full" style={{ fontVariant: ["tabular-nums"] }}>{searchTitle(t, state)}</Muted>
            </View>
        ),
    })
    const newHead = headSlots(usePart("headers")).floating

    const header = (
        <View className="gap-6 pb-3">
            {pageHead.head}

            {/* Anime / manga first, then the field, as on My lists; on a wide tablet side by side (r16, Nick 10.11., not in 2.0.33) */}
            <View className="gap-3">
                <View className={cn(beside && "flex-row items-center gap-3")}>
                    <View className={cn(rail && !beside && "w-full max-w-[416px]", beside && "shrink")} style={beside ? { width: TABLET_SEGMENT_WIDTH } : undefined}>
                        <Tabs variant="segment" value={state.type} onValueChange={type => update(current => switchSearchType(current, type as SearchType))}
                            items={[{ value: "anime", label: t("Anime", "Anime") }, { value: "manga", label: t("Manga", "Manga") }]} />
                    </View>
                    <View className={cn(!beside && "mt-3")} style={beside ? { flex: 1, maxWidth: TABLET_SEARCH_MAX_WIDTH } : undefined}>
                        <SearchTitleInput title={state.title} onCommit={commitTitle} onEmptyChange={setFieldEmpty} onSubmit={text => {
                            commitTitle(text)
                            remember(text)
                        }} inputRef={inputRef} autoFocus={false}
                            placeholder={state.type === "anime" ? t("Search anime", "Anime suchen") : t("Search manga", "Manga suchen")} />
                    </View>
                </View>
                {fieldEmpty && recent.length > 0 && <RecentSearches list={newHead} t={t} terms={recent} onSearch={searchRecent}
                    onRemove={term => setRecent(list => withoutRecentSearch(list, term))} onClear={() => setRecent([])} />}
                <ChipRow label={t("Sort by", "Sortieren nach")} selected={[sort]}
                    chips={searchSortChips(state.type, !!title).map(option => ({ value: option.value, label: t(option.en, option.de) }))}
                    onSelect={value => update(current => selectSearchSort(current, value as TitleSort))} />
                {chips.length > 0 && <ActiveFilters t={t} chips={chips} onRemove={removeFilter} onClear={clearFilters} />}
            </View>

            <PhoneSection title={t("Results", "Treffer")}
                count={!stale && items.length ? numberRun(`${items.length}${canLoadMore || results.isFetchingNextPage ? "+" : ""}`, language) : undefined}
                
                note={title && !!items.length && sort === "SEARCH_MATCH" ? t("Best matches first", "Beste Treffer zuerst") : undefined}>
                {body}
            </PhoneSection>
        </View>
    )

    // One button for loading more, loading and trying a failed page again; at the end "That's all".
    const loading = results.isFetchingNextPage
    const failed = results.isFetchNextPageError && !loading
    const footer = body ? null : canLoadMore || loading || failed ? (
        <View className="items-center gap-2 pt-1">
            {failed && <Text accessibilityRole="alert" className="text-center text-sm leading-[21px] text-sm-text-muted">
                {offlineAware(["More results could not be loaded.", "Weitere Treffer konnten nicht geladen werden."],
                    ["No internet connection, so no more results could be loaded.", "Keine Internetverbindung, deshalb konnten keine weiteren Treffer geladen werden."])}
            </Text>}
            {loading ? (
                <View accessibilityRole="progressbar" className="min-h-12 min-w-48 flex-row items-center justify-center gap-2 px-5">
                    <ActivityIndicator size="small" color={colors.smTextMuted} />
                    <Text className="text-[15px] font-medium text-sm-text-muted">{t("Loading more…", "Weitere Treffer werden geladen …")}</Text>
                </View>
            ) : <Button intent="secondary" wrapperClassName="min-w-48" onPress={loadMore}>{failed ? t("Try again", "Erneut versuchen") : t("Load more", "Mehr laden")}</Button>}
        </View>
    ) : !stale ? <Text className="min-h-12 py-3 text-center text-sm text-sm-text-muted"
        // next to the rail a short last row stays at the start of a wide grid: the note centres under its cards
        style={rail ? { width: gridRowWidth(gridItems.length, grid, contentWidth) } : undefined}>{t("That's all", "Das war alles")}</Text> : null
    const otherSources = otherItems?.length ? (
        <PhoneSection title={t("More sources", "Weitere Quellen")} count={otherItems.length} className="pt-6"
            note={t("Titles from TVmaze that AniList does not have", "Titel von TVmaze, die AniList nicht hat")}>
            <View className="flex-row flex-wrap" style={{ marginHorizontal: -grid.gap / 2 }}>
                {otherItems.map(media => <View key={media.id} style={{ paddingHorizontal: grid.gap / 2, paddingBottom: grid.rowGap }}>
                    <OtherSourceCard media={media} width={grid.width} />
                </View>)}
            </View>
        </PhoneSection>
    ) : null

    return (
        <View className="flex-1">
            {/* the page tint of the phone tabs (the tablet's ground carries its own) */}
            {!rail && <View pointerEvents="none" className="absolute inset-x-0 top-0 h-[568px]"
                style={{ backgroundImage: pageTint }} />}
            <View className={cn("w-full flex-1", !rail && "max-w-[1152px] self-center")} style={{ paddingHorizontal: gutter }}
                onLayout={event => setContentWidth(event.nativeEvent.layout.width - gutter * 2)}>
                <StaleContext value={stale}>
                <SwapContext value={swap}>
                <FlashList
                    ref={list}
                    data={listItems}
                    keyExtractor={cellKey}
                    numColumns={grid.columns}
                    renderItem={renderItem}
                    ListHeaderComponent={<View style={{ paddingHorizontal: grid.gap / 2 }}>{header}</View>}
                    // not under the short first batch: "That's all" or the TVmaze cards would flash up in that frame
                    ListFooterComponent={firstBatch ? null : <View style={{ paddingHorizontal: grid.gap / 2 }}>{footer}{otherSources}</View>}
                    // The next page loads before the end comes into view; "Load more" stays for screen readers.
                    onEndReached={() => {
                        // the short first batch is not the end of the list
                        if (canLoadMore && !loading && !firstBatch) void results.fetchNextPage()
                    }}
                    onEndReachedThreshold={1}
                    onScroll={onScroll}
                    scrollEventThrottle={100}
                    // New results start where the page is; FlashList's default would scroll to keep an old cover in place
                    maintainVisibleContentPosition={{ disabled: true }}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    showsVerticalScrollIndicator={false}
                    style={{ marginHorizontal: -grid.gap / 2 }}
                    contentContainerStyle={{ paddingTop: top, paddingBottom: pageBottom }}
                />
                </SwapContext>
                </StaleContext>
            </View>
            {pageHead.overlay}
            {/* After two screens of results, a button above the bottom bar goes back to the field, sort and filters */}
            {farDown && (
                <Animated.View entering={swapIn(isTablet)} style={{ bottom: (rail ? 16 : barHeight + 16) + insets.bottom }} className="absolute right-4">
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Back to top", "Nach oben")}
                        onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
                        className="h-12 w-12 items-center justify-center rounded-full bg-sm-surface-control active:bg-sm-line-strong">
                        <ArrowUp size={22} color={colors.smText} />
                    </Pressable>
                </Animated.View>
            )}
            <SearchPhoneFilters open={sheetOpen} onOpenChange={onSheetChange} draft={draft} onDraft={setDraft} adultAllowed={adultAllowed} />
        </View>
    )
}

const EMPTY: Media[] = []
/** rows of cards in the first commit of new results: what a phone shows under the search head (S22: about 1.5 rows) */
const FIRST_ROWS = 2
/** Rows that come in one per frame after them; past these the list's draw range is full and the rest costs no views */
const STAGED_ROWS = 8
/** rows of cells per frame that take their new card when new results replace shown ones */
const SWAP_ROWS = 1
/** A cell is its place in the grid (results are only appended): keyed by title, FlashList handed the mounted cells to other
 * places when new results came, so every cell rendered another card in the first commit (S22 27.11.: 38–43 ms frame per sort chip) */
const cellKey = (_media: Media, index: number) => String(index)

/** AniList pages of the search, 48 at a time; the server caches each page for ten minutes. */
function useSearchResults(type: SearchType, variables: ReturnType<typeof searchVariables>) {
    const password = useAtomValue(serverAuthTokenAtom)
    return useInfiniteQuery({
        queryKey: ["search-phone", type, variables],
        initialPageParam: 1,
        queryFn: ({ pageParam }) => buildSeaQuery<AL_ListAnime | AL_ListManga>({
            endpoint: type === "anime" ? API_ENDPOINTS.ANILIST.AnilistListAnime.endpoint : API_ENDPOINTS.MANGA.AnilistListManga.endpoint,
            method: "POST",
            data: { ...variables, page: pageParam, perPage: SEARCH_PAGE_SIZE },
            password,
        }),
        getNextPageParam: nextSearchPage,
        // Back from an entry page shows the loaded pages again instead of asking AniList for each of them.
        staleTime: 5 * 60 * 1000,
    })
}

/**
 * The active filters as removable chips ("Remove Action" for screen readers) in one sideways row, and one way to clear
 * them all at its end. Unlike the chosen sort they sit on the raised surface with the accent only on their ✕.
 */
function ActiveFilters({ t, chips, onRemove, onClear }: { t: Translate, chips: SearchFilterChip[], onRemove: (id: string) => void, onClear: () => void }) {
    const colors = useThemeColors()
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={t("Active filters", "Aktive Filter")}
            className="-mx-4 grow-0" contentContainerClassName="items-center gap-2 px-4">
            {chips.map(chip => (
                <Pressable key={chip.id} accessibilityRole="button" accessibilityLabel={t(`Remove ${chip.name}`, `${chip.name} entfernen`)} onPress={() => onRemove(chip.id)}
                    className="min-h-12 max-w-[80vw] flex-row items-center gap-1.5 rounded-full bg-sm-surface-raised py-1 pl-4 pr-3 active:bg-sm-surface-control">
                    {chip.kind === "minScore" && <Star size={16} color={colors.smTextMuted} />}
                    <Text numberOfLines={1} className="shrink text-sm font-semibold leading-[18px]">{chip.label}</Text>
                    <X size={16} color={colors.smAccent} />
                </Pressable>
            ))}
            <View className="-ml-1"><TextAction label={t("Clear filters", "Filter zurücksetzen")} onPress={onClear} /></View>
        </ScrollView>
    )
}

/** The search field with its own text: typing re-renders this alone; the title is committed after a 400 ms pause */
function SearchTitleInput({ title, onCommit, onSubmit, onEmptyChange, inputRef, autoFocus, placeholder }: {
    title: string
    onCommit: (title: string) => void
    onSubmit: (text: string) => void
    onEmptyChange: (empty: boolean) => void
    inputRef: React.RefObject<TextInputInstance | null>
    autoFocus: boolean
    placeholder: string
}) {
    const [input, setInput] = React.useState(title)
    const [shownTitle, setShownTitle] = React.useState(title)
    if (title !== shownTitle) {
        setShownTitle(title)
        if (title.trim() !== input.trim()) setInput(title)
    }
    const debouncedInput = useDebounce(input, 400)
    React.useEffect(() => {
        onCommit(debouncedInput)
    }, [debouncedInput, onCommit])
    const empty = input === ""
    React.useEffect(() => {
        onEmptyChange(empty)
    }, [empty, onEmptyChange])
    const onInput = (value: string) => {
        setInput(value)
        if (value) return
        onCommit("")
        // The ✕ goes away with the words; the field keeps the focus (and the keyboard) for new ones.
        inputRef.current?.focus()
    }
    return <SearchField value={input} onChangeText={onInput} onSubmit={() => onSubmit(input)} inputRef={inputRef} autoFocus={autoFocus} placeholder={placeholder} />
}

/** The last searches under the empty field: a tap searches again, the ✕ forgets one, "Clear" all (recent-searches.ts) */
function RecentSearches({ t, terms, onSearch, onRemove, onClear, list }: {
    t: Translate, terms: string[], onSearch: (term: string) => void, onRemove: (term: string) => void, onClear: () => void
    /** New (Stresstest 22): a "Recent" list as iOS 27's search, so an old word does not look like a running filter chip */
    list?: boolean
}) {
    const colors = useThemeColors()
    if (list) return (
        <View accessibilityLabel={t("Recent searches", "Letzte Suchen")}>
            <View className="min-h-10 flex-row items-center justify-between">
                <Text className="text-[15px] font-semibold text-sm-text-muted">{t("Recent", "Zuletzt gesucht")}</Text>
                <View className="-mr-2"><TextAction label={t("Clear", "Leeren")} onPress={onClear} /></View>
            </View>
            {terms.slice(0, 5).map(term => (
                <View key={term} className="min-h-12 flex-row items-center">
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Search ${term}`, `${term} suchen`)} onPress={() => onSearch(term)}
                        className="min-h-12 flex-1 flex-row items-center gap-3 rounded-xl active:bg-sm-surface-control">
                        <History size={18} color={colors.smTextMuted} />
                        <Text numberOfLines={1} className="shrink text-base">{term}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Remove ${term} from recent searches`, `${term} aus den letzten Suchen entfernen`)}
                        onPress={() => onRemove(term)} className="-mr-3 min-h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                        <X size={16} color={colors.smTextMuted} />
                    </Pressable>
                </View>
            ))}
        </View>
    )
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("Recent searches", "Letzte Suchen")}
            keyboardShouldPersistTaps="handled" className="-mx-4 grow-0" contentContainerClassName="items-center gap-2 px-4">
            {terms.map(term => (
                <View key={term} className="min-h-12 max-w-[80vw] flex-row items-center overflow-hidden rounded-full bg-sm-surface-raised">
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Search ${term}`, `${term} suchen`)} onPress={() => onSearch(term)}
                        className="min-h-12 shrink flex-row items-center gap-1.5 py-1 pl-4 pr-1 active:bg-sm-surface-control">
                        <History size={16} color={colors.smTextMuted} />
                        <Text numberOfLines={1} className="shrink text-sm font-semibold leading-[18px]">{term}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Remove ${term} from recent searches`, `${term} aus den letzten Suchen entfernen`)}
                        onPress={() => onRemove(term)} className="min-h-12 w-12 items-center justify-center active:bg-sm-surface-control">
                        <X size={16} color={colors.smTextMuted} />
                    </Pressable>
                </View>
            ))}
            <View className="-ml-1"><TextAction label={t("Clear", "Leeren")} onPress={onClear} /></View>
        </ScrollView>
    )
}

/** What the collections know about a result (list status, progress, score, local files), read per cell from the atoms. */
/** Whether the shown results belong to the search before (a new one loads): their cells are dimmed. */
const StaleContext = React.createContext(false)

/** A switch of new results over shown cards: from index `from` on, the cells still show their card of `before` */
type Swap = { from: number, before: readonly Media[], type: SearchType }
const NO_SWAP: Swap = { from: Infinity, before: [], type: "anime" }
/** From which cell index on the cells still show their card before (new results reach them a few rows per frame) */
const SwapContext = React.createContext<Swap>(NO_SWAP)

/** A grid cell: dimmed while its results are stale, and until its turn in a switch it keeps its card before, dimmed too */
function ResultSlot({ media, index, type, width, paddingHorizontal, paddingBottom }: {
    media: Media
    index: number
    type: SearchType
    width: number
    paddingHorizontal: number
    paddingBottom: number
}) {
    const stale = React.use(StaleContext)
    const swap = React.use(SwapContext)
    const before = index >= swap.from ? swap.before[index] : undefined
    const waiting = !!before && before.id !== media.id
    return <View style={{ paddingHorizontal, paddingBottom, opacity: stale || waiting ? 0.45 : 1 }}>
        <ResultCell media={waiting ? before : media} type={waiting ? swap.type : type} width={width} />
    </View>
}

export const ResultCell = React.memo(function ResultCell({ media, type, width }: { media: Media, type: SearchType, width: number }) {
    const serverStatus = useServerStatus()
    const { showAnimeUnwatchedCount, showMangaUnreadCount } = useThemeSettings()
    const chapters = useAtomValue(__mangaLibrary_latestChapterNumbersAtom)
    // List data as MediaEntryCard finds it: the AniList collection first, then the local library; manga from the manga collection.
    const animeListData = useAtomValue(__anilist_userAnimeListDataAtom)
    // the collections' id indexes (one lookup, not a walk through every list per cell)
    const animeEntry = useAtomValue(getAnimeLibraryEntryAtom(media.id))
    const mangaCollectionEntry = useAtomValue(getMangaCollectionEntryAtom(media.id))
    const libraryEntry = type === "anime" ? animeEntry : undefined
    const mangaEntry = type === "manga" ? mangaCollectionEntry : undefined
    const libraryData: Anime_EntryLibraryData | undefined = libraryEntry?.libraryData
    const listData: Anime_EntryListData | Manga_EntryListData | undefined = type === "anime" ? animeListData[String(media.id)] ?? libraryEntry?.listData : mangaEntry?.listData
    const unseen = unseenCount(type, media, listData, { anime: showAnimeUnwatchedCount, manga: showMangaUnreadCount, library: libraryData, chapters })
    return <ResultCard media={media} type={type} width={width} blurAdult={!!serverStatus?.settings?.anilist?.blurAdultContent}
        listData={listData} local={!!libraryData?.mainFileCount} sharedPath={libraryData?.sharedPath} unseen={unseen} />
})

/**
 * A result: progress (else airing / upcoming) and episodes left or new chapters on the cover; under the title the list
 * status and year in the accent, else season or form and year, with a mark for local files and the user's own score.
 */
function ResultCard({ media, type, width, blurAdult, listData, local, sharedPath, unseen }: {
    media: Media
    type: SearchType
    width: number
    blurAdult: boolean
    listData: Anime_EntryListData | Manga_EntryListData | undefined
    local: boolean
    /** the title's folder in the local library */
    sharedPath?: string
    unseen: number
}) {
    const colors = useThemeColors()
    const t = useTr()
    const facts = resultCardFacts(t, type, media, listData, { unseen, local })
    const total = type === "anime" ? (media as AL_BaseAnime).episodes : (media as AL_BaseManga).chapters
    const progress = listData?.status !== "COMPLETED" && listData?.progress && total ? { value: listData.progress, total } : undefined
    const { openDirInLibraryExplorer } = useLibraryExplorer()
    // "Open in library explorer" for a title with local files, at its folder (search-phone.tsx onExplorer)
    const menuItems = React.useMemo(() => sharedPath ? [{ id: "explorer", label: t("Open in library explorer", "Im Bibliotheks-Explorer öffnen"), icon: FolderOpen,
        onPress: () => openDirInLibraryExplorer(sharedPath) }] : undefined, [sharedPath, openDirInLibraryExplorer, t])
    return <PhoneCoverCard media={media} type={type} width={width} blurAdult={blurAdult} progress={progress} badge={facts.badge} badgeFirst={facts.badgeFirst} tag={facts.tag} ownScore={facts.score}
        meta={facts.meta} metaTone={facts.onList ? "accent" : undefined} label={facts.label} menuItems={menuItems}
        metaIcon={local ? <View className="mr-1"><Library size={12} color={facts.onList ? colors.smAccent : colors.smTextSubtle} /></View> : undefined} />
}

/** A title of TVmaze (negative id): its source and year under the title; no list or library marks, AniList has no entry */
function OtherSourceCard({ media, width }: { media: Media, width: number }) {
    const year = media.startDate?.year
    return <PhoneCoverCard media={media} type="anime" width={width} blurAdult={false} meta={["TVmaze", year].filter(Boolean).join(" · ")} />
}

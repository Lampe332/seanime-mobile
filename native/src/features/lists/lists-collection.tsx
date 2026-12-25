import { MEDIA_STATUS_LABELS } from "@/features/media/logic/media-labels"
import { usePageBottomPad, usePageTop, usePullRefresh, PageTint } from "@/components/shared/phone-screen"
import type { AnilistAnime } from "@/api/types"
import { useFullAnimeLists, useAnimeListTags } from "@/api/hooks/anilist.hooks"
import { useAnilistMangaLists, useMangaListTags } from "@/api/hooks/manga.hooks"
import { useMalStatus } from "@/api/hooks/mal.hooks"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { FORMAT_LABELS, Notice, SearchField, TextAction } from "@/components/shared/phone-kit"
import { ChipRow } from "@/components/shared/chip-row"
import { GridBones } from "@/components/shared/cover-bones"
import { useGridColumns } from "@/components/shared/cover-sizes"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { SEASON_LABELS } from "@/features/media/logic/media-labels"
import { useOfflineAware } from "@/hooks/use-offline-aware"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover/popover"
import { type Translate, useAppLanguage, useTr } from "@/lib/language/app-language"
import { useNavPillReport } from "@/lib/nav/fresh-open"
import { useRouter } from "@/lib/nav/navigation"
import { atomWithStorage } from "@/lib/storage"
import { useThemeColors } from "@/lib/theme/appearance"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { searchBesideTabs } from "@/lib/device/tablet-ui"
import { animeLibraryCollectionAtom } from "@/state/anime-library-collection.atoms"
import { usePlayNext } from "@/state/playback.atoms"
import { useServerStatus } from "@/state/use-server-status"
import {
    countActiveFilters, DEFAULT_LISTS_SORTING, emptyListText, EMPTY_LISTS_FILTERS, filterPhoneLists, listDataOf, getListFacts, getPhoneLists,
    getStatusTabs, type ListEntry, type ListsFilters, type ListType, pickStatus, searchPhoneLists, validSorting,
} from "@/features/lists/logic/lists-phone"
import { genreLabel } from "@/features/discover/logic/discover-phone"
import { ListsFilterSheet } from "@/features/lists/lists-phone-filters"
import { pickRandom } from "@/features/lists/logic/random-pick"
import { ListsAction, ListsHeader } from "@/features/lists/lists-phone-header"
import { usePageHead } from "@/components/shared/floating-head"
import { AnilistMediaEntrySheet } from "@/features/media/anilist-media-entry-sheet"
import { AnilistSyncBar } from "@/features/anilist/anilist-sync"
import { mangaLibraryLatestChapterNumbersAtom } from "@/features/manga/logic/use-manga-collection"
import { getMangaEntryUnreadState } from "@/features/manga/logic/manga-unread"
import { FlashList, type FlashListRef } from "@shopify/flash-list"
import { atom, useAtom, useAtomValue } from "jotai"
import ArrowUp from "lucide-react-native/icons/arrow-up"
import Shuffle from "lucide-react-native/icons/shuffle"
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical"
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal"
import React from "react"
import { Pressable, View } from "react-native"
import Animated from "react-native-reanimated"
import { useSwapStyle } from "@/components/ui/core/swap"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { formatNumber } from "@/lib/i18n/format"
import { MyShowsRow } from "@/features/home/my-shows-row"
import { type SeriesGroup, type SeriesItem } from "@/features/media/logic/series-groups"
import { useSeriesAverageExclusions, useSeriesGroups } from "@/features/media/logic/use-series-groups"
import { SeriesSheet } from "@/features/lists/lists-phone-series"
import { listsSlots, tileCoverWidth } from "@/features/lists/logic/lists-layout"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { type LibraryInfo, ListTile, GroupCard, ListCard } from "@/features/lists/lists-cards"


const statusAtoms = {
    anime: atomWithStorage<string>("sea-mobile-lists-status-anime", "CURRENT"),
    manga: atomWithStorage<string>("sea-mobile-lists-status-manga", "CURRENT"),
}
const sortAtoms = {
    anime: atomWithStorage<string>("sea-mobile-lists-sort-anime", DEFAULT_LISTS_SORTING),
    manga: atomWithStorage<string>("sea-mobile-lists-sort-manga", DEFAULT_LISTS_SORTING),
}
// Filters and the search last for the session.
const filterAtoms = { anime: atom<ListsFilters>(EMPTY_LISTS_FILTERS), manga: atom<ListsFilters>(EMPTY_LISTS_FILTERS) }
const searchAtoms = { anime: atom(""), manga: atom("") }

/** Search shows once a list is long enough to need it. */
const SEARCH_FROM = 8
/** From this length the grid ends with a way back up to the lists. */
const TOP_FROM = 12

/** Minute clock for "Ep 7 in 2 h". */
function useNow() {
    const [now, setNow] = React.useState(() => Date.now())
    React.useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60_000)
        return () => clearInterval(timer)
    }, [])
    return now
}

type CollectionProps = { type: ListType, typeSwitch: React.ReactNode, refreshButton: React.ReactNode, statsButton: React.ReactNode, swapOnMount: boolean, onRefresh: () => Promise<unknown> }

export function ListsCollection({ type, typeSwitch, refreshButton, statsButton, swapOnMount, onRefresh }: CollectionProps) {
    const language = useAppLanguage()
    const reportPill = useNavPillReport()
    const colors = useThemeColors()
    const t = useTr()
    const router = useRouter()
    const serverStatus = useServerStatus()
    const { data: malStatus } = useMalStatus()
    const ts = useThemeSettings()
    const insets = useSafeAreaInsets()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    const pageBottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const offlineAware = useOfflineAware()
    const showAdult = !!serverStatus?.settings?.anilist?.enableAdultContent
    const blurAdult = !!serverStatus?.settings?.anilist?.blurAdultContent
    const animeQuery = useFullAnimeLists()
    const mangaQuery = useAnilistMangaLists()
    const animeTags = useAnimeListTags()
    const mangaTags = useMangaListTags()
    const query = type === "anime" ? animeQuery : mangaQuery
    const tagQuery = type === "anime" ? animeTags : mangaTags
    const tagMap = tagQuery.data

    const [filters, setFilters] = useAtom(filterAtoms[type])
    const [search, setSearch] = useAtom(searchAtoms[type])
    const [storedSort, setSort] = useAtom(sortAtoms[type])
    const [storedStatus, setStoredStatus] = useAtom(statusAtoms[type])
    const [sheetOpen, setSheetOpen] = React.useState(false)
    const sort = validSorting(storedSort)
    const typedSearch = React.useDeferredValue(search)
    const now = useNow()

    // Unread chapters as on the Manga tab: known once Home or Manga loaded the sources' chapter numbers.
    const mangaChapters = useAtomValue(mangaLibraryLatestChapterNumbersAtom)
    const showUnread = type === "manga" && !!ts.showMangaUnreadCount
    const unreadOf = React.useCallback((entry: ListEntry) => {
        if (!showUnread) return 0
        const state = getMangaEntryUnreadState(entry.media!.id, entry.progress ?? 0, mangaChapters.latestChapterNumbers,
            mangaChapters.storedProviders, mangaChapters.storedFilters)
        return state.known ? state.unread : 0
    }, [showUnread, mangaChapters])

    const lists = React.useMemo(() => getPhoneLists(query.data?.MediaListCollection?.lists, showAdult), [query.data, showAdult])
    const filtered = React.useMemo(() => filterPhoneLists(type, lists, filters, sort, showAdult, tagMap), [type, lists, filters, sort, showAdult, tagMap])
    const shown = React.useMemo(() => searchPhoneLists(filtered, typedSearch), [filtered, typedSearch])
    // Series groups (setting groupSeriesInLists): the parts of one series with the same status share a card.
    // Grouped over the status lists only; a custom list keeps every title on its own. The filtered lists are what the tabs
    // show; the whole ones only join their parts. The tabs count titles, not cards, so they add up to the header and match
    // the stats ("48" on the tab beside "50 planned" looked like two titles were missing).
    const allStatus = React.useMemo(() => lists.filter(list => !list.custom).flatMap(list => list.entries), [lists])
    const shownStatus = React.useMemo(() => shown.filter(list => !list.custom).flatMap(list => list.entries), [shown])
    const { items: groupItems, grouped } = useSeriesGroups(shownStatus, allStatus, query.dataUpdatedAt)
    const tabs = React.useMemo(() => getStatusTabs(type, lists, shown), [type, lists, shown])

    // No "All lists" grid: one grid of every list repeats the titles of custom lists and hides their status. Instead
    // a new search follows its hits: when the shown list has none, the first list that has some shows instead, and
    // the remembered list returns once the search is cleared. A tap on a tab always shows that tab.
    const searchKey = typedSearch.trim().toLowerCase()
    const [follow, setFollow] = React.useState<{ key: string, status: string | null }>({ key: "", status: null })
    const remembered = pickStatus(storedStatus, tabs)
    let followed = follow
    if (follow.key !== searchKey && tabs.length > 0) {
        const current = follow.status && tabs.some(tab => tab.value === follow.status) ? follow.status : remembered
        const hits = (value: string | null) => tabs.find(tab => tab.value === value)?.count ?? 0
        const target = !searchKey || hits(current) > 0 ? current : tabs.find(tab => tab.count > 0)?.value ?? current
        followed = { key: searchKey, status: searchKey && target !== remembered ? target : null }
        setFollow(followed)
    }
    const status = followed.status && tabs.some(tab => tab.value === followed.status) ? followed.status : remembered
    // a new status (or a new type, which builds this list anew) lets the covers rise in (useSwap / usePhoneViewSwap)
    const swapStyle = useSwapStyle(status ?? "", { onMount: swapOnMount })
    const selectStatus = (value: string) => {
        setStoredStatus(value)
        setFollow({ key: searchKey, status: null })
    }

    const entries = React.useMemo(() => shown.find(list => list.key === status)?.entries ?? [], [shown, status])
    const custom = !!tabs.find(tab => tab.value === status)?.custom
    const items = React.useMemo<SeriesItem<ListEntry>[]>(() => grouped && !custom
        ? groupItems.filter(item => item.status === status)
        : entries.map(entry => ({ kind: "single", key: `entry-${entry.media!.id}`, entry, status: entry.status ?? "" })),
    [grouped, custom, groupItems, status, entries])
    const [openGroup, setOpenGroup] = React.useState<SeriesGroup<ListEntry> | null>(null)
    const closeGroup = React.useCallback(() => setOpenGroup(null), [])
    // a card's "Edit": the sheet stands here, as its card is recycled and leaves the list with a new status
    const [editEntry, setEditEntry] = React.useState<ListEntry | null>(null)
    const { excluded } = useSeriesAverageExclusions()
    // "Random": a title of the shown list (after filter and search), never the same one twice in a row
    const pickable = React.useMemo(() => entries.flatMap(entry => entry?.media?.id ? [entry.media.id] : []), [entries])
    const lastPick = React.useRef<number | null>(null)
    const openRandom = () => {
        const id = pickRandom(pickable, Math.random, lastPick.current)
        if (id == null) return
        lastPick.current = id
        router.push(type === "anime" ? `/entry?id=${id}` : `/manga/entry?id=${id}`)
    }
    const facts = React.useMemo(() => getListFacts(type, lists, now, unreadOf), [type, lists, now, unreadOf])
    const activeFilters = countActiveFilters(type, filters, showAdult)
    const selectedTab = tabs.find(tab => tab.value === status)
    const hitTab = tabs.find(tab => tab.count > 0)

    // "Continue" starts the next episode on the anime page
    const { setPlayNext } = usePlayNext()
    const latest = React.useRef({ router, setPlayNext })
    React.useEffect(() => { latest.current = { router, setPlayNext } })
    const onContinue = React.useCallback((mediaId: number) => {
        const { router, setPlayNext } = latest.current
        setPlayNext(mediaId, () => router.push(`/entry?id=${mediaId}`))
    }, [])

    const library = useAtomValue(animeLibraryCollectionAtom)
    const libraryOf = React.useMemo(() => {
        const map = new Map<number, LibraryInfo>()
        for (const entry of (library?.lists ?? []).flatMap(list => list.entries ?? [])) {
            if (!entry?.libraryData && !entry?.nakamaLibraryData) continue
            const files = !!entry.nakamaLibraryData?.mainFileCount || !!entry.libraryData?.mainFileCount
            map.set(entry.mediaId, {
                local: !!entry.libraryData,
                unwatched: files ? entry.nakamaLibraryData?.unwatchedCount ?? entry.libraryData?.unwatchedCount ?? 0 : null,
            })
        }
        return map
    }, [library])

    // A finished request without a list (no AniList user on the server, a plugin hook) is an empty list, not an endless load.
    const loading = query.isPending
    const failed = query.isError && !query.data
    const ready = !loading && !failed
    const count = (value: number) => formatNumber(value, language)
    const factsText = loading ? t("Loading your list…", "Deine Liste wird geladen …")
        : failed ? t("Not loaded", "Nicht geladen")
            : [
                (type === "anime" ? t(`${count(facts.total)} anime`, `${count(facts.total)} Anime`) : t(`${count(facts.total)} manga`, `${count(facts.total)} Manga`)),
                facts.total > 0 && (type === "anime" ? t(`${count(facts.current)} watching`, `${count(facts.current)} am Schauen`)
                    : t(`${count(facts.current)} reading`, `${count(facts.current)} am Lesen`)),
                facts.fresh > 0 && (type === "anime" ? t(`${count(facts.fresh)} with new episodes`, `${count(facts.fresh)} mit neuen Folgen`)
                    : t(`${count(facts.fresh)} with new chapters`, `${count(facts.fresh)} mit neuen Kapiteln`)),
            ].filter(Boolean).join(" · ")

    const list = React.useRef<FlashListRef<SeriesItem<ListEntry>>>(null)
    // the same top as every page (page-top.ts)
    const topPadding = usePageTop()
    const refreshControl = usePullRefresh(onRefresh, topPadding)
    // Where the switch, search and pills start: "Back to top" and a focused search scroll there, not to the title.
    const controlsY = React.useRef(0)
    const searchY = React.useRef(0)
    const toControls = React.useCallback(() => list.current?.scrollToOffset({ offset: Math.max(0, topPadding + controlsY.current - 12), animated: true }), [topPadding])

    const resetFilters = () => {
        setFilters(EMPTY_LISTS_FILTERS)
        setSearch("")
    }
    const retry = () => {
        void query.refetch()
        void tagQuery.refetch()
    }
    const filterLabel = activeFilters > 0 ? t(`Filter and sort, ${activeFilters} active`, `Filtern und sortieren, ${activeFilters} aktiv`)
        : t("Filter and sort", "Filtern und sortieren")

    const [contentWidth, setContentWidth] = React.useState(0)
    const grid = useGridColumns(contentWidth)
    // part "lists": its one switch point; New sets every cover on a tile and fills the chosen status with the accent
    const slots = listsSlots(usePart("lists"))
    const glass = useGlassParts()
    const coverWidth = tileCoverWidth(grid.width, slots)
    const gutter = 16

    let body: React.ReactNode = null
    if (failed) {
        body = <Notice text={offlineAware(
            type === "anime" ? ["Your anime list could not be loaded.", "Deine Anime-Liste konnte nicht geladen werden."]
                : ["Your manga list could not be loaded.", "Deine Manga-Liste konnte nicht geladen werden."],
            type === "anime" ? ["No internet connection, so your anime list could not be loaded.", "Keine Internetverbindung, deshalb konnte deine Anime-Liste nicht geladen werden."]
                : ["No internet connection, so your manga list could not be loaded.", "Keine Internetverbindung, deshalb konnte deine Manga-Liste nicht geladen werden."])}>
            <TextAction label={t("Try again", "Erneut versuchen")} onPress={retry} />
        </Notice>
    } else if (loading) {
        // Search and list bones: the grid starts where it will once the list is there.
        body = <View className="gap-3">
            <View className="h-12 rounded-full bg-sm-surface-raised" />
            <View className="h-12 w-3/4 rounded-full bg-sm-surface-raised" />
            {!!contentWidth && <GridBones label={t("Loading your list", "Deine Liste wird geladen")} contentWidth={contentWidth} />}
        </View>
    } else if (facts.total === 0) {
        body = <PhoneEmpty title={type === "anime" ? t("Your anime list is empty", "Deine Anime-Liste ist leer") : t("Your manga list is empty", "Deine Manga-Liste ist leer")}
            text={emptyListText(t, type, serverStatus?.user?.isSimulated ? "device" : malStatus?.listService === "mal" ? "mal" : "anilist")}>
            <Button onPress={() => router.push(type === "anime" ? "/discover" : `/discover?type=manga&at=${Date.now()}`)}>
                {type === "anime" ? t("Discover anime", "Anime entdecken") : t("Discover manga", "Manga entdecken")}
            </Button>
            <Button intent="secondary" onPress={() => router.push(type === "anime" ? "/search" : `/search?type=manga&at=${Date.now()}`)}>{t("Search", "Suchen")}</Button>
        </PhoneEmpty>
    } else if (!items.length) {
        // Hits in another list: say where they are and go there; none at all: say so and reset.
        body = hitTab && selectedTab
            ? <PhoneEmpty title={t(`No results in ${t(...selectedTab.label)}`, `Keine Treffer in „${t(...selectedTab.label)}“`)}
                text={t("Filter and search apply to every list. The numbers on the lists show where the results are.",
                    "Filter und Suche gelten für alle Listen. Die Zahlen an den Listen zeigen, wo es Treffer gibt.")}>
                <Button onPress={() => selectStatus(hitTab.value)}>
                    {t(`Show ${t(...hitTab.label)} (${hitTab.count})`, `„${t(...hitTab.label)}“ anzeigen (${hitTab.count})`)}
                </Button>
                <Button intent="secondary" onPress={resetFilters}>{t("Reset", "Zurücksetzen")}</Button>
            </PhoneEmpty>
            : <PhoneEmpty title={!activeFilters ? (type === "anime" ? t("No anime match the search", "Keine Anime passen zur Suche") : t("No manga match the search", "Keine Manga passen zur Suche"))
                : type === "anime" ? t("No anime match the filter", "Keine Anime passen zum Filter") : t("No manga match the filter", "Keine Manga passen zum Filter")}
                text={t("Filter and search apply to every list.", "Filter und Suche gelten für alle Listen.")}>
                <Button intent="secondary" onPress={resetFilters}>{t("Reset", "Zurücksetzen")}</Button>
            </PhoneEmpty>
    }

    const showSearch = ready && (facts.total >= SEARCH_FROM || !!search)
    const beside = !!typeSwitch && showSearch && searchBesideTabs(rail, contentWidth)

    // 24dp under the chips: the grid is a block of its own, not part of the controls
    const headActions = (
        <>
            {refreshButton}
            <ListsAction icon={SlidersHorizontal} label={t("Filter", "Filter")} accessibilityLabel={filterLabel} dot={activeFilters > 0}
                disabled={!ready || facts.total === 0} onPress={() => setSheetOpen(true)} />
            {statsButton}
            {/* "Random" opens a title at once, so it waits in the ⋮ menu with its full name instead of a bare icon */}
            {!body && pickable.length >= 2 ? <Popover>
                <PopoverTrigger asChild>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("More actions", "Weitere Aktionen")}
                        className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                        <EllipsisVertical size={22} color={colors.smTextMuted} />
                    </Pressable>
                </PopoverTrigger>
                <PopoverContent align="end">
                    <PopoverClose asChild>
                        <Pressable accessibilityRole="menuitem" onPress={openRandom}
                            accessibilityHint={t("Opens a random title from this list", "Öffnet einen zufälligen Titel aus dieser Liste")}
                            className="min-h-12 flex-row items-center gap-3 rounded-[10px] px-3 active:bg-sm-surface-control">
                            <Shuffle size={18} color={colors.smTextMuted} />
                            <Text className="text-[15px]">{t("Random title", "Zufälliger Titel")}</Text>
                        </Pressable>
                    </PopoverClose>
                </PopoverContent>
            </Popover>
                // its place stays free, so the buttons beside it never move with the list
                : (!ready || facts.total > 0) && <View className="h-12 w-12" />}
        </>
    )
    // part "headers": Classic is the page's own head, New the title here and the buttons floating over the grid
    const { head, overlay } = usePageHead({
        classic: <ListsHeader title={t("My lists", "Meine Listen")} facts={factsText}>{headActions}</ListsHeader>,
        title: t("My lists", "Meine Listen"), subtitle: factsText, actions: headActions, tray: true,
    })
    const header = (
        <View className="gap-6 pb-6">
            {head}
            <AnilistSyncBar className="-mt-3" />
            {/* own TVmaze titles are anime: the row belongs to the Anime tab only */}
            {type === "anime" && <MyShowsRow />}
            {(!!typeSwitch || (ready && tabs.length > 0)) && (
                <View className="gap-3" onLayout={event => { controlsY.current = event.nativeEvent.layout.y }}>
                    {/* on a wide tablet the field stands beside Anime | Manga (searchBesideTabs); the row is the
                        first of the controls, so the field's own y (0) still adds up for the scroll below */}
                    {(!!typeSwitch || showSearch) && <View className={cn(beside && "flex-row items-center gap-3")}>
                        {typeSwitch}
                        {showSearch && (
                            <View className={cn(!beside && !!typeSwitch && "mt-3")} style={beside ? { flex: 1 } : undefined}
                                onLayout={event => { searchY.current = beside ? 0 : event.nativeEvent.layout.y }}>
                                {/* Focusing the search scrolls it to the top, so the hits show above the keyboard. */}
                                <SearchField value={search} onChangeText={setSearch}
                                    onFocus={() => list.current?.scrollToOffset({ offset: Math.max(0, topPadding + controlsY.current + searchY.current - 12), animated: true })}
                                    placeholder={type === "anime" ? t("Search your anime", "Deine Anime durchsuchen") : t("Search your manga", "Deine Manga durchsuchen")} />
                            </View>
                        )}
                    </View>}
                    {tabs.length > 0 && <ChipRow label={t("List status", "Listenstatus")} selected={status ? [status] : []} onSelect={selectStatus}
                        chips={tabs.map(tab => ({ value: tab.value, label: t(...tab.label), count: tab.count }))} fill={slots.fillChosen} />}
                    {ready && activeFilters > 0 && (
                        <View className="-my-1.5 flex-row items-center gap-2">
                            <Text numberOfLines={1} className="min-w-0 flex-1 text-[13px] text-sm-text-muted">
                                {t("Filtered:", "Gefiltert:")} {activeFilterNames(t, type, filters, showAdult).join(", ")}
                            </Text>
                            <View className="-mr-2"><TextAction label={t("Reset", "Zurücksetzen")} onPress={resetFilters} /></View>
                        </View>
                    )}
                </View>
            )}
            {body}
        </View>
    )

    const footer = !body && items.length > TOP_FROM ? (
        <View className="items-center pt-2">
            <Button intent="text" leftIcon={<ArrowUp size={18} color={colors.smAccent} />} onPress={toControls}>{t("Back to top", "Nach oben")}</Button>
        </View>
    ) : null

    // one renderItem while nothing it reads changes: a new function makes FlashList redraw every mounted cell
    const tilePad = slots.tilePad
    const showUnwatched = type === "anime" && !!ts.showAnimeUnwatchedCount
    const { gap, rowGap } = grid
    const renderItem = React.useCallback(({ item }: { item: SeriesItem<ListEntry> }) => (
        <Animated.View style={[{ paddingHorizontal: gap / 2, paddingBottom: rowGap }, swapStyle]}>
            <ListTile tilePad={tilePad} glass={glass}>{item.kind === "group"
                ? <GroupCard type={type} group={item} width={coverWidth} blurAdult={blurAdult} now={now} excluded={excluded}
                    libraryOf={libraryOf} showUnwatched={showUnwatched} unreadOf={unreadOf} onOpen={setOpenGroup} />
                : <ListCard type={type} entry={item.entry} width={coverWidth} blurAdult={blurAdult}
                    // Only covers of running shows need the clock ("Ep 7 in 2 h").
                    now={type === "anime" && (item.entry.media as AnilistAnime).nextAiringEpisode ? now : 0}
                    library={type === "anime" ? libraryOf.get(item.entry.media!.id) : undefined} showUnwatched={showUnwatched}
                    unread={type === "manga" && item.entry.status === "CURRENT" ? unreadOf(item.entry) : 0} onContinue={onContinue} onEdit={setEditEntry} />}</ListTile>
        </Animated.View>
    ), [gap, rowGap, swapStyle, tilePad, glass, type, coverWidth, blurAdult, now, excluded, libraryOf, showUnwatched, unreadOf, onContinue])

    return (
        <View className="flex-1">
            {/* the page tint of the phone tabs (the tablet's ground carries its own) */}
            <PageTint />
            <View className={cn("w-full flex-1", !rail && "max-w-[1152px] self-center")} style={{ paddingHorizontal: gutter }}
                onLayout={event => setContentWidth(event.nativeEvent.layout.width - gutter * 2)}>
                <FlashList
                    ref={list}
                    // My lists shrinks the floating pill as every other page does
                    onScroll={event => reportPill(event.nativeEvent.contentOffset.y)}
                    onMomentumScrollEnd={event => reportPill(event.nativeEvent.contentOffset.y)}
                    scrollEventThrottle={64}
                    data={body ? EMPTY : items}
                    keyExtractor={item => item.key}
                    getItemType={item => item.kind}
                    numColumns={grid.columns}
                    extraData={excluded.size ? `${now}-${[...excluded].join(",")}` : now}
                    renderItem={renderItem}
                    ListHeaderComponent={<View style={{ paddingHorizontal: grid.gap / 2 }}>{header}</View>}
                    ListFooterComponent={<View style={{ paddingHorizontal: grid.gap / 2 }}>{footer}</View>}
                    // A new status starts where the page is; FlashList's default would scroll to keep an old cover in place
                    maintainVisibleContentPosition={{ disabled: true }}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                    showsVerticalScrollIndicator={false}
                    style={{ marginHorizontal: -grid.gap / 2 }}
                    refreshControl={refreshControl}
                    contentContainerStyle={{ paddingTop: topPadding, paddingBottom: pageBottom }}
                />
            </View>
            {overlay}
            <SeriesSheet type={type} group={openGroup} onClose={closeGroup} />
            {!!editEntry?.media && <AnilistMediaEntrySheet key={editEntry.media.id} media={editEntry.media} listData={listDataOf(editEntry)} type={type} open
                onOpenChange={open => { if (!open) setEditEntry(null) }} />}
            <ListsFilterSheet open={sheetOpen} onOpenChange={setSheetOpen} type={type} lists={lists} status={status}
                statusName={selectedTab ? t(...selectedTab.label) : null} filters={filters} setFilters={setFilters} sort={sort} onSort={setSort} tagMap={tagMap}
                showAdult={showAdult} resultCount={entries.length} canReset={activeFilters > 0 || !!search} onReset={resetFilters} />
        </View>
    )
}

const EMPTY: SeriesItem<ListEntry>[] = []

/** The active sheet filters by name, for the line above the grid. */
function activeFilterNames(t: Translate, type: ListType, filters: ListsFilters, showAdult: boolean) {
    const named = (labels: Record<string, [string, string]>, value: string) => t(...(labels[value] ?? [value, value]))
    return [
        ...filters.genres.map(genre => genreLabel(t, genre)),
        ...(type === "anime" && filters.format ? [named(FORMAT_LABELS, filters.format)] : []),
        ...(filters.status ? [named(MEDIA_STATUS_LABELS, filters.status)] : []),
        ...(type === "anime" && filters.season ? [named(SEASON_LABELS, filters.season)] : []),
        ...(filters.year ? [filters.year] : []),
        ...filters.tags,
        ...(filters.adult && showAdult ? [t("adult titles only", "nur Titel für Erwachsene")] : []),
    ]
}

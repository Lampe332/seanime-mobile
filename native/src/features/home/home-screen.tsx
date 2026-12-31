import type { AnilistAnime, HomeItem } from "@/api/types"
import { useAnimeSearch } from "@/api/hooks/anilist.hooks"
import { useAnimeLibrary } from "@/api/hooks/anime-collection.hooks"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useHomeItems } from "@/api/hooks/status.hooks"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { usePageBottomPad } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { listRowState, mediaPage } from "@/lib/helpers/media-page"
import { useRouter } from "@/lib/nav/navigation"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentGlow } from "@/lib/theme/palette"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { anilistUserAnimeMediaAtom } from "@/state/anilist.atoms"
import { ContinueWatching } from "@/features/anime-library/continue-watching"
import { useContinueWatchingWidget } from "@/lib/widget/continue-widget-task"
import { LibraryView } from "@/features/anime-library/library-collection"
import { type HandleLibraryCollectionProps, useHandleLibraryCollection } from "@/features/anime-library/logic/use-library-collection"
import {
    HiddenMediaPhoneSheet,
    IgnoredFilesPhoneSheet,
    LibraryPhoneAction,
    LibraryPhoneAttention,
    UnmatchedPhoneSheet,
} from "@/features/anime-library/library-phone"
import { scannerOpenAtom } from "@/features/anime-library/logic/library-phone.atoms"
import { MediaCardRow, MediaCardRowSkeleton } from "@/features/media/media-card-row"
import { MediaEntryCard } from "@/features/media/media-entry-card"
import { useIsSimulatedUser, useServerStatus } from "@/state/use-server-status"
import { useHandleMangaCollection } from "@/features/manga/logic/use-manga-collection"
import { useQueryClient } from "@tanstack/react-query"
import { useAtomValue, useSetAtom } from "jotai"
import { usePlaylistEditorManager } from "@/features/playlists/logic/playlist-editor-manager"
import Plus from "lucide-react-native/icons/plus"
import Puzzle from "lucide-react-native/icons/puzzle"
import Search from "lucide-react-native/icons/search"
import Settings2 from "lucide-react-native/icons/settings-2"
import { VideoLibraryIcon } from "@/components/shared/legacy-icons"
import React from "react"
import { SetupSourcesCard, useSetupSources } from "@/features/tour/mobile-tutorial"
import { ScrollView, useWindowDimensions, View } from "react-native"
import { useNavPillReport } from "@/lib/nav/fresh-open"
import { homePillRoom, useNavPillCompact, useNavPillShown } from "@/lib/nav/nav-pill"
import { PluginTrayButton } from "@/features/plugin/plugin-tray"
import { PluginWebviewSlot } from "@/features/plugin/plugin-webview"
import { HomeDiscoverFeature, homeScrollHandlers, LibraryUpcomingEpisodes } from "./home-discover-sections"
import { HomeMobileHeader, HomeHeaderAction, SearchHeadAction } from "./home-mobile-header"
import { usePageHead } from "@/components/shared/floating-head"
import { pageTop } from "@/components/shared/page-top"
import { customizeInHomeHead } from "@/lib/nav/more-panel"
import { AnilistSyncBar } from "@/features/anilist/anilist-sync"
import { HomeGlow, HomeHead } from "./home-hero"
import { HOME_TINT_CLEAR, HOME_TINT_STOPS } from "./logic/home-hero-model"
import { HomeScheduleCalendar } from "./home-schedule-calendar"
import { HOME_ITEMS_PENDING, hasSectionGapBefore, myShowsPlace, resolveHomeItems, showsEmptyHome, withCurrentSchema } from "./logic/home-layout"
import { homeSettingsOpenAtom, HomeSettingsSheet } from "./home-settings-sheet"
import { HomeGift } from "./home-gift"
import { HomeWinter } from "./home-winter"
import { MyShowsRow } from "./my-shows-row"
import { FeatureBones } from "@/components/shared/cover-bones"
import { Easing, useSharedValue, withTiming } from "react-native-reanimated"
import { followFreshTitles } from "./logic/fresh-titles"
import { homeBones, homeRowKind } from "./logic/home-rows"
import { HomeRowNew } from "./home-rows-new"
import { usePart } from "@/lib/theme/use-ui-settings"
import { SectionError } from "@/features/home/home-section-state"
import { MyLists, AiredRecently, MissedSequels } from "@/features/home/home-classic-rows"
import { MediaCarousel } from "@/features/home/home-media-carousel"
import { MangaLibrary } from "@/features/home/home-manga-library"
import { LocalAnimeLibrary, LocalLibraryStats } from "@/features/home/home-local-library"


/*
 * Home: the head with its actions, then the saved sections in their order. One faint, static theme-colour tint runs
 * from the head into Home (no seam, image, blur or scroll work).
 *
 * Header actions: Search, Plugins with the pinned plugins, Playlists (while the library has entries), the local
 * library and Customize (in More on a narrow phone, customizeInHomeHead). The plugin slots
 * `after-home-screen-toolbar` (under the head) and `home-screen-bottom` (after the sections) show plugin pages.
 */
export function HomeScreen() {
    const palette = usePalette()
    const t = useTr()
    const serverStatus = useServerStatus()
    const window = useWindowDimensions()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    // like every other page: a 3-button navigation bar would otherwise cover the end of Home
    const insets = useSafeAreaInsets()
    // the page ends 24dp over the pill, the big one and the shrunk one alike (the last section brings no gap of its
    // own)
    const pillCompact = useNavPillCompact()
    const pill = useNavPillShown()
    const pageBottom = usePageBottomPad((rail ? 32 : pill ? homePillRoom(pillCompact) : barHeight + 24) + insets.bottom)
    const { data: savedItems, isLoading: loadingItems, isError: itemsError, refetch: retryItems } = useHomeItems()
    const { isError: collectionError, refetch: retryCollection } = useAnimeLibrary()
    const library = useHandleLibraryCollection()
    const queryClient = useQueryClient()
    React.useEffect(() => followFreshTitles(queryClient), [queryClient])
    // the home screen widget shows the same "Continue watching" list
    useContinueWatchingWidget(library.continueWatchingList, !library.isLoading && !collectionError)
    // Keeps the manga collection (and its chapter-number atoms) loaded while Home is open
    useHandleMangaCollection()
    const homeItems = React.useMemo(() => resolveHomeItems(savedItems), [savedItems])
    // "My shows" follows Continue watching and Currently watching instead of standing above every section
    const myShows = React.useMemo(() => myShowsPlace(homeItems), [homeItems])
    const hasLibraryPath = !!serverStatus?.settings?.library?.libraryPath

    // A phone too narrow for all five icons lists Customize in More instead (customizeInHomeHead)
    const pageActions = (
        <>
            <PluginTrayButton variant="home" />
            {library.hasEntries && <PlaylistsAction />}
            {!library.isNakamaLibrary && hasLibraryPath && <LibraryPhoneAction />}
            {customizeInHomeHead({ rail, windowWidth: window.width }) && <CustomizeAction />}
        </>
    )
    // part "headers": Classic is Home's own head (banner, title, actions), New floats avatar, actions, bell and
    // Search New: the scroll edge shows once the page leaves its top (the hero stays clear at rest)
    const [scrolled, setScrolled] = React.useState(false)
    // the hero's words follow it out of the floating head's way (home-hero.tsx)
    const heroScroll = useSharedValue(0)
    const followHero = (y: number) => heroScroll.set(withTiming(y, { duration: HERO_FOLLOW_MS, easing: Easing.linear }))
    const reportPill = useNavPillReport()
    const { head: pageHead, overlay } = usePageHead({
        // the framed Search button stands at the far right
        classic: <HomeMobileHeader actions={<>{pageActions}<SearchHeadAction href="/search" /></>} />,
        title: t("Home", "Startseite"), actions: pageActions, search: "/search", bell: true,
        titleTop: pageTop(insets.top, rail), titleClassName: "px-4 pb-2", edge: scrolled,
    })

    let body: React.ReactNode
    // an empty Home shows one hint; its hero then shows trending titles only, each marked "Trending"
    let emptyHome = false
    if ((itemsError && !savedItems) || (collectionError && !library.hasEntries)) {
        body = (
            <View accessibilityRole="alert" className="my-3 rounded-surface bg-sm-surface p-5">
                <SectionTitle>{t("Home could not load", "Startseite konnte nicht geladen werden")}</SectionTitle>
                <Text className="mb-4 mt-2 leading-[22px] text-sm-text-muted">{t("Your layout is still saved. Try again.", "Deine Anordnung ist noch gespeichert. Versuche es erneut.")}</Text>
                <Button wrapperClassName="self-start" onPress={() => { void retryItems(); void retryCollection() }}>{t("Try again", "Erneut versuchen")}</Button>
            </View>
        )
    } else if (library.isLoading || loadingItems) {
        body = <HomeBones items={homeItems} />
    } else if (homeItems.length === 0) {
        body = <NoSections />
    } else if (!library.hasEntries && showsEmptyHome(homeItems)) {
        emptyHome = true
        // the kept titles of the other sources are no library entries: they show above the hint
        body = <View>
            <MyShowsRow className="pb-6 pt-3" />
            <EmptyHome />
        </View>
    } else {
        body = (
            <View>
                {/* The discover header shows only as the first section, above all others */}
                {homeItems[0]?.type === "discover-header" && <HomeDiscoverFeature />}
                {!myShows && <MyShowsRow className="pb-6 pt-3" />}
                {homeItems.filter(item => item.type !== "discover-header" && item.type !== "anime-continue-watching-header").map((item, index) => (
                    <React.Fragment key={item.id}>
                        <HomeSection gap={hasSectionGapBefore(item.type, index)} measured={pill}>
                            <HomeScreenItem item={item} index={homeItems.findIndex(i => i.id === item.id)} library={library}
                                myShows={myShows?.after === item.id && myShows.inLibrary ? <MyShowsRow className="pt-5" /> : undefined} />
                        </HomeSection>
                        {myShows?.after === item.id && !myShows.inLibrary && <MyShowsRow className="pt-5" />}
                    </React.Fragment>
                ))}
            </View>
        )
    }

    // Header .16 → .11 and Home .11 → transparent over 40rem, as one gradient from the top of the screen
    const tint = accentGlow(HOME_TINT_STOPS, HOME_TINT_CLEAR, palette)

    return (
        <>
            {/* glass: the screen's one light, the accent from the top (and the hero page's cover colour) */}
            <HomeGlow />
            <ScrollView
                {...homeScrollHandlers}
                // the New layout's pill shrinks while Home scrolls down (nav-pill.ts); the throttled onScroll can miss where
                // a fling settles (the top after a fast fling up), so the drag's and the fling's ends report it too
                onScroll={event => {
                    reportPill(event.nativeEvent.contentOffset.y)
                    followHero(event.nativeEvent.contentOffset.y)
                    setScrolled(event.nativeEvent.contentOffset.y > 24)
                }}
                onScrollEndDrag={event => {
                    homeScrollHandlers.onScrollEndDrag()
                    followHero(event.nativeEvent.contentOffset.y)
                    reportPill(event.nativeEvent.contentOffset.y)
                }}
                onMomentumScrollEnd={event => {
                    homeScrollHandlers.onMomentumScrollEnd()
                    followHero(event.nativeEvent.contentOffset.y)
                    reportPill(event.nativeEvent.contentOffset.y)
                }}
                scrollEventThrottle={64}
                className="flex-1"
                contentContainerStyle={{ flexGrow: 1, paddingBottom: pageBottom, ...(!rail && tint ? { backgroundImage: tint } : null) }}
            >
                {/* part "home-header": the head as it was or the hero (home-hero.tsx) */}
                <HomeHead pageHead={pageHead} floatingHead={!!overlay} tinted={!rail && !!tint} list={emptyHome ? undefined : library.continueWatchingList}
                    waiting={library.isLoading && !collectionError} quietError={emptyHome} scrolled={heroScroll} />
                <View className={cn("w-full px-4", !rail && "max-w-[1152px] self-center")}>
                    <AnilistSyncBar className="pb-2" />
                    <PluginWebviewSlot slot="after-home-screen-toolbar" />
                    {!library.isNakamaLibrary && hasLibraryPath && <View className="pt-2"><LibraryPhoneAttention /></View>}
                    {/* the empty Home has the same way as its own button */}
                    {!emptyHome && <SetupSourcesCard className="pb-3 pt-3" />}
                    {body}
                    <PluginWebviewSlot slot="home-screen-bottom" />
                </View>
            </ScrollView>
            <HomeWinter />
            <HomeGift scroll={heroScroll} />
            {overlay}
            <HomeSettingsSheet />
            <UnmatchedPhoneSheet unmatchedGroups={library.unmatchedGroups} />
            <HiddenMediaPhoneSheet unknownGroups={library.unknownGroups} />
            <IgnoredFilesPhoneSheet files={library.ignoredLocalFiles} />
        </>
    )
}

/** onScroll comes every 64 ms; the hero's words glide between two reports */
const HERO_FOLLOW_MS = 80

/** Home while it loads: the first sections as bones in their own shape and place, so nothing jumps when they arrive */
function HomeBones({ items }: { items: HomeItem[] }) {
    const t = useTr()
    const label = t("Loading Home", "Startseite wird geladen")
    return (
        <View accessibilityLabel={label} accessibilityState={{ busy: true }}>
            {homeBones(items).map((bone, i) => bone === "banner" ? <View key={i} className="my-3 h-48 rounded-surface bg-sm-surface-raised" /> : (
                <View key={i} className={cn("gap-3", bone === "resume" ? "pb-3 pt-3" : "pt-5")}>
                    <View className="h-[27px] w-44 rounded-ui bg-sm-surface-raised" />
                    {bone === "resume" ? <FeatureBones label={label} /> : <MediaCardRowSkeleton />}
                </View>
            ))}
        </View>
    )
}

function PlaylistsAction() {
    const t = useTr()
    const { setModalOpen } = usePlaylistEditorManager()
    return <HomeHeaderAction icon={VideoLibraryIcon} label={t("Playlists", "Playlists")} accessibilityLabel={t("Playlists", "Playlists")} onPress={() => setModalOpen(true)} />
}

function CustomizeAction() {
    const t = useTr()
    const setOpen = useSetAtom(homeSettingsOpenAtom)
    return <HomeHeaderAction icon={Settings2} label={t("Customize", "Anpassen")} onPress={() => setOpen(true)} />
}

/** Every section removed: Home stays empty (it does not bring the default sections back) and says where to add some. */
function NoSections() {
    const colors = useThemeColors()
    const t = useTr()
    const setCustomize = useSetAtom(homeSettingsOpenAtom)
    return (
        <View className="items-center gap-4 py-10">
            <SectionTitle className="text-center">{t("Home has no sections", "Die Startseite hat keine Bereiche")}</SectionTitle>
            <Text className="text-center leading-[22px] text-sm-text-muted">{t("You removed all sections. Add the ones you want in Customize Home.", "Du hast alle Bereiche entfernt. Füge unter „Startseite anpassen“ die gewünschten hinzu.")}</Text>
            <Button intent="secondary" leftIcon={<Settings2 size={18} color={colors.smText} />} onPress={() => setCustomize(true)}>{t("Customize Home", "Startseite anpassen")}</Button>
        </View>
    )
}

/** No library entries and only library sections: say why Home is empty, offer the one next step, show what is trending. */
function EmptyHome() {
    const t = useTr()
    const serverStatus = useServerStatus()
    const allUserMedia = useAtomValue(anilistUserAnimeMediaAtom)
    const setScanner = useSetAtom(scannerOpenAtom)
    const setCustomize = useSetAtom(homeSettingsOpenAtom)
    const router = useRouter()
    const hasLibraryPath = !!serverStatus?.settings?.library?.libraryPath
    const streaming = !!(serverStatus?.torrentstreamSettings?.includeInLibrary || serverStatus?.debridSettings?.includeDebridStreamInLibrary
        || serverStatus?.settings?.library?.includeOnlineStreamingInLibrary)
    const trendingQuery = useAnimeSearch({ page: 1, perPage: 20, sort: ["TRENDING_DESC"] }, true)
    const trending = mediaPage<AnilistAnime>(trendingQuery.data as never)
    const trendingState = listRowState(trendingQuery, trending)

    const signedOut = useIsSimulatedUser()
    const setup = useSetupSources()
    // one hint with one next step (the title, one sentence, one button) instead of two texts saying the same
    const hint = hasLibraryPath
        ? { text: t("Scan your anime folder to show your series here.", "Scanne deinen Anime-Ordner, damit deine Serien hier erscheinen."),
            label: t("Scan your anime library", "Anime-Bibliothek scannen"), icon: Search, onPress: () => setScanner(true) }
        : setup.missing ? { text: t("There's nothing to watch or read yet. Set up a source first.", "Es gibt noch nichts zum Schauen oder Lesen. Richte zuerst eine Quelle ein."),
            label: t("Set up sources", "Quellen einrichten"), icon: Puzzle, onPress: setup.start }
        : !!allUserMedia?.length && !streaming
            ? { text: t("Series you watch show here once they are in your library.", "Serien, die du schaust, erscheinen hier, sobald sie in deiner Bibliothek sind."),
                label: t("Add series I'm watching", "Serien hinzufügen, die ich schaue"), icon: Plus, onPress: () => setCustomize(true) }
            : { text: signedOut
                    ? t("Find an anime and set it to Watching. It shows here, saved on this device.", "Such dir einen Anime und setze ihn auf „Schaue ich“. Er erscheint hier, gespeichert auf diesem Gerät.")
                    : t("Set an anime to Watching on your list and it shows here.", "Setze einen Anime in deiner Liste auf „Schaue ich“, dann erscheint er hier."),
                label: t("Search anime", "Anime suchen"), icon: Search, onPress: () => router.push("/search") }
    const Icon = hint.icon

    return (
        <View>
            <View className="items-center gap-3 py-10">
                <SectionTitle className="text-center">{t("Home is empty", "Deine Startseite ist leer")}</SectionTitle>
                <Text className="max-w-[420px] text-center leading-[22px] text-sm-text-muted">{hint.text}</Text>
                <Button size="lg" className="mt-2" leftIcon={<Icon size={18} color="#ffffff" />}
                    onPress={hint.onPress}>{hint.label}</Button>
            </View>
            <SectionTitle className="mb-3">{t("Trending now", "Gerade angesagt")}</SectionTitle>
            {trendingState === "loading" ? <MediaCardRowSkeleton /> : !trending?.length ? <SectionError onRetry={() => void trendingQuery.refetch()} reload /> : (
                <MediaCardRow data={trending} keyOf={media => String(media.id)}
                    renderCard={(media, width) => <MediaEntryCard media={media} type="anime" width={width} showLibraryBadge />} />
            )}
            <View className="h-6" />
        </View>
    )
}

/**
 * A saved section with its gap above: 20 dp, with the 12 dp under every row the same distance as before a library
 * list. On the pill (New) a section that draws nothing (an empty list returns null) takes its gap along, so no empty
 * space stays between sections or at the page's end.
 */
function HomeSection({ gap, measured, children }: { gap: boolean, measured: boolean, children: React.ReactNode }) {
    const [empty, setEmpty] = React.useState(false)
    if (!measured) return <>{gap && <View className="h-5" />}{children}</>
    return (
        <>
            {gap && !empty && <View className="h-5" />}
            <View onLayout={event => setEmpty(event.nativeEvent.layout.height < 1)}>{children}</View>
        </>
    )
}

function HomeScreenItem({ item: saved, index, library, myShows }: { item: HomeItem, index: number, library: HandleLibraryCollectionProps, myShows?: React.ReactNode }) {
    const item = React.useMemo(() => withCurrentSchema(saved), [saved])
    const rows = usePart("home-rows")
    if (!item) return null
    if (HOME_ITEMS_PENDING[item.type]) return null
    const classic = classicHomeItem(item, library, myShows)
    if (!classic) return null
    // part "home-rows": the one switch point (home-rows.ts); New draws three sections its own way, the rest stay as they were
    const kind = homeRowKind(rows, item)
    return kind ? <HomeRowNew kind={kind} item={item} episodes={library.continueWatchingList} hasEntries={library.hasEntries} classic={classic} /> : classic
}

/** A saved Home section as Classic draws it */
function classicHomeItem(item: HomeItem, library: HandleLibraryCollectionProps, myShows?: React.ReactNode): React.ReactElement | null {
    switch (item.type) {
        case "centered-title":
            if (!item.options?.text) return null
            return <Text accessibilityRole="header" className="px-4 py-2 text-center text-2xl font-bold leading-[31px]">{String(item.options.text)}</Text>
        case "anime-continue-watching":
            return <ContinueWatching episodes={library.continueWatchingList} />
        case "anime-library":
            return <LibraryView collectionList={library.libraryCollectionList} filteredCollectionList={library.filteredLibraryCollectionList}
                isLoading={library.isLoading} streamingMediaIds={library.streamingMediaIds} showStatuses={item.options?.statuses} afterCurrent={myShows} />
        case "my-lists":
            return <MyLists item={item} />
        case "anime-carousel":
            return <MediaCarousel item={item} type="anime" />
        case "manga-carousel":
            return <MediaCarousel item={item} type="manga" />
        case "aired-recently":
            return <AiredRecently />
        case "missed-sequels":
            return <MissedSequels />
        case "library-upcoming-episodes":
            return <LibraryUpcomingEpisodes hasEntries={library.hasEntries} />
        case "anime-schedule-calendar":
            return <HomeScheduleCalendar global={item.options?.type === "global"} />
        case "manga-library":
            return <MangaLibrary item={item} />
        case "local-anime-library":
            return <LocalAnimeLibrary library={library} />
        case "local-anime-library-stats":
            return <LocalLibraryStats isNakamaLibrary={library.isNakamaLibrary} />
        default:
            return null
    }
}

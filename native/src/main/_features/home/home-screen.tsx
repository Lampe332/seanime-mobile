import type { AL_AnimeCollection_MediaListCollection_Lists, AL_BaseAnime, AL_BaseManga, Anime_LibraryCollectionList, Manga_CollectionList, Models_HomeItem } from "@/api/generated/types"
import { useAnilistListAnime, useAnilistListMissedSequels, useAnilistListRecentAiringAnime, useGetRawAnimeCollection } from "@/api/hooks/anilist.hooks"
import { useGetLibraryCollection } from "@/api/hooks/anime_collection.hooks"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useAnilistListManga, useGetMangaSourceRefresh, useGetRawAnilistMangaCollection } from "@/api/hooks/manga.hooks"
import { MangaSourceRefreshSheet } from "@/main/manga/_components/manga-source-refresh-sheet"
import { useGetHomeItems, useUpdateHomeItems } from "@/api/hooks/status.hooks"
import { useUpdateTheme } from "@/api/hooks/theme.hooks"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { usePageBottomPad } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "@/components/ui/popover/popover"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useAppLanguage, useTr } from "@/lib/app-language"
import { localSize } from "@/lib/i18n/format"
import { listRowState, mediaPage } from "@/lib/helpers/media-page"
import { useClock } from "@/lib/use-clock"
import { useRouter } from "@/lib/navigation"
import { getLibraryCollectionTitle, getMangaCollectionTitle } from "@/lib/server/utils"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentGlow } from "@/lib/theme/palette"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { __anilist_userAnimeMediaAtom } from "@/main/_atoms/anilist.atoms"
import { ContinueWatching } from "@/main/_features/anime-library/_containers/continue-watching"
import { useContinueWatchingWidget } from "@/lib/widget/continue-widget-task"
import { LibraryView } from "@/main/_features/anime-library/_containers/library-collection"
import { useHandleDetailedLibraryCollection } from "@/main/_features/anime-library/_lib/handle-detailed-library-collection"
import { type HandleLibraryCollectionProps, useHandleLibraryCollection } from "@/main/_features/anime-library/_lib/handle-library-collection"
import {
    HiddenMediaPhoneSheet,
    IgnoredFilesPhoneSheet,
    LibraryPhoneAction,
    LibraryPhoneAttention,
    UnmatchedPhoneSheet,
} from "@/main/_features/anime-library/_screens/library-phone"
import { __scanner_modalIsOpen } from "@/main/_features/anime-library/library-phone.atoms"
import { MediaCardRow, MediaCardRowSkeleton } from "@/main/_features/media/_components/media-card-row"
import { MediaEntryCard } from "@/main/_features/media/_components/media-entry-card"
import { airedAgoLabel, episodeTag } from "@/main/discover/_lib/discover-phone"
import { useIsSimulatedUser, useServerStatus } from "@/main/_hooks/use-server-status"
import { useHandleUserAnilistLists } from "@/main/lists/_lib/handle-user-anilist-lists"
import { __mangaLibrary_paramsAtom, useHandleMangaCollection } from "@/main/manga/_lib/handle-manga-collection"
import { subDays } from "date-fns/subDays"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import { usePlaylistEditorManager } from "@/main/_features/playlists/lib/playlist-editor-manager"
import BookOpenCheck from "lucide-react-native/icons/book-open-check"
import Eye from "lucide-react-native/icons/eye"
import EyeOff from "lucide-react-native/icons/eye-off"
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical"
import Plus from "lucide-react-native/icons/plus"
import Puzzle from "lucide-react-native/icons/puzzle"
import RefreshCcw from "lucide-react-native/icons/refresh-ccw"
import Search from "lucide-react-native/icons/search"
import Settings2 from "lucide-react-native/icons/settings-2"
import { VideoLibraryIcon } from "@/components/shared/legacy-icons"
import { TextAction } from "@/components/shared/phone-kit"
import React from "react"
import { SetupSourcesCard, useSetupSources } from "@/main/_features/tour/mobile-tutorial"
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { useNavPillReport } from "@/lib/nav/fresh-open"
import { homePillRoom, useNavPillCompact, useNavPillShown } from "@/lib/nav/nav-pill"
import { usePluginActions, useRunPluginAction } from "@/main/_features/plugin/plugin-actions"
import { PluginTrayButton } from "@/main/_features/plugin/plugin-tray"
import { PluginWebviewSlot } from "@/main/_features/plugin/plugin-webview"
import { HomeDiscoverFeature, homeScrollHandlers, LibraryUpcomingEpisodes } from "./home-discover-sections"
import { HomeMobileHeader, HomeHeaderAction, SearchHeadAction } from "./home-mobile-header"
import { usePageHead } from "@/components/shared/floating-head"
import { pageTop } from "@/components/shared/page-top"
import { customizeInHomeHead } from "@/lib/nav/more-panel"
import { AnilistSyncBar } from "@/main/_features/anilist-sync/anilist-sync"
import { HomeGlow, HomeHead } from "./home-hero"
import { HOME_TINT_CLEAR, HOME_TINT_STOPS } from "./home-hero-model"
import { HomeScheduleCalendar } from "./home-schedule-calendar"
import { carouselEmptyCause, HOME_ITEMS_PENDING, hasSectionGapBefore, myShowsPlace, resetCarouselOptions, resolveHomeItems, showsEmptyHome, withCurrentSchema } from "./home-layout"
import { carouselDefaultName, homeOptionLabel } from "./home-section-info"
import { __home_settingsModalOpen, HomeSettingsSheet } from "./home-settings-sheet"
import { HomeGift } from "./home-gift"
import { HomeWinter } from "./home-winter"
import { MyShowsRow } from "./my-shows-row"
import { FeatureBones } from "@/components/shared/phone-cards"
import { Easing, useSharedValue, withTiming } from "react-native-reanimated"
import { carouselVariables, homeBones, homeRowKind } from "./home-rows"
import { HomeRowNew } from "./home-rows-new"
import { usePart } from "@/lib/theme/use-ui-settings"

/*
 * Android Home (home-screen.tsx + home-mobile.css): the head with its actions, then the saved sections in their order.
 * One faint, static theme-colour tint runs from the head into Home (no seam, image, blur or scroll work).
 *
 * Header actions: Search (4.2.0), Plugins with the pinned plugins (2.17, the top navbar's PluginSidebarTray), Playlists (while
 * the library has entries, 2.14), the local library and Customize (in More on a narrow phone, customizeInHomeHead). The plugin slots `after-home-screen-toolbar` (under the head) and
 * `home-screen-bottom` (after the sections) show plugin pages (2.17).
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
    // #35: the page ends 24dp over the pill, the big one and the shrunk one alike (the last section brings no gap of its own)
    const pillCompact = useNavPillCompact()
    const pill = useNavPillShown()
    const pageBottom = usePageBottomPad((rail ? 32 : pill ? homePillRoom(pillCompact) : barHeight + 24) + insets.bottom)
    const { data: savedItems, isLoading: loadingItems, isError: itemsError, refetch: retryItems } = useGetHomeItems()
    const { isError: collectionError, refetch: retryCollection } = useGetLibraryCollection()
    const library = useHandleLibraryCollection()
    // the home screen widget shows the same "Continue watching" list
    useContinueWatchingWidget(library.continueWatchingList, !library.isLoading && !collectionError)
    // Keeps the manga collection (and its chapter-number atoms) loaded while Home is open
    useHandleMangaCollection()
    const homeItems = React.useMemo(() => resolveHomeItems(savedItems), [savedItems])
    // "My shows" follows Continue watching and Currently watching instead of standing above every section
    const myShows = React.useMemo(() => myShowsPlace(homeItems), [homeItems])
    const hasLibraryPath = !!serverStatus?.settings?.library?.libraryPath

    // Search floats out of the default bar (4.2.0): its magnifier leads the head. A phone too narrow for all five icons
    // lists Customize in More instead (customizeInHomeHead)
    const pageActions = (
        <>
            <PluginTrayButton variant="home" />
            {library.hasEntries && <PlaylistsAction />}
            {!library.isNakamaLibrary && hasLibraryPath && <LibraryPhoneAction />}
            {customizeInHomeHead({ rail, windowWidth: window.width }) && <CustomizeAction />}
        </>
    )
    // part "headers": Classic is Home's own head (banner, title, actions), New floats avatar, actions, bell and Search
    // New: the scroll edge shows once the page leaves its top (the hero stays clear at rest, Kritik 5)
    const [scrolled, setScrolled] = React.useState(false)
    // the hero's words follow it out of the floating head's way (home-hero.tsx)
    const heroScroll = useSharedValue(0)
    const followHero = (y: number) => heroScroll.set(withTiming(y, { duration: HERO_FOLLOW_MS, easing: Easing.linear }))
    const reportPill = useNavPillReport()
    const { head: pageHead, overlay } = usePageHead({
        // the framed Search button stands at the far right (4.5.1)
        classic: <HomeMobileHeader actions={<>{pageActions}<SearchHeadAction href="/search" /></>} />,
        title: t("Home", "Startseite"), actions: pageActions, search: "/search", bell: true,
        titleTop: pageTop(insets.top, rail), titleClassName: "px-4 pb-2", edge: scrolled,
    })

    let body: React.ReactNode
    // V6: an empty Home shows one hint; its hero then shows trending titles only, each marked "Trending"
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
            {/* glass (package 5): the screen's one light, the accent from the top (and the hero page's cover colour, package 10a) */}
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
function HomeBones({ items }: { items: Models_HomeItem[] }) {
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

/** Playlists (home-toolbar.tsx): opens the playlist sheet (2.14) */
function PlaylistsAction() {
    const t = useTr()
    const { setModalOpen } = usePlaylistEditorManager()
    return <HomeHeaderAction icon={VideoLibraryIcon} label={t("Playlists", "Playlists")} accessibilityLabel={t("Playlists", "Playlists")} onPress={() => setModalOpen(true)} />
}

function CustomizeAction() {
    const t = useTr()
    const setOpen = useSetAtom(__home_settingsModalOpen)
    return <HomeHeaderAction icon={Settings2} label={t("Customize", "Anpassen")} onPress={() => setOpen(true)} />
}

/** Every section removed: Home stays empty (it does not bring the default sections back) and says where to add some. */
function NoSections() {
    const colors = useThemeColors()
    const t = useTr()
    const setCustomize = useSetAtom(__home_settingsModalOpen)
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
    const allUserMedia = useAtomValue(__anilist_userAnimeMediaAtom)
    const setScanner = useSetAtom(__scanner_modalIsOpen)
    const setCustomize = useSetAtom(__home_settingsModalOpen)
    const router = useRouter()
    const hasLibraryPath = !!serverStatus?.settings?.library?.libraryPath
    const streaming = !!(serverStatus?.torrentstreamSettings?.includeInLibrary || serverStatus?.debridSettings?.includeDebridStreamInLibrary
        || serverStatus?.settings?.library?.includeOnlineStreamingInLibrary)
    const trendingQuery = useAnilistListAnime({ page: 1, perPage: 20, sort: ["TRENDING_DESC"] }, true)
    const trending = mediaPage<AL_BaseAnime>(trendingQuery.data as never)
    const trendingState = listRowState(trendingQuery, trending)

    const signedOut = useIsSimulatedUser()
    const setup = useSetupSources()
    // V6: one hint with one next step (the title, one sentence, one button) instead of two texts saying the same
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
 * A saved section with its gap above: 20 dp, with the 12 dp under every row the same distance as before a library list. Rest 5 (#35): on the pill (New) a section that draws nothing (an empty
 * list returns null) takes its gap along, so no empty space stays between sections or at the page's end. Classic as it was.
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

function HomeScreenItem({ item: saved, index, library, myShows }: { item: Models_HomeItem, index: number, library: HandleLibraryCollectionProps, myShows?: React.ReactNode }) {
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
function classicHomeItem(item: Models_HomeItem, library: HandleLibraryCollectionProps, myShows?: React.ReactNode): React.ReactElement | null {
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

function HomeState({ children }: { children: React.ReactNode }) {
    return <View className="rounded-surface bg-sm-surface p-5">{children}</View>
}

/** A section whose data could not load: says so and offers to try again (never an empty row or "no results"). */
function SectionError({ onRetry, reload }: { onRetry: () => void, reload?: boolean }) {
    const t = useTr()
    return (
        <HomeState>
            <Text accessibilityRole="alert" className="mb-4 text-sm-text-muted">{t("This section could not load. AniList may be busy or unreachable.", "Dieser Bereich konnte nicht geladen werden. AniList ist vielleicht ausgelastet oder nicht erreichbar.")}</Text>
            <Button intent="secondary" wrapperClassName="self-start" onPress={onRetry}>{reload ? t("Reload", "Neu laden") : t("Try again", "Erneut versuchen")}</Button>
        </HomeState>
    )
}

/** A section with nothing to show: one muted sentence on the section's card. */
function SectionNote({ children }: { children: string }) {
    return <HomeState><Text className="text-sm-text-muted">{children}</Text></HomeState>
}

/** A carousel's heading on the shared gutter, as far from its cards as in the library's rows */
function CarouselHeading({ children }: { children: React.ReactNode }) {
    return <SectionTitle className="mb-3">{children}</SectionTitle>
}

/** Anime / manga carousel: a row chosen by the section's options; without a name it is named after its sorting. */
function MediaCarousel({ item, type }: { item: Models_HomeItem, type: "anime" | "manga" }) {
    const t = useTr()
    const options = item.options as Record<string, never> | undefined
    const name = options?.name || carouselDefaultName(t, type, options?.sorting)
    // the same query as the Top 10 (home-rows.ts), so both share AniList's answer
    const anime = useAnilistListAnime(carouselVariables(options, "anime") as never, type === "anime")
    const manga = useAnilistListManga(carouselVariables(options, "manga") as never, type === "manga")
    const query = type === "anime" ? anime : manga
    // in AniList's order: it is the order the section's sorting asks for; undefined: a broken answer
    const media = mediaPage<AL_BaseAnime | AL_BaseManga>(query.data as never)
    // a failed request or a broken answer shows the error with Reload, never the empty note
    const state = listRowState(query, media)

    return (
        <View>
            <CarouselHeading>{name}</CarouselHeading>
            {state === "loading" ? <MediaCardRowSkeleton />
                : state === "error" || !media ? <SectionError onRetry={() => void query.refetch()} reload />
                : state === "items" ? (
                    <MediaCardRow data={media} keyOf={m => String(m.id)}
                        renderCard={(m, width) => <MediaEntryCard media={m} type={type} width={width} showLibraryBadge={type === "anime"} />} />
                ) : <CarouselEmpty item={item} type={type} />}
        </View>
    )
}

/** An empty carousel says which option empties it and can go back to its defaults. */
function CarouselEmpty({ item, type }: { item: Models_HomeItem, type: "anime" | "manga" }) {
    const t = useTr()
    const { data: savedItems } = useGetHomeItems()
    const { mutate: updateHomeItems, isPending } = useUpdateHomeItems()
    const cause = carouselEmptyCause(item.options, type)
    const named = "options" in cause ? cause.options.map(label => homeOptionLabel(t, label)).join(", ") : ""
    const note = "genres" in cause
        ? t(`AniList only shows titles with all ${cause.genres} selected genres, and there are none. Pick one or two genres.`,
            `AniList zeigt nur Titel mit allen ${cause.genres} gewählten Genres, und davon gibt es keine. Wähle ein oder zwei Genres.`)
        : cause.options.length
            ? t(`Nothing matches this section's options (${named}).`, `Nichts passt zu den Optionen dieses Bereichs (${named}).`)
            : t("Nothing matches this section's options.", "Nichts passt zu den Optionen dieses Bereichs.")
    return (
        <HomeState>
            <Text className="text-sm-text-muted">{note}</Text>
            {!!savedItems?.length && (
                <Button intent="secondary" className="mt-3 self-start" loading={isPending}
                    onPress={() => updateHomeItems({ items: resetCarouselOptions(savedItems, item.id) })}>
                    {t("Reset options", "Optionen zurücksetzen")}
                </Button>
            )}
        </HomeState>
    )
}

/** Aired recently (global): episodes of the last 14 days, the newest first, Japanese TV and films, no adult titles. */
function AiredRecently() {
    const t = useTr()
    const now = useClock()
    const { data: answer, isLoading, isError, refetch } = useAnilistListRecentAiringAnime({
        page: 1,
        perPage: 50,
        airingAt_lesser: Math.floor(now / 1000),
        airingAt_greater: Math.floor(subDays(now, 14).getTime() / 1000),
        // without a sort AniList starts with the oldest of the 14 days
        sort: ["TIME_DESC"],
    })
    // the clock moves the range on: the shown episodes stay until the new ones are there
    const [data, setData] = React.useState(answer)
    if (answer && answer !== data) setData(answer)
    const aired = (data?.Page?.airingSchedules ?? []).filter(item => item?.media?.isAdult === false && item.media.type === "ANIME"
        && item.media.countryOfOrigin === "JP" && item.media.format !== "TV_SHORT")
    return (
        <View className="pb-6">
            <CarouselHeading>{t("Aired recently", "Kürzlich ausgestrahlt")}</CarouselHeading>
            {!data && isLoading ? <MediaCardRowSkeleton />
                : !data && isError ? <SectionError onRetry={() => void refetch()} />
                : !aired.length ? <SectionNote>{t("No Japanese TV episodes or films aired in the last 14 days.", "In den letzten 14 Tagen wurden keine japanischen TV-Folgen oder Filme ausgestrahlt.")}</SectionNote>
                : (
                <MediaCardRow data={aired} keyOf={item => String(item.id)}
                    renderCard={(item, width) => (
                        <MediaEntryCard media={item.media as AL_BaseAnime} type="anime" width={width} showLibraryBadge hideReleasingBadge
                            episodeTag={episodeTag(t, item)} subline={airedAgoLabel(t, item.airingAt, now)} />
                    )} />
            )}
        </View>
    )
}

/** Missed sequels: stays visible while loading, empty or failed instead of silently rendering nothing. */
function MissedSequels() {
    const t = useTr()
    const { data, isLoading, isError, refetch } = useAnilistListMissedSequels(true)
    return (
        <View className="gap-2">
            <SectionTitle>{t("Missed sequels", "Verpasste Fortsetzungen")}</SectionTitle>
            {isLoading ? <MediaCardRowSkeleton /> : !data?.length ? (
                isError ? <SectionError onRetry={() => void refetch()} />
                    : <SectionNote>{t("No missed sequels. This section shows sequels of anime you completed that aren't on any of your lists, not even Planning.",
                        "Keine verpassten Fortsetzungen. Hier stehen Fortsetzungen von abgeschlossenen Anime, die auf keiner deiner Listen sind, auch nicht auf „Geplant“.")}</SectionNote>
            ) : (
                <MediaCardRow data={data.filter(Boolean)} keyOf={media => String(media.id)}
                    renderCard={(media, width) => <MediaEntryCard media={media} type="anime" width={width} showLibraryBadge />} />
            )}
        </View>
    )
}

/** My lists: anime or manga of the picked statuses, or one custom list, each as a row under its name and count. */
function MyLists({ item }: { item: Models_HomeItem }) {
    const t = useTr()
    const type: "anime" | "manga" = item.options?.type === "manga" ? "manga" : "anime"
    const lists = useHandleUserAnilistLists("", type)
    const animeLists = useGetRawAnimeCollection()
    const mangaLists = useGetRawAnilistMangaCollection()
    const query = type === "anime" ? animeLists : mangaLists
    const statuses: string[] | undefined = item.options?.statuses?.length ? item.options.statuses : undefined
    const customName = String(item.options?.customListName ?? "").trim()
    const byStatus: [string, string, AL_AnimeCollection_MediaListCollection_Lists | undefined][] = [
        ["CURRENT", type === "manga" ? t("Currently reading", "Lese ich gerade") : t("Currently watching", "Schaue ich gerade"), lists.currentList],
        ["REPEATING", type === "manga" ? t("Rereading", "Lese erneut") : t("Rewatching", "Schaue erneut"), lists.repeatingList],
        ["PLANNING", t("Planning", "Geplant"), lists.planningList],
        ["PAUSED", t("Paused", "Pausiert"), lists.pausedList],
        ["COMPLETED", t("Completed", "Abgeschlossen"), lists.completedList],
        ["DROPPED", t("Dropped", "Abgebrochen"), lists.droppedList],
    ]
    const shown = customName
        ? (lists.customLists ?? []).filter(list => list.name === customName && !!list.entries?.length).map(list => ({ key: list.name!, title: list.name!, count: undefined, list }))
        : byStatus.filter(([status, , list]) => !!list?.entries?.length && (!statuses || statuses.includes(status)))
            .map(([status, title, list]) => ({ key: status, title, count: list!.entries!.length, list: list! }))

    // lists that load or failed say so instead of leaving the section away
    if (!query.data) return listRowState(query, undefined) === "loading" ? <MediaCardRowSkeleton /> : <SectionError onRetry={() => void query.refetch()} />
    if (customName && !shown.length) {
        return <SectionNote>{type === "manga"
            ? t(`You have no manga list named "${customName}" with entries on AniList. Check the name in Customize Home.`,
                `Du hast auf AniList keine Manga-Liste „${customName}“ mit Einträgen. Prüfe den Namen unter „Startseite anpassen“.`)
            : t(`You have no anime list named "${customName}" with entries on AniList. Check the name in Customize Home.`,
                `Du hast auf AniList keine Anime-Liste „${customName}“ mit Einträgen. Prüfe den Namen unter „Startseite anpassen“.`)}</SectionNote>
    }
    if (!shown.length) return <SectionNote>{t("Your lists have no entries with the picked statuses.", "Deine Listen haben keine Einträge mit den gewählten Status.")}</SectionNote>
    return (
        <View className="gap-6">
            {shown.map(({ key, title, count, list }) => (
                <View key={key} className="gap-6">
                    <SectionTitle>{title}{count !== undefined && <Text className="text-sm font-medium text-sm-text-muted">{"   "}{count}</Text>}</SectionTitle>
                    <MediaCardRow data={list.entries!.filter(entry => !!entry.media)} keyOf={entry => String(entry.media!.id)}
                        renderCard={(entry, width) => (
                            <MediaEntryCard media={entry.media!} type={type} width={width} showLibraryBadge
                                listData={{ progress: entry.progress!, score: entry.score!, status: entry.status! }} />
                        )} />
                </View>
            ))}
        </View>
    )
}

/** The manga library: one row per reading status, "Continue reading" with its ⋮ menu. */
function MangaLibrary({ item }: { item: Models_HomeItem }) {
    // on Home itself: the section shows its error, nothing to leave for
    const { mangaCollection, mangaCollectionLoading, mangaCollectionError, refetchMangaCollection } = useHandleMangaCollection({ redirectOnError: false })
    const statuses: string[] | undefined = item.options?.statuses?.length ? item.options.statuses : undefined
    const t = useTr()
    if (!mangaCollection && mangaCollectionError) return <View className="pt-5"><SectionError onRetry={() => void refetchMangaCollection()} /></View>
    if (!mangaCollection || mangaCollectionLoading) return <View className="gap-3 pt-5"><View className="h-7 w-40 rounded-ui bg-sm-surface-raised" /><MediaCardRowSkeleton /></View>
    const shown = mangaCollection.lists?.filter(list => !!list.entries?.length && (!statuses || (!!list.type && statuses.includes(list.type)))) ?? []
    if (!shown.length) return <View className="pt-5"><SectionNote>{t("Your lists have no entries with the picked statuses.", "Deine Listen haben keine Einträge mit den gewählten Status.")}</SectionNote></View>
    return <View>{shown.map(list => <MangaListRow key={list.type} list={list} />)}</View>
}

function MangaListRow({ list }: { list: Manga_CollectionList }) {
    const t = useTr()
    const [params, setParams] = useAtom(__mangaLibrary_paramsAtom)
    const current = list.type === "CURRENT"
    return (
        <View>
            <View className="mb-3 mt-5 min-h-12 flex-row items-center justify-between gap-3">
                <SectionTitle className="min-w-0 flex-1">{current ? t("Continue reading", "Weiterlesen") : getMangaCollectionTitle(list.type, t)}</SectionTitle>
                {current && params.unreadOnly && (
                    <TextAction label={t("Show all", "Alle anzeigen")} onPress={() => setParams(draft => { draft.unreadOnly = false })} />
                )}
                {current && <MangaListMenu />}
            </View>
            <MediaCardRow data={list.entries ?? []} keyOf={entry => String(entry.mediaId)}
                renderCard={(entry, width) => <MediaEntryCard media={entry.media!} type="manga" width={width} listData={entry.listData} />} />
        </View>
    )
}

/**
 * "Continue reading" ⋮: unread chapters only, show / hide unread counts (a theme setting), refresh sources (the manga
 * library's sheet), then the plugins' manga library items (web manga-library-view PluginMangaLibraryDropdownItems).
 */
function MangaListMenu() {
    const colors = useThemeColors()
    const t = useTr()
    const ts = useThemeSettings()
    const [params, setParams] = useAtom(__mangaLibrary_paramsAtom)
    const { mutate: updateTheme, isPending } = useUpdateTheme()
    const [refreshOpen, setRefreshOpen] = React.useState(false)
    const { data: refreshJob } = useGetMangaSourceRefresh()
    const pluginItems = usePluginActions("mangaLibraryItems")
    const runPlugin = useRunPluginAction()
    return (
        <Popover>
            <PopoverTrigger asChild>
                <Pressable accessibilityRole="button" accessibilityLabel={t("Manga list actions", "Aktionen der Manga-Liste")}
                    className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                    <EllipsisVertical size={22} color={colors.smTextMuted} />
                </Pressable>
            </PopoverTrigger>
            <PopoverContent align="end">
                <PopoverClose asChild>
                    <MenuRow icon={BookOpenCheck} label={params.unreadOnly ? t("Show all", "Alle anzeigen") : t("Unread chapters only", "Nur ungelesene Kapitel")}
                        onPress={() => setParams(draft => { draft.unreadOnly = !draft.unreadOnly })} />
                </PopoverClose>
                <PopoverClose asChild>
                    <MenuRow icon={ts.showMangaUnreadCount ? EyeOff : Eye} disabled={isPending}
                        label={ts.showMangaUnreadCount ? t("Hide unread counts", "Zahl ungelesener Kapitel ausblenden") : t("Show unread counts", "Zahl ungelesener Kapitel anzeigen")}
                        onPress={() => updateTheme({ theme: { id: 0, ...ts, showMangaUnreadCount: !ts.showMangaUnreadCount } as never })} />
                </PopoverClose>
                <PopoverClose asChild>
                    <MenuRow icon={RefreshCcw} label={t("Refresh sources", "Quellen aktualisieren")} onPress={() => setRefreshOpen(true)} />
                </PopoverClose>
                {pluginItems.map(item => <PopoverClose key={`${item.extensionId}:${item.id}`} asChild>
                    <MenuRow icon={Puzzle} label={item.label || "???"} disabled={item.disabled} onPress={() => runPlugin(item, {})} />
                </PopoverClose>)}
            </PopoverContent>
            <MangaSourceRefreshSheet open={refreshOpen} onOpenChange={setRefreshOpen} job={refreshJob} />
        </Popover>
    )
}

function MenuRow({ icon: Icon, label, disabled, onPress, ...rest }: { icon: React.ComponentType<{ size?: number, color?: string }>, label: string, disabled?: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable {...rest} accessibilityRole="menuitem" disabled={disabled} onPress={onPress}
            className={cn("min-h-12 flex-row items-center gap-3 rounded-[10px] px-3 active:bg-sm-surface-control", disabled && "opacity-50")}>
            <Icon size={18} color={colors.smTextMuted} />
            <Text className="min-w-0 shrink text-[15px]">{label}</Text>
        </Pressable>
    )
}

/** Local anime library: the anime on this device as rows under their list names, without the library page's filters. */
function LocalAnimeLibrary({ library }: { library: HandleLibraryCollectionProps }) {
    const t = useTr()
    const { libraryCollectionList } = useHandleDetailedLibraryCollection()
    if (library.isLoading || !library.hasEntries) return null
    const filled = libraryCollectionList.filter((list: Anime_LibraryCollectionList) => !!list.entries?.length)
    if (!filled.length) return (
        <HomeState>
            <SectionTitle>{t("Anime on this device", "Anime auf diesem Gerät")}</SectionTitle>
            <Text className="mb-4 mt-2 leading-[22px] text-sm-text-muted">{t("Nothing here yet. Episodes you download or keep in a library folder show up here.", "Noch nichts da. Folgen, die du herunterlädst oder in einem Bibliotheksordner hast, erscheinen hier.")}</Text>
        </HomeState>
    )
    return (
        <View className="gap-3">
            {filled.map((list, i) => (
                <View key={list.type} className={cn("gap-3", i > 0 && "mt-2")}>
                    <SectionTitle>{getLibraryCollectionTitle(list.type, t)}<Text className="text-sm font-medium text-sm-text-muted">{"  "}{t("on this device", "auf diesem Gerät")}</Text></SectionTitle>
                    <MediaCardRow data={list.entries ?? []} keyOf={entry => String(entry.mediaId)}
                        renderCard={(entry, width) => (
                            <MediaEntryCard media={entry.media!} type="anime" width={width} listData={entry.listData} libraryData={entry.libraryData}
                                nakamaLibraryData={entry.nakamaLibraryData} withScore={false}
                                showLibraryBadge={!!library.streamingMediaIds.length && !library.streamingMediaIds.includes(entry.mediaId) && entry.listData?.status === "CURRENT"} />
                        )} />
                </View>
            ))}
        </View>
    )
}

/** The local library's numbers as one group under a heading: 3 columns on phones, 6 on tablets. */
function LocalLibraryStats({ isNakamaLibrary }: { isNakamaLibrary: boolean }) {
    const t = useTr()
    const language = useAppLanguage()
    const { rail } = useTabletLayout()
    const { data } = useGetLibraryCollection()
    const stats = data?.stats
    const facts: [string, React.ReactNode][] = [
        ...(isNakamaLibrary ? [] : [[t("Size", "Größe"), stats && localSize(stats.totalSize, language)] as [string, React.ReactNode]]),
        [t("Files", "Dateien"), stats?.totalFiles],
        [t("Entries", "Einträge"), stats?.totalEntries],
        [t("TV shows", "Serien"), stats?.totalShows],
        [t("Movies", "Filme"), stats?.totalMovies],
        [t("Specials", "Specials"), stats?.totalSpecials],
    ]
    const columns = rail ? 6 : 3
    return (
        <View className="gap-3">
            <SectionTitle>{t("Local library", "Lokale Bibliothek")}</SectionTitle>
            <View className="flex-row flex-wrap gap-0.5 overflow-hidden rounded-surface">
                {facts.map(([label, value], i) => {
                    // a lone last cell in a row of three spans two (the web grid's span 2)
                    const span = !rail && i === facts.length - 1 && facts.length % columns === 2 ? 2 : 1
                    return (
                        <View key={label} style={{ flexBasis: `${(100 * span) / columns - 1}%`, flexGrow: 1 }} className="min-w-0 gap-0.5 bg-sm-surface-raised px-4 py-3">
                            <Text className="text-[13px] text-sm-text-muted">{label}</Text>
                            <Text className="text-xl font-bold leading-[26px]" style={{ fontVariant: ["tabular-nums"] }}>{value ?? "–"}</Text>
                        </View>
                    )
                })}
            </View>
        </View>
    )
}

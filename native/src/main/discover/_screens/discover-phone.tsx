import type { AnilistListAnime_Variables } from "@/api/generated/endpoint.types"
import type { AL_BaseAnime, AL_BaseManga, AL_ListAnime, AL_ListManga, AL_ListRecentAnime } from "@/api/generated/types"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { useCardListItems } from "@/main/_features/media/_containers/use-card-list-items"
import { useAfterPageEnter, useCoverFlightSource } from "@/components/shared/cover-flight"
import { FORMAT_LABELS, Notice, TextAction } from "@/components/shared/phone-kit"
import { PluginWebviewSlot } from "@/main/_features/plugin/plugin-webview"
import {
    ChipRow,
    CoverRowBones,
    FeatureBones,
    MEDIA_STATUS_LABELS,
    PhoneCoverCard,
    PhoneEmpty,
    PhoneSection,
    seasonYearLabel,
    useLastData,
    useOfflineAware,
    useRowCoverWidth,
} from "@/components/shared/phone-cards"
import { PhoneScreen } from "@/components/shared/phone-screen"
import { Button } from "@/components/ui/button/button"
import { PageFocusContext } from "@/components/ui/core/page-focus"
import { whenPagesQuiet } from "@/components/ui/core/page-transition"
import { useSwapStyle } from "@/components/ui/core/swap"
import { useImageFade } from "@/components/ui/core/image-fade"
import { cn } from "@/components/ui/core/styling"
import { Tabs } from "@/components/ui/tabs/tabs"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { type Translate, useTr } from "@/lib/app-language"
import { anilist_getCurrentEpisodes } from "@/lib/helpers/media"
import { DISTANCE, swapTiming } from "@/lib/motion"
import { useClock } from "@/lib/use-clock"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useIsTabletScreen, useTabletLayout } from "@/lib/use-tablet-ui"
import { useMediaPreviewModal } from "@/main/_features/media/_containers/media-preview-phone"
import { mediaEntryHref } from "@/main/_features/media/_lib/media-card"
import { useStagedCount } from "@/main/entry/_lib/staged-count"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import {
    airedAgoLabel,
    type Airing,
    byMeanScore,
    discoverSeasons,
    type DiscoverTab,
    episodeTag,
    genreLabel,
    latestAiredPerShow,
    listStatusLabel,
    pickDiscoverTab,
    pickSpotlight,
    recentWindow,
    scheduleAllAnimeHref,
    scoreLabel,
    type SeasonYear,
    seeAllLinks,
    withoutFeatured,
} from "@/main/discover/_lib/discover-phone"
import { type BecauseRow, sourceTitle } from "@/main/discover/_lib/because-you-watched"
import {
    useBecauseYouWatched,
    useDiscoverEntry,
    usePhoneListAnime,
    usePhoneListManga,
    usePhoneMissedSequels,
    usePhoneRecentAiring,
} from "@/main/discover/_lib/discover-phone-hooks"
import { __discord_pageTypeAtom } from "@/main/discover/_lib/discover.atoms"
import { DiscoverTodayLine } from "@/main/discover/_screens/discover-phone-today"
import { tabPaneProps } from "@/main/extensions/_screens/extensions-phone-marketplace"
import { ADVANCED_SEARCH_MEDIA_GENRES } from "@/main/search/_lib/advanced-search-constants"
import { featureCardWidth, featureGap, snapRow } from "@/components/shared/cover-layout"
import { MediaCardRow } from "@/main/_features/media/_components/media-card-row"
import { Image } from "expo-image"
import { useLocalSearchParams } from "expo-router"
import { atom, useAtom } from "jotai"
import Eye from "lucide-react-native/icons/eye"
import React from "react"
import { type NativeScrollEvent, type NativeSyntheticEvent, PixelRatio, Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { heroFanartIds } from "@/lib/helpers/media-images"
import { listRowState, mediaPage } from "@/lib/helpers/media-page"
import { type HeroFanartMode, useHeroBackdrop } from "@/main/discover/_lib/hero-fanart"
import { type DiscoverLook, discoverLook } from "@/main/discover/_lib/discover-look"
import { usePart } from "@/lib/theme/use-ui-settings"
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

type Media = AL_BaseAnime | AL_BaseManga
type MediaType = "anime" | "manga"

/** Phone-owned genre filters, one for the anime rows and one for the manga rows; Home's Discover atoms stay untouched. */
const animeGenreAtom = atom<string | null>(null)
const mangaGenreAtom = atom<string | null>(null)

const ALL = "all"

/** The part "discover" as DiscoverPhone read it (its one switch point); the rows and cards take their slots from here */
const DiscoverLookContext = React.createContext<DiscoverLook>(discoverLook("classic"))
const useDiscoverLook = () => React.useContext(DiscoverLookContext)

/*
 * Android phone Discover tab (discover-phone.tsx + discover-phone.css): "What should I watch or read next?" A swipeable
 * spotlight of what is trending, a line to today's schedule, then rows of covers that each lead to Search; trending manga
 * by country. The schedule itself lives in Menu → Schedule only (4.6.0: no second one as a Discover tab).
 *
 * The plugin slot sits under the tabs (2.17). Not here: the dub badge (a DOM plugin, docs §9). The schedule line (Menu → Schedule, "All anime") and "Watch downloads" (2.9)
 * lead to their screens. Rows load at once (a ScrollView has no
 * IntersectionObserver, as Home's carousels); the tab stays mounted, so Back from an entry page lands where it was left.
 */
/** after the shown tab came in, before the next one is built ahead */
const TAB_AHEAD_MS = 1500

export function DiscoverPhone() {
    const t = useTr()
    const serverStatus = useServerStatus()
    const mangaEnabled = !!serverStatus?.settings?.library?.enableManga
    const { isTablet, rail } = useTabletLayout()
    const [pageType, setPageType] = useAtom(__discord_pageTypeAtom)
    const { type: urlType, at: urlAt } = useLocalSearchParams<{ type?: string, at?: string }>()
    // A link with ?type= (My lists, Manga: "/discover?type=manga") picks the tab when it arrives, in its first frame, so the
    // other tab is neither shown nor loaded; tapping a tab changes it afterwards. `at` tells a second link to the same tab apart.
    const link = urlType ? `${urlType}#${urlAt ?? ""}` : undefined
    const [seenLink, setSeenLink] = React.useState<string | undefined>(undefined)
    const [linkTab, setLinkTab] = React.useState<string | undefined>(undefined)
    if (link !== seenLink) {
        setSeenLink(link)
        if (urlType && urlType !== "schedule") setLinkTab(urlType)
    }
    // the Schedule tab is gone (4.6.0): an old "?type=schedule" link opens the schedule on "All anime", once per link
    const router = useRouter()
    const scheduleLink = urlType === "schedule" ? urlAt ?? "" : undefined
    const openedLink = React.useRef<string | undefined>(undefined)
    React.useEffect(() => {
        if (scheduleLink === undefined || openedLink.current === scheduleLink) return
        openedLink.current = scheduleLink
        router.push(scheduleAllAnimeHref(Date.now()))
    }, [scheduleLink, router])
    const tab = pickDiscoverTab(linkTab ?? pageType, mangaEnabled)
    const [rows] = React.useState<Record<DiscoverTab, RowRefreshes>>(() => ({ anime: new Set(), manga: new Set() }))
    const selectTab = (value: string) => {
        setLinkTab(undefined)
        setPageType(value as DiscoverTab)
    }
    // the tabs seen so far stay mounted: coming back to one shows it at once instead of building it anew (S22: 23–25 % janky
    // frames on every switch); one left behind is hidden but keeps its native views (tabPaneProps: out of the flow,
    // see-through, untouchable, hidden from screen readers), so the scroll height is the shown tab's
    const [visited, setVisited] = React.useState<ReadonlySet<DiscoverTab>>(() => new Set([tab]))
    if (!visited.has(tab)) setVisited(new Set([...visited, tab]))
    // the tab the screen opens on comes with the screen, without a fade of its own over the whole new tree (S22: 27 %)
    const [firstTab] = React.useState(tab)
    const part = usePart("discover")
    const look = React.useMemo(() => discoverLook(part), [part])
    const now = useClock()
    const { current } = React.useMemo(() => discoverSeasons(new Date(now)), [now])
    const facts = tab === "manga" ? t("Trending manga, manhwa and manhua", "Angesagte Manga, Manhwa und Manhua") : seasonTitle(t, "season", current)

    const tabs = [
        { value: "anime", label: t("Anime", "Anime") },
        ...(mangaEnabled ? [{ value: "manga", label: t("Manga", "Manga") }] : []),
    ]
    // a tab not seen yet is built ahead, hidden, one at a time while the page is in front and idle: the first switch to it
    // only fades it in (S22: 7 frames over 50 ms on a first switch); never under a finger or a scroll (whenPagesQuiet)
    const inFront = React.useContext(PageFocusContext)
    const ahead = tabs.map(item => item.value as DiscoverTab).find(value => !visited.has(value))
    React.useEffect(() => {
        if (!inFront || !ahead) return
        let cancel: (() => void) | undefined
        const timer = setTimeout(() => {
            cancel = whenPagesQuiet(() => setVisited(prev => new Set([...prev, ahead])))
        }, TAB_AHEAD_MS)
        return () => {
            clearTimeout(timer)
            cancel?.()
        }
    }, [inFront, ahead])

    return (
        // Search left the default bar (4.2.0): its magnifier sits in the head, on the Manga tab for manga. No calendar
        // button: the Anime tab's schedule line leads there
        <PhoneScreen title={t("Discover", "Entdecken")} subtitle={facts}
            onRefresh={() => Promise.all([...rows[tab]].map(refresh => refresh()))}
            search={tab === "manga" ? "/search?type=manga" : "/search"}>
            <DiscoverLookContext.Provider value={look}>
            <View className={cn(rail && "w-full max-w-[416px]")}>
                <Tabs variant="segment" value={tab} onValueChange={selectTab} items={tabs} />
            </View>
            <PluginWebviewSlot slot="after-discover-screen-header" />
            {/* A new tab rises in instead of swapping in one frame (useSwap); a visited tab stays built, only hidden. One
                wrapper without padding: the hidden panes (absolute, left/right 0) get the visible one's width */}
            <View>
                {visited.has("anime") && <DiscoverTabPane active={tab === "anime"} instant={firstTab === "anime"} isTablet={isTablet}><RowRefreshContext value={rows.anime}><AnimeTab /></RowRefreshContext></DiscoverTabPane>}
                {visited.has("manga") && <DiscoverTabPane active={tab === "manga"} instant={firstTab === "manga"} isTablet={isTablet}><RowRefreshContext value={rows.manga}><MangaTab /></RowRefreshContext></DiscoverTabPane>}
            </View>
            </DiscoverLookContext.Provider>
        </PhoneScreen>
    )
}

/**
 * A Discover tab: it rises 6dp and fades in each time it is picked (swapIn's move, the phone curve or the tablet's ease-out),
 * drawn as one GPU layer only while it moves (the hidden panes never get one); hidden while another tab shows, its native
 * views kept (display none would take them down and build them again on the next switch). Reduced motion: it is simply there.
 */
/** Pulling down reads the rows of the tab on screen again; each mounted row hands in its own request here */
type RowRefreshes = Set<() => Promise<unknown>>
const RowRefreshContext = React.createContext<RowRefreshes | null>(null)

function DiscoverTabPane({ active, instant = false, isTablet, children }: { active: boolean, instant?: boolean, isTablet: boolean, children: React.ReactNode }) {
    const reduceMotion = useReducedMotion()
    const still = reduceMotion || (instant && active)
    const opacity = useSharedValue(still ? 1 : 0)
    const shift = useSharedValue(still ? 0 : DISTANCE.swap)
    const skip = React.useRef(still)
    // set when the tab is picked, during render: the layer is there in the fade's first frame
    const [fading, setFading] = React.useState(() => active && !still)
    // a pane built in this frame fades without the layer: drawing the whole new tree into a texture first cost the frame
    const [fresh, setFresh] = React.useState(true)
    const [wasActive, setWasActive] = React.useState(active)
    if (active !== wasActive) {
        setWasActive(active)
        setFading(active)
        setFresh(false)
    }
    const layered = fading && active && !reduceMotion && !fresh

    React.useEffect(() => {
        if (skip.current) {
            skip.current = false
            if (active) return
        }
        if (!active || reduceMotion) {
            opacity.set(reduceMotion ? 1 : 0)
            shift.set(reduceMotion ? 0 : DISTANCE.swap)
            return
        }
        const { duration, ease } = swapTiming(isTablet)
        const timing = { duration, easing: Easing.bezier(...ease) }
        shift.set(withTiming(0, timing))
        opacity.set(withTiming(1, timing, finished => {
            if (finished) scheduleOnRN(setFading, false)
        }))
    }, [active, isTablet, reduceMotion, opacity, shift])

    // the animated opacity would win over the hidden pane's static 0 (reduced motion keeps it at 1): hidden is 0 here too
    const style = useAnimatedStyle(() => active
        ? { opacity: opacity.get(), transform: [{ translateY: shift.get() }] }
        : { opacity: 0, transform: [{ translateY: 0 }] })
    const { style: paneStyle, ...paneProps } = { style: undefined, ...tabPaneProps(active) }
    return <Animated.View renderToHardwareTextureAndroid={layered} {...paneProps} style={[paneStyle, style]} className="gap-6">
        <PaneContent active={active}>{children}</PaneContent>
    </Animated.View>
}

/**
 * A hidden tab keeps what it last showed: a render of Discover (the subtitle, the schedule's pages, a tab switch) does not
 * rebuild the tabs behind the current one; picking a tab again renders it with what is current then.
 */
const PaneContent = React.memo(function PaneContent({ children }: { active: boolean, children: React.ReactNode }) {
    return children
}, (_prev, next) => !next.active)

/** "Fall 2026 season", "Top of Fall 2026", "Best of Summer 2026" as whole texts, so each language words season and year itself. */
function seasonTitle(t: Translate, kind: "season" | "top" | "best", { season, year }: SeasonYear) {
    if (kind === "season") {
        switch (season) {
            case "WINTER": return t(`Winter ${year} season`, `Winter-Saison ${year}`)
            case "SPRING": return t(`Spring ${year} season`, `Frühlings-Saison ${year}`)
            case "SUMMER": return t(`Summer ${year} season`, `Sommer-Saison ${year}`)
            default: return t(`Fall ${year} season`, `Herbst-Saison ${year}`)
        }
    }
    if (kind === "top") {
        switch (season) {
            case "WINTER": return t(`Top of Winter ${year}`, `Bestbewertet im Winter ${year}`)
            case "SPRING": return t(`Top of Spring ${year}`, `Bestbewertet im Frühling ${year}`)
            case "SUMMER": return t(`Top of Summer ${year}`, `Bestbewertet im Sommer ${year}`)
            default: return t(`Top of Fall ${year}`, `Bestbewertet im Herbst ${year}`)
        }
    }
    switch (season) {
        case "WINTER": return t(`Best of Winter ${year}`, `Bestbewertet im Winter ${year}`)
        case "SPRING": return t(`Best of Spring ${year}`, `Bestbewertet im Frühling ${year}`)
        case "SUMMER": return t(`Best of Summer ${year}`, `Bestbewertet im Sommer ${year}`)
        default: return t(`Best of Fall ${year}`, `Bestbewertet im Herbst ${year}`)
    }
}

/**
 * The anime rows. The genre-aware ones come first, right under the chips (spotlight, trending, both season rows); the
 * rest (aired, missed, coming soon, movies) shows every genre.
 */
// memo: no props, so a render of Discover (the tab bar, the subtitle) does not rebuild every row of the tab
const AnimeTab = React.memo(function AnimeTab() {
    const t = useTr()
    const [genre, setGenre] = useAtom(animeGenreAtom)
    const look = useDiscoverLook()
    const now = useClock()
    const seasons = React.useMemo(() => discoverSeasons(new Date(now)), [now])
    const blurAdult = !!useServerStatus()?.settings?.anilist?.blurAdultContent
    const trending = useRowItems(usePhoneListAnime({ page: 1, perPage: 20, sort: ["TRENDING_DESC"], genres: genre ? [genre] : undefined }, true), mediaOf)
    const recentRange = recentWindow(now)
    const recent = useRowItems(usePhoneRecentAiring({ page: 1, perPage: 50, ...recentRange }, true), recentOf)
    const spotlight = React.useMemo(() => pickSpotlight(trending.items, { hideAdult: blurAdult, skipUnreleased: true }), [trending.items, blurAdult])
    const rest = React.useMemo(() => withoutFeatured(trending.items, spotlight), [trending.items, spotlight])
    const qualifier = genre ? genreLabel(t, genre) : undefined
    const clearGenre = () => setGenre(null)
    // the first screen (chips, spotlight, trending) comes with the page; the rows under it one per frame once the page has
    // risen in (S22: the first open built 543–715 views in the frame of the tap, 26–31 % janky); built once, the tab stays
    const entered = useAfterPageEnter()
    const below = useStagedCount(BELOW_ROWS, { first: 0, step: 1, active: entered })

    // AniList, the server or the connection is down when both rows of the first screen fail: one notice, not a wall of them.
    // With a genre chosen the chips stay, so "All" (often still cached) is one tap away.
    if (unavailable(trending) && unavailable(recent)) return <>
        {!!genre && <GenreChips genre={genre} onChange={setGenre} />}
        <TabNotice offline={trending.offline || recent.offline} retry={() => {
            trending.retry()
            recent.retry()
        }} />
    </>

    return <>
        <GenreChips genre={genre} onChange={setGenre} />
        <Spotlight key={genre ?? ALL} items={spotlight} type="anime" loading={spotlightLoading(trending, spotlight)} stale={trending.stale} />
        <DiscoverTodayLine fresh={look.fresh} />
        <DiscoverRow title={t("Trending now", "Gerade angesagt")} qualifier={qualifier} seeAll={seeAllLinks.trending(genre)} row={{ ...trending, items: rest }}
            genre={genre} onClearGenre={clearGenre} empty={t("Nothing is trending right now.", "Gerade ist nichts angesagt.")}
            renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} />} />
        {below > 0 && <BecauseYouWatchedBlocks />}
        {below > 1 && <SeasonBlock season={seasons.current} genre={genre} onClearGenre={clearGenre}
            title={seasonTitle(t, "top", seasons.current)} />}
        {below > 2 && <SeasonBlock season={seasons.previous} genre={genre} onClearGenre={clearGenre}
            title={seasonTitle(t, "best", seasons.previous)} />}
        {below > 3 && <RecentBlock row={recent} />}
        {below > 4 && <MissedBlock />}
        {below > 5 && <AnimeBlock title={t("Coming soon", "Demnächst")} seeAll={seeAllLinks.upcoming()} variables={UPCOMING} releaseMark={false}
            empty={t("No announced anime right now.", "Gerade sind keine Anime angekündigt.")} />}
        {below > 6 && <AnimeBlock title={t("Trending movies", "Angesagte Filme")} seeAll={seeAllLinks.movies()} variables={MOVIES}
            empty={t("No movies are trending right now.", "Gerade sind keine Filme angesagt.")} />}
    </>
})

/** The anime rows under the first screen, staged in AnimeTab */
const BELOW_ROWS = 7

const UPCOMING: AnilistListAnime_Variables = { page: 1, perPage: 20, sort: ["TRENDING_DESC"], status: ["NOT_YET_RELEASED"] }
const MOVIES: AnilistListAnime_Variables = { page: 1, perPage: 20, format: "MOVIE", sort: ["TRENDING_DESC"], status: ["RELEASING", "FINISHED"] }

// A plugin can turn the server's answer into null: a broken answer shows the row's error with Reload, not "nothing here".
const mediaOf = (data: AL_ListAnime | AL_ListManga | null) => (mediaPage(data) ?? null) as Media[] | null
const recentOf = (data: AL_ListRecentAnime | null) => latestAiredPerShow(data?.Page?.airingSchedules)
const missedOf = (data: AL_BaseAnime[] | null) => (data ?? []).filter(Boolean) as Media[]
const sortedByScore = (data: AL_ListAnime | null) => {
    const media = mediaOf(data)
    return media && byMeanScore(media)
}

/** Top of this season / best of last season: score-sorted with the score under each cover, by the shared genre. */
function SeasonBlock({ season, genre, onClearGenre, title }: { season: SeasonYear, genre: string | null, onClearGenre: () => void, title: string }) {
    const t = useTr()
    const row = useRowItems(usePhoneListAnime({
        page: 1, perPage: 20, sort: ["SCORE_DESC"], season: season.season, seasonYear: season.year, genres: genre ? [genre] : undefined,
    }, true), sortedByScore)
    return <DiscoverRow title={title} qualifier={genre ? genreLabel(t, genre) : undefined} seeAll={seeAllLinks.season(season, genre)} row={row}
        genre={genre} onClearGenre={onClearGenre} empty={t("No rated anime for this season yet.", "Für diese Saison gibt es noch keine bewerteten Anime.")}
        renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} line="score" />} />
}

/** Coming soon and trending movies: no genre. */
function AnimeBlock({ title, seeAll, variables, empty, releaseMark = true }: {
    title: string
    seeAll: string
    variables: AnilistListAnime_Variables
    empty: string
    releaseMark?: boolean
}) {
    const row = useRowItems(usePhoneListAnime(variables, true), mediaOf)
    return <DiscoverRow title={title} seeAll={seeAll} row={row} empty={empty}
        renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} releaseMark={releaseMark} />} />
}

/**
 * Episodes of the last 14 days, one card per show; hidden when nothing aired. No "See all": the calendar shows the
 * user's list by default, not this row.
 */
function RecentBlock({ row }: { row: RowItems<Airing> }) {
    const t = useTr()
    const now = useClock()
    if (row.items && !row.items.length) return null
    return <DiscoverRow title={t("Aired recently", "Kürzlich ausgestrahlt")} row={row} empty=""
        renderCard={(item, width) => <DiscoverCover media={item.media!} type="anime" width={width} tag={episodeTag(t, item)} after={airedAgoLabel(t, item.airingAt, now)} />} />
}

/**
 * Sequels to finished or paused anime that are not on the list yet; shown only with titles, as on the desktop: no
 * heading that disappears again while the user scrolls to it.
 */
function MissedBlock() {
    const t = useTr()
    const row = useRowItems(usePhoneMissedSequels(true), missedOf)
    if (!row.failed && !row.offline && !row.items?.length) return null
    return <DiscoverRow title={t("You might have missed", "Vielleicht verpasst")} row={row} empty=""
        note={t("Sequels to anime on your list that you have not added yet.", "Fortsetzungen von Anime auf deiner Liste, die dort noch fehlen.")}
        renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} />} />
}

/**
 * "Because you watched {title}": AniList's recommendations to up to two anime the user finished lately, without titles on
 * their lists (because-you-watched.ts). Bones only once a source is known; a row that fails or ends up with too few
 * titles stays away without a notice.
 */
function BecauseYouWatchedBlocks() {
    const rows = useBecauseYouWatched()
    return <>{rows.map(row => <BecauseYouWatchedRow key={row.source.id} row={row} />)}</>
}

function BecauseYouWatchedRow({ row }: { row: BecauseRow }) {
    const t = useTr()
    const coverWidth = useRowCoverWidth()
    const template = t("Because you watched {0}", "Weil du {0} geschaut hast")
    const source = sourceTitle(row.source)
    const title = template.replace("{0}", () => source)
    // the words around {0} in any language, quieter than the anime's title
    const at = template.indexOf("{0}")
    const [before, after] = at < 0 ? [template, ""] : [template.slice(0, at), template.slice(at + 3)]
    // PhoneSection's head; a long title wraps to a second line (some are a sentence long), a wide screen keeps one
    return (
        <View className="gap-3">
            <View className="min-h-9 flex-row items-center">
                <SectionTitle className="min-w-0 shrink" numberOfLines={2} ellipsizeMode="tail">
                    {!!before && <Text className="text-xl leading-[27px] font-medium text-sm-text-muted">{before}</Text>}
                    {at >= 0 && source}
                    {!!after && <Text className="text-xl leading-[27px] font-medium text-sm-text-muted">{after}</Text>}
                </SectionTitle>
            </View>
            {!row.items ? (
                <CoverRowBones label={`${title}: ${t("loading", "wird geladen")}`} />
            ) : (
                <MediaCardRow data={row.items} keyOf={media => String(media.id)} renderCard={(media, width) => <DiscoverCover media={media} type="anime" width={width} />}
                    desired={coverWidth} bottom={4} />
            )}
        </View>
    )
}

const MangaTab = React.memo(function MangaTab() {
    const [genre, setGenre] = useAtom(mangaGenreAtom)
    const blurAdult = !!useServerStatus()?.settings?.anilist?.blurAdultContent
    const jp = useMangaRow("JP", genre)
    const kr = useMangaRow("KR", genre)
    const cn = useMangaRow("CN", genre)
    const spotlight = React.useMemo(() => pickSpotlight(jp.items, { hideAdult: blurAdult }), [jp.items, blurAdult])
    const rest = React.useMemo(() => withoutFeatured(jp.items, spotlight), [jp.items, spotlight])
    const clearGenre = () => setGenre(null)
    // nothing loads at all: one notice for the tab, as on Anime
    if (unavailable(jp) && unavailable(kr) && unavailable(cn)) return <>
        {!!genre && <GenreChips genre={genre} onChange={setGenre} />}
        <TabNotice offline={jp.offline || kr.offline || cn.offline} retry={() => {
            jp.retry()
            kr.retry()
            cn.retry()
        }} />
    </>
    return <>
        <GenreChips genre={genre} onChange={setGenre} />
        <Spotlight key={genre ?? ALL} items={spotlight} type="manga" loading={spotlightLoading(jp, spotlight)} stale={jp.stale} />
        <MangaRow country="JP" genre={genre} row={{ ...jp, items: rest }} onClearGenre={clearGenre} />
        <MangaRow country="KR" genre={genre} row={kr} onClearGenre={clearGenre} />
        <MangaRow country="CN" genre={genre} row={cn} onClearGenre={clearGenre} />
    </>
})

function useMangaRow(country: string, genre: string | null) {
    return useRowItems(usePhoneListManga({ page: 1, perPage: 20, sort: ["TRENDING_DESC"], countryOfOrigin: country, genres: genre ? [genre] : undefined }, true), mediaOf)
}

const MANGA_ROWS: Record<string, [string, string]> = {
    JP: ["Trending manga", "Angesagte Manga"],
    KR: ["Trending manhwa", "Angesagte Manhwa"],
    CN: ["Trending manhua", "Angesagte Manhua"],
}

function MangaRow({ country, genre, row, onClearGenre }: { country: string, genre: string | null, row: RowItems, onClearGenre: () => void }) {
    const t = useTr()
    return <DiscoverRow title={t(...MANGA_ROWS[country])} qualifier={genre ? genreLabel(t, genre) : undefined} seeAll={seeAllLinks.manga(country, genre)}
        row={row} genre={genre} onClearGenre={onClearGenre} empty={t("Nothing is trending here right now.", "Hier ist gerade nichts angesagt.")}
        renderCard={(media, width) => <DiscoverCover media={media} type="manga" width={width} />} />
}

type RowItems<T = Media> = {
    /** The items to show; undefined while there is nothing yet, or the row failed */
    items: T[] | undefined
    /** The items are the last genre's, dimmed until the new genre arrives */
    stale: boolean
    failed: boolean
    /** React Query holds the request until the connection is back */
    offline: boolean
    retry: () => void
}

type RowQuery<D> = { data: D | undefined, isError: boolean, isFetching: boolean, isPaused: boolean, refetch: () => unknown }

/**
 * A row's state: bones until the first answer, the last genre's items (dimmed) while the next genre loads, the notice
 * when the request failed (bones again while it is retried) or waits for the connection.
 */
function useRowItems<D, T>(query: RowQuery<D>, select: (data: D | null) => T[] | null): RowItems<T> {
    const last = useLastData(query.data)
    const refreshes = React.useContext(RowRefreshContext)
    const { refetch } = query
    React.useEffect(() => {
        if (!refreshes) return undefined
        const refresh = async () => refetch()
        refreshes.add(refresh)
        return () => void refreshes.delete(refresh)
    }, [refreshes, refetch])
    // `select` is a module-level function per row; the items only change with the data. null: a broken answer.
    const selected = React.useMemo(() => last === undefined ? undefined : select(last ?? null), [last, select])
    const items = selected ?? undefined
    const waiting = query.data === undefined
    const failed = listRowState(query, waiting ? undefined : items) === "error"
    const offline = waiting && query.isPaused
    return {
        items: failed || offline ? undefined : items,
        stale: waiting && !failed && !offline && items !== undefined,
        failed,
        offline,
        retry: () => void query.refetch(),
    }
}

const unavailable = (row: RowItems<unknown>) => row.failed || row.offline

/** Bones while the trending titles load, also while a new genre loads after one without titles. */
const spotlightLoading = (row: RowItems, spotlight: Media[]) => !unavailable(row) && (!row.items || (row.stale && !spotlight.length))

/** "See all" opens Search with the row's query; the stamp makes the same link arrive again after the search was changed. */
function useSeeAll() {
    const router = useRouter()
    return (link: string) => router.push(`${link}&at=${Date.now()}`)
}

/** One section of covers with its "See all" link, row bones, failure notice or empty state. */
function DiscoverRow<T>({ title, qualifier, note, seeAll, row, empty, genre, onClearGenre, renderCard }: {
    title: string
    /** The active genre, quiet next to the title */
    qualifier?: string
    note?: string
    seeAll?: string
    row: RowItems<T>
    empty: string
    /** With a genre, an empty row offers to show all genres */
    genre?: string | null
    onClearGenre?: () => void
    renderCard: (item: T, width: number) => React.ReactElement
}) {
    const t = useTr()
    const offlineAware = useOfflineAware()
    const openSeeAll = useSeeAll()
    const coverWidth = useRowCoverWidth()
    // the last genre's covers dim while the next ones load, then the new ones rise in (usePhoneSwap)
    const swapStyle = useSwapStyle(qualifier ?? "", { dimmed: row.stale })
    const { titleClass } = useDiscoverLook()
    return (
        <PhoneSection title={title} count={qualifier} note={note} titleClassName={titleClass}
            action={!!seeAll && <TextAction brand label={t("Show all", "Alle anzeigen")} onPress={() => openSeeAll(seeAll)} />}>
            {row.failed ? (
                <Notice text={offlineAware(["Couldn't load this row.", "Diese Reihe konnte nicht geladen werden."],
                    ["No internet connection, so this row couldn't load.", "Keine Internetverbindung, deshalb konnte diese Reihe nicht geladen werden."])}>
                    <TextAction label={t("Reload", "Neu laden")} onPress={row.retry} />
                </Notice>
            ) : row.offline ? (
                <Notice text={t("No internet connection. This row loads when you're back online.", "Keine Internetverbindung. Die Reihe lädt, sobald du wieder online bist.")} />
            ) : !row.items || (row.stale && !row.items.length) ? (
                <CoverRowBones label={`${title}: ${t("loading", "wird geladen")}`} />
            ) : !row.items.length ? (
                genre && onClearGenre ? <GenreEmpty onClear={onClearGenre} /> : <Text className="text-sm leading-[21px] text-sm-text-muted">{empty}</Text>
            ) : (
                <Animated.View accessibilityState={{ busy: row.stale }} style={swapStyle}>
                    {/* Home's row: snaps on whole pixels; a new genre starts at its first cover, the covers stay mounted */}
                    <MediaCardRow data={row.items} renderCard={renderCard} desired={coverWidth} restartKey={qualifier} bottom={4} />
                </Animated.View>
            )}
        </PhoneSection>
    )
}

/** A genre hides every title of a row: say so and offer all genres again, right where the user looks. */
function GenreEmpty({ onClear }: { onClear: () => void }) {
    const t = useTr()
    return <PhoneEmpty title={t("Nothing in this genre here", "In diesem Genre gibt es hier nichts")}
        text={t("Pick another genre above, or show all genres.", "Wähle oben ein anderes Genre oder zeige alle Genres.")}>
        <Button intent="secondary" onPress={onClear}>{t("All genres", "Alle Genres")}</Button>
    </PhoneEmpty>
}

/** Discover as a whole did not load: one notice with one Try again. */
function TabNotice({ offline, retry }: { offline: boolean, retry: () => void }) {
    const t = useTr()
    const router = useRouter()
    const offlineAware = useOfflineAware()
    return <Notice text={offline
        ? t("No internet connection. Discover loads when you're back online.", "Keine Internetverbindung. Entdecken lädt, sobald du wieder online bist.")
        : offlineAware(["Discover couldn't be loaded.", "Entdecken konnte nicht geladen werden."],
            ["No internet connection, so Discover couldn't be loaded.", "Keine Internetverbindung, deshalb konnte Entdecken nicht geladen werden."])}>
        {!offline && <TextAction label={t("Try again", "Erneut versuchen")} onPress={retry} />}
        <TextAction label={t("Watch downloads", "Downloads ansehen")} onPress={() => router.push("/android-downloads")} />
    </Notice>
}

/** One genre for every genre-aware row; tapping the chosen genre again goes back to All. */
function GenreChips({ genre, onChange }: { genre: string | null, onChange: (genre: string | null) => void }) {
    const t = useTr()
    const chips = React.useMemo(() => [{ value: ALL, label: t("All", "Alle") }, ...ADVANCED_SEARCH_MEDIA_GENRES.map(value => ({ value, label: genreLabel(t, value) }))], [t])
    return <ChipRow label={t("Genre", "Genre")} chips={chips} selected={[genre ?? ALL]}
        onSelect={value => onChange(value === ALL || value === genre ? null : value)} />
}

/** The first trending titles as wide picture cards; swipe for the next. On a phone two and a peek of the third (P17). */
function Spotlight({ items, type, loading, stale }: { items: Media[], type: MediaType, loading: boolean, stale: boolean }) {
    const t = useTr()
    const { width } = useWindowDimensions()
    const tablet = useIsTabletScreen()
    // the card in view: only it and the next ask ani.zip for their Fanart (heroFanartIds)
    const [visible, setVisible] = React.useState(0)
    if (loading) return <FeatureBones label={t("Loading the spotlight", "„Im Fokus“ wird geladen")} />
    if (!items.length) return null
    const gutter = 16
    // .ps-feature: min(86vw, 22rem), on a phone two across (featureCardWidth); a single card takes the whole row
    // the step on whole device pixels, so the spotlight snaps without drift (snapRow)
    const compact = !tablet && items.length > 1
    const { width: cardWidth, snapInterval } = snapRow(items.length === 1 ? Math.min(width - gutter * 2, 1152) : featureCardWidth(width, tablet), PixelRatio.get(), featureGap(tablet))
    const asking = type === "anime" ? heroFanartIds(items.map(media => media.id), visible) : []
    const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => setVisible(Math.round(event.nativeEvent.contentOffset.x / Math.max(1, snapInterval)))
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={t("Spotlight", "Im Fokus")} accessibilityState={{ busy: stale }}
            snapToInterval={snapInterval} snapToAlignment="start" decelerationRate="fast" onMomentumScrollEnd={settle} onScrollEndDrag={settle}
            style={{ marginHorizontal: -gutter, opacity: stale ? 0.5 : 1 }} contentContainerStyle={{ paddingHorizontal: gutter, gap: featureGap(tablet) }}>
            {items.map(media => <FeatureCard key={media.id} media={media} type={type} width={cardWidth} compact={compact}
                fanartMode={type !== "anime" ? "skip" : asking.includes(media.id) ? "ask" : "hold"} />)}
        </ScrollView>
    )
}

/**
 * A spotlight card: banner (or the cover's upper part), title, "Fall 2026 · TV · 82%" (manga: the format only when it is
 * not plain manga); long press opens the card menu like a cover's.
 */
const FEATURE_COVER_LOOK = { position: { top: "20%" } } as const
/** `rounded-surface` (1rem) in dp */
const FEATURE_RADIUS = 16
/** `rounded-surface-sm` (0.75rem): the phone's two-across picture, as the covers of the rows */
const COMPACT_FEATURE_RADIUS = 12
/** New (#17): a card's picture rounds 20dp, iOS 27's poster corner */
const NEW_CARD_RADIUS = 20
const FEATURE_SCRIM = "linear-gradient(180deg, rgba(12,12,14,0) 20%, rgba(12,12,14,0.65) 55%, rgba(12,12,14,0.9) 100%)"
/** New: the glass rim of iOS 27's cards, a light hairline around the picture */
const FEATURE_RIM = "inset 0px 0px 0px 1px rgba(255,255,255,0.16)"

const FeatureCard = React.memo(function FeatureCard({ media, type, width, compact, fanartMode }: {
    media: Media
    type: MediaType
    width: number
    /** Phone, two across: the picture 16:9 on top, title and season under it */
    compact: boolean
    fanartMode: HeroFanartMode
}) {
    const t = useTr()
    const fade = useImageFade()
    const { setPreviewModalMediaId } = useMediaPreviewModal()
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
    const format =media.format && !(type === "manga" && media.format === "MANGA") ? FORMAT_LABELS[media.format] : undefined
    const hideScore = !!useServerStatus()?.settings?.anilist?.hideAudienceScore
    const meta = [seasonYearLabel(t, media), format ? t(...format) : "", scoreLabel(t, media.meanScore, hideScore)].filter(Boolean).join(" · ")
    // ani.zip's Fanart (anime in view and the next) before the banner; no picture while its answer is still on the way
    const backdrop = useHeroBackdrop(media, fanartMode)
    const spoilerTheme = useThemeSettings()
    const spoilerBlur = type === "anime" && !!spoilerTheme.hideAnimeSpoilers && !!spoilerTheme.hideAnimeSpoilerThumbnails
    // Kritik 12: always a sharp picture. With spoiler pictures hidden the scene picture gives way to the cover (key art, no
    // spoiler) instead of a blur; without a banner the cover too
    const coverUri = media.coverImage?.extraLarge || media.coverImage?.large || ""
    const coverFallback = spoilerBlur || (!backdrop.fanart && !media.bannerImage)
    const pictureUri = getImageUrl(spoilerBlur ? coverUri : backdrop.uri)
    // the banner narrows into the page's cover and cross-fades into it (cover-flight.tsx)
    const { coverRef, onLoad, hidden, open } = useCoverFlightSource(media.id, pictureUri, getImageUrl(coverUri),
        coverFallback ? FEATURE_COVER_LOOK : undefined)
    const listItems = useCardListItems(media, type, open)
    const look = useDiscoverLook()
    const radius = look.fresh ? compact ? NEW_CARD_RADIUS : look.spotlightRadius : compact ? COMPACT_FEATURE_RADIUS : FEATURE_RADIUS
    const menu = <CardMenu anchor={menuAt} title={title} onClose={closeMenu}
        items={[{ id: "preview", label: t("Preview", "Vorschau"), icon: Eye, onPress: () => setPreviewModalMediaId(media.id, type) }, ...listItems]} />
    const picture = <Image
        source={pictureUri}
        recyclingKey={String(media.id)}
        cachePolicy="memory-disk"
        contentFit="cover"
        // A cover in place of a banner shows its upper part (faces, logo) rather than the middle band.
        contentPosition={coverFallback ? FEATURE_COVER_LOOK.position : "center"}
        transition={fade}
        onLoad={onLoad}
        // the card has no clipping frame (a clip per card costs every frame of a scroll): the picture and the scrim round themselves
        style={{ position: "absolute", inset: 0, borderRadius: radius, opacity: hidden ? 0 : 1 }}
        accessibilityIgnoresInvertColors
    />
    if (compact) {
        // the short line: season and score; the format stays in the card's name
        const shortMeta = [seasonYearLabel(t, media), scoreLabel(t, media.meanScore, hideScore)].filter(Boolean).join(" · ")
        const cardPress = (
            <Pressable
                style={{ width }}
                accessibilityRole="link"
                accessibilityLabel={[title, meta].filter(Boolean).join(", ")}
                accessibilityHint={t("Long press for more", "Lange drücken für mehr")}
                onPress={() => open(mediaEntryHref(type, media.id))}
                onLongPress={event => setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
                delayLongPress={500}
                className={cn(look.fresh ? "gap-3" : "gap-2", "active:opacity-80")}
            >
                {menu}
                {/* the picture is the flight's source: the banner narrows into the page's cover from here */}
                <View ref={coverRef} collapsable={false} className={cn("aspect-video w-full bg-sm-surface-control", !look.fresh && "rounded-surface-sm")}
                    style={look.fresh ? { borderRadius: radius } : undefined}>{picture}</View>
                <View className="gap-0.5 px-0.5">
                    <Text numberOfLines={2} className="text-[14px] font-semibold leading-[19px]" style={look.fresh ? { minHeight: 38 } : undefined}>{title}</Text>
                    {!!shortMeta && <Text numberOfLines={1} className="text-xs text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>{shortMeta}</Text>}
                </View>
            </Pressable>
        )
        // New (#17): the banner itself is the card, no tile around it
        return cardPress
    }
    return (
        <Pressable
            ref={coverRef}
            collapsable={false}
            style={look.fresh ? { width, minHeight: look.spotlightMinHeight, borderRadius: radius, padding: 20 } : { width }}
            accessibilityRole="link"
            accessibilityLabel={[title, meta].filter(Boolean).join(", ")}
            accessibilityHint={t("Long press for more", "Lange drücken für mehr")}
            onPress={() => open(mediaEntryHref(type, media.id))}
            onLongPress={event => setMenuAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
            delayLongPress={500}
            className="min-h-[216px] justify-end gap-1.5 rounded-surface bg-sm-surface-control p-4 active:opacity-90"
        >
            {menu}
            {picture}
            {/* the neutral scrim under the text (.ps-feature::before: black 0 → .78 from 25 %); r16 (Nick 10.11., on purpose unlike
                2.0.32/2.0.33): dark sooner, in the resume tile's near-black, so the title also reads on bright, busy pictures */}
            <View pointerEvents="none" className="absolute inset-0 rounded-surface"
                style={look.fresh ? { backgroundImage: FEATURE_SCRIM, borderRadius: radius, boxShadow: FEATURE_RIM } : { backgroundImage: FEATURE_SCRIM }} />
            <Text numberOfLines={look.fresh ? 3 : 4} className={look.fresh ? "text-[22px] font-bold leading-[27px] text-white" : "text-[17px] font-bold leading-[22px] text-white"}>{title}</Text>
            {!!meta && <Text className={look.fresh ? "text-[14px] font-medium text-white/85" : "text-[13px] text-white/80"} style={{ fontVariant: ["tabular-nums"] }}>{meta}</Text>}
        </Pressable>
    )
})

/**
 * A cover of the rows, with what MediaEntryCard shows on the phone: the library mark in the score's tab, lower left the
 * episodes left (with the theme's unwatched count) and the episode (aired rows) or whether it is airing or upcoming. Under the title the list status in the accent, else season and year (manga: start year; season
 * rows: the score they are sorted by).
 */
const DiscoverCover = React.memo(function DiscoverCover({ media, type, width, tag, after, line = "season", releaseMark = true }: {
    media: Media
    type: MediaType
    width: number
    /** Bottom-left mark instead of the release status (aired rows: the episode) */
    tag?: string
    /** After the list status (aired rows: how long ago); the card's name then lists every part */
    after?: string
    line?: "season" | "score"
    /** Off where the row says it already (Coming soon) */
    releaseMark?: boolean
}) {
    const t = useTr()
    const serverStatus = useServerStatus()
    const { showAnimeUnwatchedCount } = useThemeSettings()
    const { listData, libraryData } = useDiscoverEntry(type, media.id)
    const status = listStatusLabel(t, type, listData?.status)
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || ""
    // the score stands on the cover as 0–10 (CoverBadges, 4.5.1), so the line names the season, not "88%"
    const fallback = type === "manga" ? String(media.startDate?.year ?? "") : seasonYearLabel(t, media)
    const total = type === "anime" ? (media as AL_BaseAnime).episodes : (media as AL_BaseManga).chapters
    const watching = listData?.status === "CURRENT" || listData?.status === "REPEATING"
    // As MediaEntryCard's unwatched badge: the library's count when the files are there, else the aired episodes not seen.
    const fresh = type === "anime" && watching && showAnimeUnwatchedCount ? (libraryData?.mainFileCount ? libraryData.unwatchedCount
        : Math.max(0, anilist_getCurrentEpisodes(media as AL_BaseAnime) - (listData?.progress ?? 0))) : 0
    // named as My lists names the same count; the library has its mark in the score's tab, as everywhere
    const badge = fresh > 0 ? t(`${fresh} left`, `${fresh} offen`) : undefined
    const release = releaseMark && (media.status === "RELEASING" || media.status === "NOT_YET_RELEASED") ? t(...MEDIA_STATUS_LABELS[media.status]) : undefined
    const meta = after
        ? <>{!!status && <><Text className="text-xs font-semibold text-sm-accent">{status}</Text>{" · "}</>}{after}</>
        : status || fallback
    // New (#17): the poster is the card (PhoneCoverCard's look), no tile around it
    const card = <PhoneCoverCard media={media} type={type} width={width} blurAdult={!!serverStatus?.settings?.anilist?.blurAdultContent}
        badge={badge} badgeFirst={false} inLibrary={!!libraryData?.mainFileCount} tag={tag ?? release} meta={meta} metaTone={!after && status ? "accent" : undefined}
        label={after ? [title, tag, status, after].filter(Boolean).join(", ") : undefined}
        progress={listData?.progress && listData.status !== "COMPLETED" ? { value: listData.progress, total: total ?? 0 } : undefined} />
    return card
})

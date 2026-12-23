import type { AL_MangaDetailsById_Media, Manga_Entry } from "@/api/generated/types"
import { useGetMangaEntry, useGetMangaEntryDetails } from "@/api/hooks/manga.hooks"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { ActionRow, RowGroup } from "@/components/shared/phone-kit"
import { PluginPageButtons, usePluginActions, useRunPluginAction } from "@/main/_features/plugin/plugin-actions"
import { PluginTrayButton } from "@/main/_features/plugin/plugin-tray"
import { PluginWebviewSlot } from "@/main/_features/plugin/plugin-webview"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { plural, useTr } from "@/lib/app-language"
import { copyToClipboard, openInAppBrowser } from "@/lib/helpers/browser"
import { useRouter } from "@/lib/navigation"
import { usePageTrail } from "@/lib/nav/use-page-trail"
import { getImageUrl } from "@/lib/server/assets"
import { getCustomSourceMediaSiteUrl, isCustomSource } from "@/lib/server/utils"
import { entryColumnGaps, entryColumnWidth, WIDE_MIN_WIDTH } from "@/lib/tablet-ui"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { accentGlow, type GlowStop, type Palette } from "@/lib/theme/palette"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { MediaEntryCharactersSection } from "@/main/_features/media/_components/media-entry-characters-section"
import { EntryAboutLinks } from "@/main/_features/media/_components/entry-about-links"
import { MediaCardRow, MediaCardRowSkeleton } from "@/main/_features/media/_components/media-card-row"
import { AnilistMediaEntryButton, AnilistMediaEntrySheet } from "@/main/_features/media/_containers/anilist-media-entry-sheet"
import { userScoreColor } from "@/main/_features/media/_lib/media-card"
import { MEDIA_STATUS_LABELS, plainDescription } from "@/main/_features/media/_lib/media-labels"
import { listStatusLabel } from "@/main/discover/_lib/discover-phone"
import { Heading, RelatedCard, type RelatedCardData, relationLabel } from "@/main/entry/_components/relations-recommendations-section"
import { EntryFacts } from "@/main/entry/_components/entry-facts"
import { EntryCredits } from "@/main/entry/_components/entry-credits"
import type { StaffEdgeInput, TagInput } from "@/main/entry/_lib/entry-credits"
import { ExternalRow, ShareRow } from "@/main/entry/_containers/entry-actions/anime-entry-phone-menu"
import { ChapterList, mangaReadActionAtom } from "@/main/manga/_containers/chapter-list/chapter-list"
import { useHandleMangaDownloadData } from "@/main/manga/_lib/handle-manga-downloads"
import { mangaRelations, publishingPeriod } from "@/main/manga/_lib/manga-meta"
import { useMangaChapterTotal } from "@/main/manga/_lib/use-manga-chapter-total"
import { useFocusEffect, useLocalSearchParams } from "expo-router"
import { Image } from "expo-image"
import { useAfterPageEnter, useCoverFlightTarget } from "@/components/shared/cover-flight"
import { usePageBottomPad, usePageTop } from "@/components/shared/phone-screen"
import { useImageFade } from "@/components/ui/core/image-fade"
import { useAtomValue, useSetAtom } from "jotai"
import BookOpen from "lucide-react-native/icons/book-open"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Copy from "lucide-react-native/icons/copy"
import EllipsisVertical from "lucide-react-native/icons/ellipsis-vertical"
import FolderDown from "lucide-react-native/icons/folder-down"
import Puzzle from "lucide-react-native/icons/puzzle"
import Star from "lucide-react-native/icons/star"
import React from "react"
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import Animated, { Extrapolation, interpolate, useAnimatedRef, useAnimatedStyle, useReducedMotion, useScrollOffset } from "react-native-reanimated"
import { FloatingBackHead, RoundButton } from "@/components/shared/floating-head"
import { entryBannerAtom, entryBannerShown } from "@/lib/theme/ui-settings"
import { usePart } from "@/lib/theme/use-ui-settings"
import { animeHeadSlots } from "@/main/entry/_lib/anime-head"
import { AnimeEntryBanner, AnimeEntryBannerVeil, ClassicTopRow } from "@/main/entry/_containers/anime-entry-head"
import { NewMangaHeader } from "@/main/manga/_containers/manga-entry-head"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { __manga_selectedChapterAtom } from "@/main/manga/_lib/handle-chapter-reader"

/*
 * The manga page (manga/entry/page.tsx, manga meta-section.tsx on the shared mobile-anime-header, mobile-anime.css +
 * tablet.css): the same header as an anime page (cover, title, progress with Edit), the read action the chapter list
 * publishes (start / continue / resume with the chapter and page), About this manga, More; then the chapters, the
 * characters and the manga's anime adaptations and recommendations. Tablets from 1000dp: header left, chapters right.
 * The progress counts against getMangaChapterTotal, the same total as the library's cards (AniList's count or the newest
 * chapter of the saved source), so both show "50 / 120" (§9). Plugins (2.17): the puzzle and their buttons beside More,
 * their items in More, their pages in the page's slots.
 * Nick 10.11.: no 3.5rem top bar over the page any more (on purpose unlike 2.0.32): the page starts at the same top as every
 * page (page-top.ts) and "Manga downloads" (chapter-downloads-button.tsx, `.mobile-topbar-downloads`) joins More.
 */

function pageTint(top: number, palette: Palette) {
    const stops: GlowStop[] = [[0.16, 0], [0.11, 56], [0.085, 172], [0.055, 312], [0.028, 453], [0.01, 581]]
    return accentGlow(stops.map(([alpha, at]) => [alpha, at + top] as const), 696 + top, palette)
}

export function MangaEntryPage() {
    const colors = useThemeColors()
    const palette = usePalette()
    const t = useTr()
    const router = useRouter()
    const params = useLocalSearchParams<{ id?: string }>()
    const mediaId = params.id ? params.id : null
    // a manga opened from this page takes over the same page; Back goes back through them
    const { trail, trailBack } = usePageTrail(mediaId)
    const onBack = () => trail.length > 0 ? trailBack() : router.back()
    const { data: entry, isLoading, isError, refetch, isFetching } = useGetMangaEntry(mediaId)
    const { data: details, isLoading: detailsLoading } = useGetMangaEntryDetails(mediaId)
    const { downloadData, downloadDataLoading } = useHandleMangaDownloadData(mediaId)
    const scrollRef = useAnimatedRef<Animated.ScrollView>()
    // R16 (Stresstest 2): New builds the page as the New anime page (glass Back, banner, NewMangaHeader); Classic stays
    const headSlots = animeHeadSlots(usePart("anime-header") === "new" ? "new" : "classic")
    const fresh = headSlots.fresh
    // R19 (Nick): the banner can be turned off in Settings › UI
    const banner = entryBannerShown(fresh, useAtomValue(entryBannerAtom))
    const pageScroll = useScrollOffset(scrollRef)
    const edgeStyle = useAnimatedStyle(() => ({ opacity: interpolate(pageScroll.get(), [80, 200], [0, 1], Extrapolation.CLAMP) }))
    // the wide tablet's left column, which scrolls on its own (r16)
    const columnRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    const chaptersY = React.useRef(0)
    const insets = useSafeAreaInsets()
    const top = usePageTop()
    const barHeight = useNavBarHeight()
    const { rail, isTablet, window } = useTabletLayout()
    const pageBottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const wide = isTablet && window.width >= WIDE_MIN_WIDTH
    const [moreOpen, setMoreOpen] = React.useState(false)
    // the head is built anew when the tablet is turned: its open About and the edit sheet are kept here
    const [aboutOpen, setAboutOpen] = React.useState(false)
    const [editOpen, setEditOpen] = React.useState(false)
    // ...for this manga only: the page stays mounted and the next one starts closed
    const [headFor, setHeadFor] = React.useState(mediaId)
    if (headFor !== mediaId) {
        setHeadFor(mediaId)
        setAboutOpen(false)
        setEditOpen(false)
    }
    const reduceMotion = useReducedMotion()
    const setSelectedChapter = useSetAtom(__manga_selectedChapterAtom)

    React.useEffect(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false })
        columnRef.current?.scrollTo({ y: 0, animated: false })
    }, [mediaId])
    // Leaving the page closes its reader (the reader reads from this page's chapter list)
    useFocusEffect(React.useCallback(() => () => setSelectedChapter(undefined), [setSelectedChapter]))
    // A failed load (offline, server busy) shows an error with retry instead of leaving the page
    React.useEffect(() => {
        if (!mediaId || (!isLoading && !entry && !isError)) router.push("/")
    }, [entry, isLoading, isError, mediaId, router])

    const jumpTo = React.useCallback((y: number) => {
        scrollRef.current?.scrollTo({ y: Math.max(0, chaptersY.current + y - 160), animated: !reduceMotion })
    }, [reduceMotion])

    // characters and recommendations (below the screen) come once the page has come in
    const moreReady = useAfterPageEnter(mediaId)

    if (isLoading) return <View className="flex-1 items-center justify-center"><ActivityIndicator color={colors.smAccent} size="large" /></View>
    if (!entry && isError) return <View className="flex-1 items-center justify-center gap-4 px-6">
        <Text className="text-center text-lg font-semibold">{t("This manga could not be loaded.", "Dieser Manga konnte nicht geladen werden.")}</Text>
        <Button intent="secondary" loading={isFetching} onPress={() => void refetch()}>{t("Try again", "Erneut versuchen")}</Button>
    </View>
    if (!entry?.media || !mediaId) return null

    // the same top as every page (page-top.ts) + `[data-mobile-anime]`'s 1rem (on the phone the head's `pt-4`)
    const contentTop = top + (rail ? 16 : 0) + (fresh ? headSlots.topRoom : 0)
    const toggleAbout = (textTop?: number) => {
        // "Less" stands below a long text: its start comes back into view, else the page would stand at the chapters
        if (!wide && textTop !== undefined && textTop < contentTop) scrollRef.current?.scrollTo({ y: Math.max(0, pageScroll.get() + textTop - contentTop), animated: false })
        setAboutOpen(open => !open)
    }
    const headState = { aboutOpen, onAbout: toggleAbout, onEdit: () => setEditOpen(true) }
    const header = fresh
        ? <NewMangaHeader {...headState} entry={entry} details={details} wide={wide} tablet={rail}
            about={<AboutManga entry={entry} title={entry.media.title?.userPreferred || entry.media.title?.romaji || entry.media.title?.english || "Manga"} details={details} tablet={rail} more />} />
        : <MangaHeader onBack={onBack} {...headState} entry={entry} details={details} detailsLoading={detailsLoading} wide={wide} tablet={rail} onMore={() => setMoreOpen(true)} />
    const chapters = <View onLayout={event => { chaptersY.current = event.nativeEvent.layout.y }} className={wide ? "min-w-0" : rail ? "pt-4" : "p-4"}>
        <ChapterList key={mediaId} mediaId={mediaId} entry={entry} downloadData={downloadData} downloadDataLoading={downloadDataLoading} onJumpTo={jumpTo} />
        <PluginWebviewSlot slot="after-manga-entry-chapter-list" />
    </View>
    const more = moreReady && <View className={cn("gap-6", rail ? "pt-6" : "px-4")}>
        <MediaEntryCharactersSection details={details} loading={detailsLoading} />
        <MangaRecommendations entry={entry} details={details} loading={detailsLoading} />
    </View>

    const scrollPadding = {
        paddingTop: contentTop,
        paddingBottom: pageBottom,
    }

    const bannerHeight = Math.round(window.height * 0.55)
    return <>
        {banner && wide && <AnimeEntryBanner media={entry.media} height={bannerHeight} follow={pageScroll} />}
        {banner && wide && <AnimeEntryBannerVeil height={bannerHeight} left={0} edge={0} follow={pageScroll} />}
        {/* one tree for both layouts (as on the anime page): turning the tablet does not remount the chapter list, which would
            forget its tab, Unread/All and the rows shown; only the left column comes and goes */}
        <View className={wide ? "flex-1 flex-row px-6" : "flex-1"} style={wide ? { columnGap: window.width >= 1400 ? 48 : 40 } : undefined}>
            {/* tablet.css kept the header in view while the chapters scroll (`position: sticky`); r16 (Nick 10.11.): only the right
                column scrolls, a header taller than the screen scrolls on its own; characters and recommendations follow the chapters */}
            {wide ? <ScrollView ref={columnRef} style={{ width: entryColumnWidth(window.width), flexGrow: 0 }} contentContainerStyle={scrollPadding}
                showsVerticalScrollIndicator={false}>
                {header}
            </ScrollView> : null}
            <Animated.ScrollView ref={scrollRef} style={wide ? { minWidth: 0, flex: 1 } : { flex: 1 }}
                contentContainerStyle={wide ? scrollPadding
                    : { ...scrollPadding, width: "100%", alignSelf: "center", paddingHorizontal: rail ? 24 : 0, ...(!rail && !fresh ? { backgroundImage: pageTint(0, palette) } : null) }}>
                {banner && !wide && <AnimeEntryBanner media={entry.media} height={scrollPadding.paddingTop + (rail ? 300 : 240)}
                    style={{ top: -scrollPadding.paddingTop, left: rail ? -24 : 0, right: rail ? -24 : 0 }} />}
                {!wide && <View className={rail ? "pb-2" : fresh ? "px-4 pt-4" : "px-4 pb-2 pt-4"}>{header}</View>}
                {chapters}
                {more}
                <View className={wide || rail ? "" : "px-4"}><PluginWebviewSlot slot="manga-entry-screen-bottom" /></View>
            </Animated.ScrollView>
        </View>
        {fresh && <FloatingBackHead onBack={onBack} edgeStyle={edgeStyle}
            actions={<RoundButton label={t("More for this manga", "Mehr zu diesem Manga")} onPress={() => setMoreOpen(true)}>
                <EllipsisVertical size={22} color={colors.smText} />
            </RoundButton>} />}
        {editOpen && !!entry.listData && <AnilistMediaEntrySheet media={entry.media} listData={entry.listData} type="manga" open={editOpen} onOpenChange={setEditOpen} />}
        <MangaEntryPhoneMenu entry={entry} open={moreOpen} onOpenChange={setMoreOpen} />
    </>
}

/** mobile-anime-header.tsx for manga: identity, progress with Edit, the read action, About, More */
function MangaHeader({ entry, details, detailsLoading, wide, tablet, onBack, onMore, aboutOpen, onAbout, onEdit }: {
    entry: Manga_Entry
    details?: AL_MangaDetailsById_Media
    detailsLoading: boolean
    wide: boolean
    tablet: boolean
    onBack: () => void
    onMore: () => void
    /** kept by the page: turning the tablet builds the head anew, the open text and the edit sheet stay */
    aboutOpen: boolean
    onAbout: () => void
    onEdit: () => void
}) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    const router = useRouter()
    const { width } = useWindowDimensions()
    const media = entry.media!
    const listData = entry.listData
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || "Manga"
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    const coverWidth = wide ? (width >= 1400 ? 208 : 176) : tablet ? 136 : 88
    const status = media.status && MEDIA_STATUS_LABELS[media.status] ? t(...MEDIA_STATUS_LABELS[media.status]) : media.status
    const total = useMangaChapterTotal(entry.mediaId, media.chapters, listData?.progress)
    const readAction = useAtomValue(mangaReadActionAtom)
    // the tapped cover flies into this one (cover-flight.tsx); hidden until it lands
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden } = useCoverFlightTarget(media.id, cover ? getImageUrl(cover) : undefined)
    const fade = useImageFade()

    // wide: tablet.css's header column (identity margin + the header's 1rem gap); the phone keeps the plain 1rem gap
    const gaps = wide ? entryColumnGaps("manga") : null
    const more = <Pressable accessibilityRole="button" accessibilityLabel={t("More for this manga", "Mehr zu diesem Manga")} onPress={onMore}
        className={cn("h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-raised active:bg-sm-accent-soft", tablet ? "pl-3.5 pr-[18px]" : "w-12")}>
        <EllipsisVertical size={tablet ? 18 : 22} color={tablet ? colors.smText : colors.smTextMuted} />
        {tablet && <Text className="text-sm font-semibold">{t("More", "Mehr")}</Text>}
    </Pressable>
    return <View className={gaps ? undefined : "gap-4"}>
        {!tablet && <ClassicTopRow onBack={onBack} more={more} />}
        <View className={cn(wide ? "items-start gap-4" : "flex-row flex-wrap items-end gap-4")}>
            <View ref={coverRef} collapsable={false} style={{ width: coverWidth, aspectRatio: tablet ? 23 / 33 : 88 / 124, elevation: 10, shadowColor: "#000", shadowOpacity: 0.8, shadowRadius: 14, shadowOffset: { width: 0, height: 12 } }}
                className="items-center justify-center overflow-hidden rounded-surface-sm border border-white/5 bg-sm-surface-control">
                {cover ? <Image source={getImageUrl(cover)} cachePolicy="memory-disk" recyclingKey={getImageUrl(cover)} priority="high" contentFit={tablet ? "cover" : "contain"} style={{ position: "absolute", inset: 0, opacity: coverHidden ? 0 : 1 }}
                    onLoad={onCoverLoad} transition={coverHidden ? null : fade} accessibilityLabel={t("Manga cover", "Manga-Cover")} accessibilityIgnoresInvertColors />
                    : <View accessible accessibilityLabel={t("No cover", "Kein Cover")}><BookOpen size={28} color={colors.smTextSubtle} /></View>}
            </View>
            <View className={cn("min-w-0", !wide && "min-w-[160px] flex-1")}>
                <Text accessibilityRole="header" numberOfLines={4} className={cn("font-bold text-sm-text", tablet ? "text-[28px] leading-[35px] tracking-[-0.56px]" : "text-[22px] leading-[28px] tracking-[-0.44px]")}>{title}</Text>
                <Muted className="mt-1.5">{[publishingPeriod(t, media), status].filter(Boolean).join(" · ")}</Muted>
            </View>
        </View>
        <EntryFacts kind="manga" rankings={details?.rankings} genres={(media.genres?.length ? media.genres : details?.genres) ?? []}
            loading={detailsLoading && !details} wide={wide} />

        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 border-y border-sm-line py-3" style={gaps ? { marginTop: gaps.progress } : undefined}>
            <View className="min-w-0 flex-1">
                <Text className="text-[11px] leading-6 font-semibold uppercase tracking-[0.88px] text-sm-text-subtle">{t("Your progress", "Dein Fortschritt")}</Text>
                <View className="h-8 flex-row items-center gap-2">
                    {!!listData?.score && <View className="flex-row items-center gap-1 rounded-full px-2 py-0.5" style={{ backgroundColor: userScoreColor(listData.score) }}>
                        <Star size={14} color="#fff" fill={listData.score >= 90 ? "#fff" : "transparent"} />
                        <Text className="text-base font-bold text-white">{listData.score / 10}</Text>
                    </View>}
                    <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white")}>
                        {listData?.progress ?? 0}
                        <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white", (!listData?.progress || listData.progress !== total) && (light ? "text-sm-text-muted" : "opacity-60"))}>{total ? `/${total}` : ""}</Text>
                    </Text>
                </View>
            </View>
            <AnilistMediaEntryButton media={media} listData={listData} type="manga" onEdit={onEdit} />
            {!!listData?.status && <Muted className="w-full">{listStatusLabel(t, "manga", listData.status)}{listData.repeat ? ` · ${plural(t, listData.repeat, ["1 reread", "{0} rereads"], ["1 Wiederholung", "{0} Wiederholungen"])}` : ""}</Muted>}
        </View>

        {/* tablet.css: 18rem at the start; in the wide column it runs the column's width */}
        {!!readAction && <Pressable accessibilityRole="button" onPress={readAction.onPress} style={gaps ? { marginTop: gaps.link } : undefined}
            className={cn("min-h-12 flex-row items-center justify-center gap-2.5 rounded-full bg-brand-500 px-5 py-2.5 active:bg-brand-600", tablet && !wide && "min-w-[288px] self-start")}>
            <BookOpen size={20} color="#fff" />
            <View>
                <Text className="text-[15px] font-semibold text-white">{readAction.label}</Text>
                {!!readAction.detail && <Text className="text-xs text-white/80">{readAction.detail}</Text>}
            </View>
        </Pressable>}

        <View className="border-b border-sm-line" style={gaps ? { marginTop: gaps.about } : undefined}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: aboutOpen }} onPress={() => onAbout()} className="min-h-12 flex-row items-center gap-1.5 py-3 active:opacity-70">
                {aboutOpen ? <ChevronDown size={16} color={colors.smTextSubtle} /> : <ChevronRight size={16} color={colors.smTextSubtle} />}
                <Text className="text-[15px] font-semibold">{t("About this manga", "Über diesen Manga")}</Text>
            </Pressable>
            {aboutOpen && <AboutManga entry={entry} title={title} details={details} tablet={tablet} />}
        </View>

        <View className="flex-row flex-wrap items-center gap-2" style={gaps ? { marginTop: gaps.actions } : undefined}>
            {tablet && more}
            <Pressable accessibilityRole="button" accessibilityLabel={t("Manga downloads", "Manga-Downloads")} onPress={() => router.push("/android-downloads?kind=manga")}
                className="h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-raised pl-3.5 pr-[18px] active:bg-sm-accent-soft">
                <FolderDown size={18} color={colors.smText} />
                <Text className="text-sm font-semibold">{t("Downloads", "Downloads")}</Text>
            </Pressable>
            <PluginPageButtons kind="manga" media={media} />
            <PluginTrayButton variant="bar" />
        </View>
        {gaps ? <View className="pt-4"><PluginWebviewSlot slot="after-media-entry-details" /></View> : <PluginWebviewSlot slot="after-media-entry-details" />}
    </View>
}

function AboutManga({ entry, title, details, tablet, more }: { entry: Manga_Entry, title: string, details?: AL_MangaDetailsById_Media, tablet: boolean, more?: boolean }) {
    const t = useTr()
    const media = entry.media!
    const english = media.title?.english
    const romaji = media.title?.romaji
    const custom = isCustomSource(entry.mediaId)
    const siteUrl = custom ? getCustomSourceMediaSiteUrl(media) : null
    // `.mobile-anime-details > p`: margin .25rem 0 .9rem – between two paragraphs the margins collapse to .9rem
    const p = "mb-[14.4px] text-sm leading-[22.4px] text-sm-text-muted"
    return <View>
        {/* as on the anime page (VT7): the page's title stands above already; the other ones say what they are */}
        {((!!english && english !== title) || (!!romaji && romaji !== title)) && <Text className="mb-1 mt-1 text-[13px] font-semibold text-sm-text-subtle">{t("Other titles", "Andere Titel")}</Text>}
        {!!english && english !== title && <Text className={p}>{english}</Text>}
        {!!romaji && romaji !== title && romaji !== english && <Text className={p}>{romaji}</Text>}
        {/* New shows the synopsis itself (manga-entry-head.tsx): here only the other titles, credits and links */}
        {!more && <Text className={p}>{plainDescription(media.description) || t("No description available.", "Keine Beschreibung verfügbar.")}</Text>}
        {/* genres and ranking badges sit under the title (EntryFacts) */}
        {!custom && <EntryCredits kind="manga" staff={(details as (typeof details & { staff?: { edges?: StaffEdgeInput[] | null } | null }))?.staff?.edges}
            tags={(details as (typeof details & { tags?: TagInput[] | null }))?.tags} />}
        <EntryAboutLinks onOpen={openInAppBrowser} labeled={tablet} anilistUrl={custom ? undefined : `https://anilist.co/manga/${entry.mediaId}`}>
            {!!siteUrl && <Button intent="text" onPress={() => openInAppBrowser(siteUrl)}>{t("Open on the website", "Auf der Website öffnen")}</Button>}
        </EntryAboutLinks>
    </View>
}

/** The manga page's "More" (manga-entry-phone-menu.tsx): the manga elsewhere, the plugins' items (2.17) */
function MangaEntryPhoneMenu({ entry, open, onOpenChange }: { entry: Manga_Entry, open: boolean, onOpenChange: (open: boolean) => void }) {
    const t = useTr()
    const media = entry.media
    const custom = isCustomSource(entry.mediaId)
    const siteUrl = custom && media ? getCustomSourceMediaSiteUrl(media) : null
    const pluginItems = usePluginActions("mangaPageItems")
    const runPlugin = useRunPluginAction()
    return <Sheet title={t("More", "Mehr")} open={open} onOpenChange={onOpenChange}>
        <SheetGroup title={t("Elsewhere", "Anderswo")}>
            <RowGroup>
                {(!custom || !!siteUrl) && <ShareRow title={media?.title?.userPreferred || media?.title?.romaji || media?.title?.english || "Manga"}
                    link={custom ? siteUrl! : `https://anilist.co/manga/${entry.mediaId}`}
                    note={custom ? t("Title and the source's link", "Titel und Link der Quelle") : t("Title and AniList link", "Titel und AniList-Link")}
                    onClose={() => onOpenChange(false)} />}
                {!custom && <ExternalRow href={`https://anilist.co/manga/${entry.mediaId}`} label="AniList" note={t("Lists, reviews, staff", "Listen, Rezensionen, Mitwirkende")} />}
                {!!media?.idMal && <ExternalRow href={`https://myanimelist.net/manga/${media.idMal}`} label="MyAnimeList" note={t("Scores and forums", "Wertungen und Foren")} />}
                {!!siteUrl && <ExternalRow href={siteUrl} label={t("Website", "Website")} note={t("The source's own page", "Die Seite der Quelle")} />}
                {custom && <CopyIdRow mediaId={entry.mediaId} />}
            </RowGroup>
        </SheetGroup>
        {pluginItems.length > 0 && <SheetGroup title="Plugins">
            <RowGroup>
                {pluginItems.map(item => <ActionRow key={`${item.extensionId}:${item.id}`} icon={Puzzle} label={item.label || "???"} disabled={item.disabled}
                    onPress={() => {
                        onOpenChange(false)
                        runPlugin(item, { media })
                    }} />)}
            </RowGroup>
        </SheetGroup>}
    </Sheet>
}

function CopyIdRow({ mediaId }: { mediaId: number }) {
    const colors = useThemeColors()
    const t = useTr()
    return <Pressable accessibilityRole="button" onPress={() => void copyToClipboard(String(mediaId)).then(() => toast.success(t("ID copied", "ID kopiert")))}
        className="min-h-14 w-full flex-row items-center gap-3.5 bg-sm-surface-raised px-4 py-2.5 active:bg-sm-surface-control">
        <Copy size={20} color={colors.smTextMuted} />
        <Text className="min-w-0 flex-1 text-[15px]">{t("Copy ID", "ID kopieren")}</Text>
        <Text className="text-sm font-semibold text-sm-text-muted">{mediaId}</Text>
    </Pressable>
}

/** manga-recommendations.tsx: the related manga (manga-meta.ts), up to three anime adaptations (TV first) with their relation, then up to six recommendations */
function MangaRecommendations({ entry, details, loading }: { entry: Manga_Entry, details?: AL_MangaDetailsById_Media, loading: boolean }) {
    const t = useTr()
    const anime = React.useMemo(() => (details?.relations?.edges ?? []).filter(Boolean)
        .filter(edge => edge?.node?.type === "ANIME" && (edge?.node?.format === "TV" || edge?.node?.format === "MOVIE" || edge?.node?.format === "TV_SHORT"))
        .slice(0, 3)
        .sort((a, b) => (a.node?.format === "TV" && b.node?.format !== "TV") ? -1 : (a.node?.format !== "TV" && b.node?.format === "TV") ? 1 : 0)
        .filter(edge => !!edge.node)
        .map(edge => ({
            key: `anime-${edge.node!.id}`,
            media: edge.node!,
            type: "anime",
            label: relationLabel(t, edge.relationType),
        }) as RelatedCardData), [details?.relations?.edges, t])
    const related = React.useMemo(() => mangaRelations(details?.relations?.edges).map(edge => ({
        key: `manga-${edge.node.id}`,
        media: edge.node,
        type: "manga",
        label: relationLabel(t, edge.relationType),
    }) as RelatedCardData), [details?.relations?.edges, t])
    const recommendations = React.useMemo(() => (details?.recommendations?.edges?.map(edge => edge?.node?.mediaRecommendation)?.filter(Boolean) ?? [])
        .slice(0, 6).map(media => ({ key: `rec-${media!.id}`, media: media!, type: "manga" }) as RelatedCardData), [details?.recommendations?.edges])

    if (loading && !details) return <View className="mt-5 gap-4"><View className="h-8 w-40 rounded-full bg-sm-surface-raised" /><MediaCardRowSkeleton /></View>
    if (!details) return null
    return <View className="gap-4">
        {related.length > 0 && <>
            <Heading>{t("Related manga", "Verwandte Manga")}</Heading>
            <MediaCardRow data={related} keyOf={card => card.key} renderCard={(card, width) => <RelatedCard card={card} width={width} />} />
        </>}
        {anime.length > 0 && <>
            <Heading>{t("Anime adaptations", "Als Anime")}</Heading>
            <MediaCardRow data={anime} keyOf={card => card.key} renderCard={(card, width) => <RelatedCard card={card} width={width} />} />
        </>}
        {recommendations.length > 0 && <>
            <Heading>{t("Recommendations", "Empfehlungen")}</Heading>
            <MediaCardRow data={recommendations} keyOf={card => card.key} renderCard={(card, width) => <RelatedCard card={card} width={width} />} />
        </>}
    </View>
}

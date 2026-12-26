import { hostBrowse, isHostUnsupported } from "@/aniyomi"
import { useAnimeSearch } from "@/api/hooks/anilist.hooks"
import { useMangaSearch, useSaveMangaMatch, useSearchMangaMatch } from "@/api/hooks/manga.hooks"
import { useSaveStreamMatch, useSearchStreamMatch } from "@/api/hooks/onlinestream.hooks"
import { serverErrorOf } from "@/api/hooks/stremio.hooks"
import { coreErrorText } from "@/api/client/core-error-text"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { usePageHead } from "@/components/shared/floating-head"
import { HEAD_ACTIONS_STYLE } from "@/components/shared/page-head"
import { GridBones } from "@/components/shared/cover-bones"
import { useGridColumns } from "@/components/shared/cover-sizes"
import { breakableTitle } from "@/components/shared/cover-text"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { FORMAT_LABELS, LoadingRows, Notice, SearchField, TextAction } from "@/components/shared/phone-kit"
import { PhoneHeadTray, usePageBottomPad, usePageTop, usePhonePageTint } from "@/components/shared/phone-screen"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Tabs } from "@/components/ui/tabs/tabs"
import { Heading, Muted, Text } from "@/components/ui/text/text"
import { type Translate, useTr } from "@/lib/language/app-language"
import { useNavPillReport, useOnFreshOpen } from "@/lib/nav/fresh-open"
import { navPillScrolled } from "@/lib/nav/nav-pill"
import { useRouter } from "@/lib/nav/navigation"
import { useThemeColors } from "@/lib/theme/appearance"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import {
    type BrowseHit,
    type BrowseKind,
    type BrowseOption,
    type BrowseState,
    type BrowseTab,
    EMPTY_BROWSE,
    appendPage,
    browseTabs,
    canLoadMore,
    entryHref,
    failPage,
    hitsOf,
    startPage,
    tabForProvider,
    withMappedSource,
} from "@/features/extensions/logic/source-browse"
import { mangaEntryProviderAtom } from "@/features/manga/logic/use-manga-selected-provider"
import { onlinestreamProviderByMediaAtom } from "@/features/onlinestream/logic/onlinestream.atoms"
import { FlashList, type FlashListRef, type ListRenderItemInfo } from "@shopify/flash-list"
import { Image } from "expo-image"
import { useSetAtom } from "jotai"
import React from "react"
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/** the page's side padding and widest content, as PhoneScreen's */
const GUTTER = 16
const PAGE_MAX_WIDTH = 1152
const hitKey = (hit: BrowseHit) => hit.id

type Props = { provider: string; kind: BrowseKind; apk: boolean; name: string; options: BrowseOption[] }

/** Extensions > source > Browse: the source's own lists in a cover grid; a hit opens its AniList entry once mapped */
export function SourceBrowsePhone(props: Props) {
    const t = useTr()
    const { height } = useWindowDimensions()
    const [provider, setProvider] = React.useState(props.provider)
    // per source: another source of the package may well have a latest list
    const [withoutLatest, setWithoutLatest] = React.useState<string[]>([])
    const latestUnsupported = withoutLatest.includes(provider)
    const tabs = browseTabs({ apk: props.apk, latestUnsupported })
    const [tab, setTab] = React.useState<BrowseTab>(tabs[0])
    const [state, setState] = React.useState<BrowseState>(EMPTY_BROWSE)
    const [query, setQuery] = React.useState("")
    const [contentWidth, setContentWidth] = React.useState(0)
    const [picked, setPicked] = React.useState<BrowseHit | null>(null)
    const grid = useGridColumns(contentWidth)
    const request = React.useRef(0)
    const stateRef = React.useRef(state)
    stateRef.current = state

    const animeSearch = useSearchStreamMatch(0, provider)
    const mangaSearch = useSearchMangaMatch(0, provider)

    const load = React.useCallback(async (list: BrowseTab, page: number, text: string) => {
        const token = ++request.current
        setState(prev => startPage(page <= 1 ? EMPTY_BROWSE : prev))
        try {
            if (list === "search") {
                const results = props.kind === "anime"
                    ? await animeSearch.mutateAsync({ provider, query: text, dubbed: false })
                    : await mangaSearch.mutateAsync({ provider, query: text })
                if (token !== request.current) return
                setState(prev => appendPage(prev, 1, hitsOf(results ?? []), false))
            } else {
                const result = await hostBrowse(provider, props.kind, list, page)
                if (token !== request.current) return
                setState(prev => appendPage(prev, page, result.hits, result.hasNextPage))
            }
        } catch (error) {
            if (token !== request.current) return
            if (list === "latest" && isHostUnsupported(error)) {
                setWithoutLatest(prev => prev.includes(provider) ? prev : [...prev, provider])
                setTab("popular")
                return
            }
            setState(prev => failPage(prev, coreErrorText(serverErrorOf(error) ?? (error instanceof Error ? error.message : String(error)))))
        }
        // the mutation objects change identity every render; mutateAsync is stable enough here
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [provider, props.kind])

    React.useEffect(() => {
        request.current++
        setState(EMPTY_BROWSE)
        if (tab !== "search") void load(tab, 1, "")
        else if (query.trim()) void load("search", 1, query.trim())
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, provider])

    const loadMore = () => {
        const current = stateRef.current
        if (tab !== "search" && canLoadMore(current)) void load(tab, current.page + 1, "")
    }
    const retry = () => void load(tab, Math.max(1, stateRef.current.page + 1), query.trim())
    const searching = tab === "search"
    const loading = state.status === "loading"

    const insets = useSafeAreaInsets()
    const top = usePageTop()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    const pageTint = usePhonePageTint()
    const bottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const list = React.useRef<FlashListRef<BrowseHit>>(null)
    const reportPill = useNavPillReport()
    useOnFreshOpen(() => {
        list.current?.scrollToOffset({ offset: 0, animated: false })
        navPillScrolled(0)
    })
    const subtitle = props.kind === "anime" ? t("Anime source", "Anime-Quelle") : t("Manga source", "Manga-Quelle")
    const { head, overlay } = usePageHead({
        title: props.name, subtitle, tray: true,
        classic: (
            <View className="flex-row flex-wrap items-center justify-between gap-x-2 pt-1">
                <Heading className="min-w-0 flex-1">{props.name}</Heading>
                <View style={HEAD_ACTIONS_STYLE}><PhoneHeadTray /></View>
                <Muted className="mt-[3px] w-full">{subtitle}</Muted>
            </View>
        ),
    })
    const { width: cardWidth, gap, rowGap } = grid
    // kept by hand: typing in the search field must not draw the covers again
    const renderItem = React.useCallback(({ item }: ListRenderItemInfo<BrowseHit>) => (
        <View style={{ paddingHorizontal: gap / 2, paddingBottom: rowGap }}>
            <HitCard hit={item} width={cardWidth} onPress={() => setPicked(item)} />
        </View>
    ), [cardWidth, gap, rowGap])

    const failure = state.status === "error" && (
        <Notice text={t(`The source did not answer: ${state.error ?? ""}`, `Die Quelle hat nicht geantwortet: ${state.error ?? ""}`)}>
            <TextAction label={t("Try again", "Erneut versuchen")} onPress={retry} />
        </Notice>
    )
    const more = !searching && state.status === "ready" && state.hasNext && (
        <TextAction label={t("Load more", "Mehr laden")} onPress={loadMore} />
    )
    const header = (
        <View className="gap-6 pb-4" style={{ paddingHorizontal: gap / 2 }}>
            {head}
            <View className="gap-4">
                {props.options.length > 1 && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
                        {props.options.map(option => {
                            const active = option.provider === provider
                            return (
                                <Pressable key={option.provider} accessibilityRole="button" accessibilityState={{ selected: active }}
                                    onPress={() => {
                                        setProvider(option.provider)
                                        setTab(tabForProvider(tab, option.provider, withoutLatest))
                                    }}
                                    className={active ? "h-12 justify-center rounded-full bg-sm-accent px-4" : "h-12 justify-center rounded-full bg-sm-surface-control px-4 active:bg-sm-surface-sunken"}>
                                    <Text className={active ? "font-medium text-sm-on-accent" : "font-medium"}>{option.name}</Text>
                                </Pressable>
                            )
                        })}
                    </ScrollView>
                )}
                {tabs.length > 1 && (
                    <Tabs value={tab} onValueChange={value => setTab(value as BrowseTab)} items={tabs.map(value => ({ value, label: tabLabel(t, value) }))} />
                )}
                {latestUnsupported && (
                    <Text className="text-sm text-sm-text-subtle">{t("This source has no \"Latest\" list.", "Diese Quelle hat keine Liste „Neu“.")}</Text>
                )}
                {searching && (
                    <SearchField value={query} onChangeText={setQuery} autoFocus={!props.apk}
                        placeholder={t(`Search ${props.name}`, `${props.name} durchsuchen`)}
                        onSubmit={() => { if (query.trim()) void load("search", 1, query.trim()) }} />
                )}
                {!props.apk && (
                    <Text className="text-sm text-sm-text-subtle">
                        {t("This extension can only search. Lists like Popular exist on APK sources.", "Diese Erweiterung kann nur suchen. Listen wie Beliebt gibt es bei APK-Quellen.")}
                    </Text>
                )}
                {state.hits.length === 0 && <>
                    {loading && contentWidth > 0 && <GridBones label={t("Loading the source", "Quelle wird geladen")} contentWidth={contentWidth} />}
                    {failure}
                    {state.status === "ready" && (
                        <PhoneEmpty title={t("Nothing found", "Nichts gefunden")}
                            text={searching ? t("Try another title.", "Versuch einen anderen Titel.") : t("The source returned an empty list.", "Die Quelle hat eine leere Liste geliefert.")} />
                    )}
                    {searching && state.status === "idle" && (
                        <PhoneEmpty title={t("Search this source", "Diese Quelle durchsuchen")} text={t("Type a title and press enter.", "Gib einen Titel ein und drücke Enter.")} />
                    )}
                    {more}
                </>}
            </View>
        </View>
    )
    // the last row brings its own space below (rowGap); 16dp stay between the covers and what follows
    const footer = state.hits.length > 0 && (loading || failure || more) ? (
        <View style={{ paddingHorizontal: gap / 2, marginTop: 16 - rowGap }}>
            {loading && <LoadingRows label={t("Loading more", "Weitere werden geladen")} count={1} />}
            {failure}
            {more}
        </View>
    ) : null

    return (
        <View className="flex-1" onLayout={event => setContentWidth((rail ? event.nativeEvent.layout.width : Math.min(event.nativeEvent.layout.width, PAGE_MAX_WIDTH)) - GUTTER * 2)}>
            <FlashList
                ref={list}
                data={state.hits}
                keyExtractor={hitKey}
                numColumns={Math.max(1, grid.columns)}
                renderItem={renderItem}
                ListHeaderComponent={header}
                ListFooterComponent={footer}
                onEndReached={loadMore}
                onEndReachedThreshold={1}
                onScroll={event => reportPill(event.nativeEvent.contentOffset.y)}
                onScrollEndDrag={event => reportPill(event.nativeEvent.contentOffset.y)}
                onMomentumScrollEnd={event => reportPill(event.nativeEvent.contentOffset.y)}
                scrollEventThrottle={64}
                // another list starts where the page is; FlashList's default would scroll to keep an old cover in place
                maintainVisibleContentPosition={{ disabled: true }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{
                    // at least a screen tall, so the tint never ends at the content edge (PhoneScreen)
                    minHeight: height,
                    paddingTop: top,
                    paddingBottom: bottom,
                    paddingHorizontal: GUTTER - gap / 2,
                    ...(!rail ? { width: "100%", maxWidth: PAGE_MAX_WIDTH, alignSelf: "center" } : null),
                    ...(!rail && pageTint ? { backgroundImage: pageTint } : null),
                }}
            />
            {overlay}
            {picked && <MappingSheet t={t} kind={props.kind} provider={provider} hit={picked} onClose={() => setPicked(null)} />}
        </View>
    )
}

function tabLabel(t: Translate, tab: BrowseTab): string {
    if (tab === "popular") return t("Popular", "Beliebt")
    if (tab === "latest") return t("Latest", "Neu")
    return t("Search", "Suche")
}

/** Cover card in the style of PhoneCoverCard; a hit without image (Seanime anime search) shows its title on the cover */
function HitCard({ hit, width, onPress }: { hit: BrowseHit; width: number; onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={hit.title} onPress={onPress} className="gap-1 active:opacity-70" style={{ width }}>
            <View className="mb-1 aspect-[2/3] w-full items-center justify-center rounded-surface-sm bg-sm-surface-control px-2">
                {hit.image
                    ? <Image source={{ uri: hit.image, headers: hit.imageHeaders }} recyclingKey={hit.id} cachePolicy="memory-disk" contentFit="cover" accessibilityIgnoresInvertColors
                        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderRadius: 12 }} />
                    : <Text numberOfLines={5} className="text-center font-semibold text-[15px] leading-[20px] text-sm-text-subtle">{breakableTitle(hit.title)}</Text>}
            </View>
            <Text numberOfLines={2} className="font-medium text-[13px] leading-[18px]">{breakableTitle(hit.title)}</Text>
            {!!hit.year && <Text className="text-xs text-sm-text-subtle">{hit.year}</Text>}
        </Pressable>
    )
}

type Candidate = {
    id: number
    title?: { userPreferred?: string | null; romaji?: string | null; english?: string | null } | null
    coverImage?: { medium?: string | null; large?: string | null } | null
    startDate?: { year?: number | null } | null
    format?: string | null
}

/** AniList search prefilled with the hit's title; one tap maps the hit to that entry and opens it on this source */
function MappingSheet({ t, kind, provider, hit, onClose }: { t: Translate; kind: BrowseKind; provider: string; hit: BrowseHit; onClose: () => void }) {
    const router = useRouter()
    const [query, setQuery] = React.useState(hit.title)
    const [search, setSearch] = React.useState(hit.title)
    const [failed, setFailed] = React.useState<string | null>(null)
    const anime = useAnimeSearch({ page: 1, perPage: 20, search }, kind === "anime" && !!search.trim())
    const manga = useMangaSearch({ page: 1, perPage: 20, search }, kind === "manga" && !!search.trim())
    const mapAnime = useSaveStreamMatch()
    const mapManga = useSaveMangaMatch()
    const setAnimeChoice = useSetAtom(onlinestreamProviderByMediaAtom)
    const setMangaChoice = useSetAtom(mangaEntryProviderAtom)
    const list = kind === "anime" ? anime : manga
    const media = ((list.data?.Page?.media ?? []) as (Candidate | null | undefined)[]).filter((m): m is Candidate => !!m?.id)
    const busy = mapAnime.isPending || mapManga.isPending
    const [chosen, setChosen] = React.useState<number | null>(null)
    const colors = useThemeColors()

    const open = React.useRef(true)
    React.useEffect(() => {
        open.current = true
        return () => { open.current = false }
    }, [])

    const choose = async (candidate: Candidate) => {
        setFailed(null)
        setChosen(candidate.id)
        try {
            if (kind === "anime") {
                await mapAnime.mutateAsync({ provider, mediaId: candidate.id, animeId: hit.id })
                setAnimeChoice(prev => withMappedSource("anime", prev, candidate.id, provider))
            } else {
                await mapManga.mutateAsync({ provider, mediaId: candidate.id, mangaId: hit.id })
                setMangaChoice(prev => withMappedSource("manga", prev, candidate.id, provider))
            }
            // closed while the link was being saved: it is saved, the page stays where it is
            if (!open.current) return
            onClose()
            router.push(entryHref(kind, candidate.id))
        } catch (error) {
            setFailed(coreErrorText(serverErrorOf(error) ?? (error instanceof Error ? error.message : String(error))))
        }
    }

    return (
        <Sheet open onOpenChange={open => { if (!open) onClose() }} title={t("Link to AniList", "Mit AniList verknüpfen")}
            description={t(
                "This source only plays through an AniList entry. Without one, nothing plays and no progress is saved.",
                "Diese Quelle spielt nur über einen AniList-Eintrag ab. Ohne Eintrag läuft nichts und es wird kein Fortschritt gespeichert.",
            )}>
            <View className="gap-3">
                <Text numberOfLines={2} className="text-sm text-sm-text-subtle">{t(`Source title: ${hit.title}`, `Titel bei der Quelle: ${hit.title}`)}</Text>
                <SearchField value={query} onChangeText={setQuery} placeholder={t("Search AniList", "AniList durchsuchen")}
                    onSubmit={() => setSearch(query.trim())} />
                {list.isLoading && <LoadingRows label={t("Searching AniList", "AniList wird durchsucht")} count={3} />}
                {failed && <Notice text={t(`Linking failed: ${failed}`, `Verknüpfen fehlgeschlagen: ${failed}`)} />}
                {list.isError && media.length === 0 && (
                    <Notice text={t("AniList could not be reached. Try again.", "AniList ist nicht erreichbar. Versuch es noch einmal.")}>
                        <TextAction label={t("Try again", "Erneut versuchen")} onPress={() => void list.refetch()} />
                    </Notice>
                )}
                {!list.isLoading && !list.isError && media.length === 0 && (
                    <PhoneEmpty title={t("No AniList entry found", "Kein AniList-Eintrag gefunden")} text={t("Change the title and search again.", "Ändere den Titel und suche erneut.")} />
                )}
                {media.map(candidate => {
                    const cover = candidate.coverImage?.large ?? candidate.coverImage?.medium ?? undefined
                    const title = candidate.title?.userPreferred ?? candidate.title?.romaji ?? candidate.title?.english ?? String(candidate.id)
                    const label = candidate.format ? FORMAT_LABELS[candidate.format] : undefined
                    const format = label ? t(label[0], label[1]) : candidate.format
                    const meta = [candidate.startDate?.year, format].filter(Boolean).join(", ")
                    return (
                        <Pressable key={candidate.id} accessibilityRole="button" accessibilityLabel={title} disabled={busy} onPress={() => void choose(candidate)}
                            className="min-h-[76px] flex-row items-center gap-3 rounded-surface-sm bg-sm-surface-raised p-2 active:bg-sm-surface-sunken">
                            <View className="h-[64px] w-[44px] overflow-hidden rounded-[8px] bg-sm-surface-control">
                                {cover && <Image source={{ uri: cover }} cachePolicy="memory-disk" contentFit="cover" style={{ width: 44, height: 64 }} />}
                            </View>
                            <View className="flex-1 gap-0.5">
                                <Text numberOfLines={2} className="font-medium text-[15px] leading-[20px]">{title}</Text>
                                {!!meta && <Text className="text-xs text-sm-text-subtle">{meta}</Text>}
                            </View>
                            {busy && chosen === candidate.id && <ActivityIndicator color={colors.smAccent} />}
                        </Pressable>
                    )
                })}
            </View>
        </Sheet>
    )
}

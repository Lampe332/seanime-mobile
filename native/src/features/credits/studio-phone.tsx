import { usePageHead } from "@/components/shared/floating-head"
import { useThemeColors } from "@/lib/theme/appearance"
import type { AnilistAnime } from "@/api/types"
import { useStudioDetails } from "@/api/hooks/anilist.hooks"
import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { HEAD_ACTIONS_STYLE } from "@/components/shared/page-head"
import { GridBones } from "@/components/shared/cover-bones"
import { useGridColumns } from "@/components/shared/cover-sizes"
import { PhoneEmpty } from "@/components/shared/phone-section"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { PageTint, PhoneHeadTray, usePageBottomPad, usePageTop, usePullRefresh } from "@/components/shared/phone-screen"
import { MorePagesFooter } from "@/features/credits/more-pages-footer"
import { cn } from "@/components/ui/core/styling"
import { Heading, Muted } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { ResultCell } from "@/features/search/search-results"
import { FlashList, type FlashListRef } from "@shopify/flash-list"
import * as React from "react"
import { ActivityIndicator, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/**
 * A studio's anime ("/studio?id=…&name=…", from the studio on an anime page): AniList's main productions,
 * newest first, in the search's grid and cards. The name from the link shows before the data comes, with placeholder
 * cards while the first page (25 titles) loads; the next pages load as the list nears its end.
 */
export function StudioPhone({ id, name }: { id: number, name?: string }) {
    const t = useTr()
    const insets = useSafeAreaInsets()
    const top = usePageTop()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    const pageBottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const valid = Number.isFinite(id) && id > 0
    const { data, isPending, isError, refetch, refresh, isRefetching, hasNextPage, loadMore, retryMore, loadingMore, isFetchNextPageError } = useStudioDetails(id)
    const refreshControl = usePullRefresh(refresh, top)
    const windowWidth = useWindowDimensions().width
    const colors = useThemeColors()

    const gutter = 16
    // P2: the phone's width from the start (as onLayout will measure it), so the grid is not first laid out at 0 and
    // then every cell again; the rail's width is only known after layout
    const [contentWidth, setContentWidth] = React.useState(() => rail ? 0 : Math.min(windowWidth, 1152) - gutter * 2)
    const grid = useGridColumns(contentWidth)
    const items = React.useMemo(() => (data?.Studio?.media?.nodes ?? []).filter((m): m is AnilistAnime => !!m?.id), [data])
    const title = data?.Studio?.name || name || t("Studio", "Studio")

    // the tabs keep this screen mounted: another studio starts at the top
    const list = React.useRef<FlashListRef<AnilistAnime>>(null)
    React.useEffect(() => {
        list.current?.scrollToOffset({ offset: 0, animated: false })
    }, [id])

    const renderItem = React.useCallback(({ item }: { item: AnilistAnime }) => (
        <View style={{ paddingHorizontal: grid.gap / 2, paddingBottom: grid.rowGap }}>
            <ResultCell media={item} type="anime" width={grid.width} />
        </View>
    ), [grid.gap, grid.rowGap, grid.width])

    const loading = valid && isPending && !data
    const failed = !valid || (isError && !data)
    // while more pages follow the count is a floor ("25+")
    const count = hasNextPage ? `${items.length}+` : String(items.length)
    const subtitle = items.length ? t(`${count} anime · newest first`, `${count} Anime · neueste zuerst`) : undefined
    // part "headers": Classic keeps the plain head, New the large title with the floating Back
    const pageHead = usePageHead({
        title, subtitle, tray: true,
        classic: (
        <View className="flex-row flex-wrap items-center justify-between gap-x-2 pt-1">
            <Heading className="min-w-0 flex-1" accessibilityRole="header">{title}</Heading>
            <View style={HEAD_ACTIONS_STYLE}><PhoneHeadTray /></View>
            {!!subtitle && <Muted className="mt-[3px] w-full">{subtitle}</Muted>}
        </View>
        ),
    })
    const header = <View className="gap-4 pb-4" style={{ paddingHorizontal: grid.gap / 2 }}>
        {pageHead.head}
        {loading && <View className="gap-4">
            {/* A spinner with words next to the placeholder cards, so a slow first page reads as loading */}
            <View className="flex-row items-center gap-2">
                <ActivityIndicator color={colors.smAccent} />
                <Muted>{t("Loading the studio's anime", "Anime des Studios werden geladen")}</Muted>
            </View>
            <GridBones label={t("Loading the studio's anime", "Anime des Studios werden geladen")} contentWidth={contentWidth || windowWidth - gutter * 2} />
        </View>}
        {failed && <Notice text={valid ? t("The studio's anime could not be loaded.", "Die Anime des Studios konnten nicht geladen werden.") : t("This studio link is not valid.", "Dieser Studio-Link ist ungültig.")}>
            {valid && <TextAction label={isRefetching ? t("Trying again…", "Erneuter Versuch …") : t("Try again", "Erneut versuchen")} onPress={() => void refetch()} />}
        </Notice>}
        {!loading && !failed && !items.length && <PhoneEmpty title={t("No anime from this studio", "Keine Anime von diesem Studio")}
            text={t("AniList lists no main productions for this studio yet.", "AniList führt für dieses Studio noch keine Hauptproduktionen.")} />}
    </View>

    return (
        <View className="flex-1">
            <PageTint />
            <View className={cn("w-full flex-1", !rail && "max-w-[1152px] self-center")} style={{ paddingHorizontal: gutter }}
                onLayout={event => setContentWidth(event.nativeEvent.layout.width - gutter * 2)}>
                {/* Loading, error and empty states sit in a plain view, not in the list's header: on the tablet the
                    empty list (0 wide until measured) showed only the title, no loading sign */}
                {!items.length || loading || failed ? (
                    <View style={{ paddingTop: top, marginHorizontal: -grid.gap / 2 }}>{header}</View>
                ) : <FlashList
                    ref={list}
                    data={items}
                    keyExtractor={media => String(media.id)}
                    numColumns={Math.max(1, grid.columns)}
                    renderItem={renderItem}
                    ListHeaderComponent={header}
                    ListFooterComponent={<MorePagesFooter loading={loadingMore} failed={isFetchNextPageError} onRetry={retryMore} inset={grid.gap / 2} />}
                    onEndReached={loadMore}
                    onEndReachedThreshold={1.5}
                    showsVerticalScrollIndicator={false}
                    style={{ marginHorizontal: -grid.gap / 2 }}
                    contentContainerStyle={{ paddingTop: top, paddingBottom: pageBottom }}
                refreshControl={refreshControl}
                />}
            </View>
            {pageHead.overlay}
        </View>
    )
}

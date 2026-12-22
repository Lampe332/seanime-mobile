import { usePageHead } from "@/components/shared/floating-head"
import { useThemeColors } from "@/lib/theme/appearance"
import type { AL_BaseAnime } from "@/api/generated/types"
import { useGetAnilistStudioDetails } from "@/api/hooks/anilist.hooks"
import { useNavBarHeight } from "@/components/navigation/app-navigation"
import { HEAD_ACTIONS_STYLE } from "@/components/shared/page-head"
import { GridBones, PhoneEmpty, useGridColumns } from "@/components/shared/phone-cards"
import { Notice, TextAction } from "@/components/shared/phone-kit"
import { PhoneHeadTray, usePageBottomPad, usePageTop, usePhonePageTint, usePullRefresh } from "@/components/shared/phone-screen"
import { cn } from "@/components/ui/core/styling"
import { Heading, Muted } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { useTabletLayout } from "@/lib/use-tablet-ui"
import { ResultCell } from "@/main/search/_screens/search-phone"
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
    const pageTint = usePhonePageTint()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    const pageBottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const valid = Number.isFinite(id) && id > 0
    const { data, isPending, isError, refetch, refresh, isRefetching, hasNextPage, loadMore, retryMore, loadingMore, isFetchNextPageError } = useGetAnilistStudioDetails(id)
    const refreshControl = usePullRefresh(refresh, top)
    const windowWidth = useWindowDimensions().width
    const colors = useThemeColors()

    const gutter = 16
    // P2: the phone's width from the start (as onLayout will measure it), so the grid is not first laid out at 0 and
    // then every cell again; the rail's width is only known after layout
    const [contentWidth, setContentWidth] = React.useState(() => rail ? 0 : Math.min(windowWidth, 1152) - gutter * 2)
    const grid = useGridColumns(contentWidth)
    const items = React.useMemo(() => (data?.Studio?.media?.nodes ?? []).filter((m): m is AL_BaseAnime => !!m?.id), [data])
    const title = data?.Studio?.name || name || t("Studio", "Studio")

    // the tabs keep this screen mounted: another studio starts at the top
    const list = React.useRef<FlashListRef<AL_BaseAnime>>(null)
    React.useEffect(() => {
        list.current?.scrollToOffset({ offset: 0, animated: false })
    }, [id])

    const renderItem = React.useCallback(({ item }: { item: AL_BaseAnime }) => (
        <View style={{ paddingHorizontal: grid.gap / 2, paddingBottom: grid.rowGap }}>
            <ResultCell media={item} type="anime" width={grid.width} />
        </View>
    ), [grid.gap, grid.rowGap, grid.width])

    const loading = valid && isPending && !data
    const failed = !valid || (isError && !data)
    // while more pages follow the count is a floor ("25+")
    const count = hasNextPage ? `${items.length}+` : String(items.length)
    const subtitle = items.length ? t(`${count} anime · newest first`, `${count} Anime · neueste zuerst`) : undefined
    // part "headers": Classic keeps the plain head, New the large title with the floating Back (Stresstest 1)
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
            {/* V13: a spinner with words next to the placeholder cards, so a slow first page reads as loading */}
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
            {!rail && <View pointerEvents="none" className="absolute inset-x-0 top-0 h-[568px]" style={{ backgroundImage: pageTint }} />}
            <View className={cn("w-full flex-1", !rail && "max-w-[1152px] self-center")} style={{ paddingHorizontal: gutter }}
                onLayout={event => setContentWidth(event.nativeEvent.layout.width - gutter * 2)}>
                {/* V13: loading, error and empty states sit in a plain view, not in the list's header: on the tablet the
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

/** Below a paged list (studio, person): a spinner while the next page loads, a retry when it failed */
export function MorePagesFooter({ loading, failed, onRetry, inset }: { loading: boolean, failed: boolean, onRetry: () => void, inset: number }) {
    const colors = useThemeColors()
    const t = useTr()
    if (loading) {
        return <View className="items-center py-6">
            <ActivityIndicator color={colors.smTextMuted} accessibilityLabel={t("Loading more titles", "Weitere Titel werden geladen")} />
        </View>
    }
    if (!failed) return null
    return <View className="pb-4" style={{ paddingHorizontal: inset }}>
        <Notice text={t("More titles could not be loaded.", "Weitere Titel konnten nicht geladen werden.")}>
            <TextAction label={t("Try again", "Erneut versuchen")} onPress={onRetry} />
        </Notice>
    </View>
}

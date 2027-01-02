import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { usePageHead } from "@/components/shared/floating-head"
import { HEAD_ACTIONS_STYLE } from "@/components/shared/page-head"
import { PhoneHeadTray, usePageBottomPad, usePageTop, usePhonePageTint } from "@/components/shared/phone-screen"
import { Heading, Muted } from "@/components/ui/text/text"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { useNavPillReport, useOnFreshOpen } from "@/lib/nav/fresh-open"
import { navPillScrolled } from "@/lib/nav/nav-pill"
import { FlashList, type FlashListRef } from "@shopify/flash-list"
import React from "react"
import { type NativeScrollEvent, type NativeSyntheticEvent, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

// PhoneScreen's side padding and widest page
const GUTTER = 16
const PAGE_MAX_WIDTH = 1152

/** One line of the page: only the ones near the screen are built, so hundreds of downloads scroll like ten */
export type PageRow = {
    key: string
    /** rows of one type are built alike and reuse each other's views */
    type: string
    /** the room above it in dp; the list has no gaps of its own */
    space: number
    view: () => React.ReactNode
}

const rowKey = (row: PageRow) => row.key
const rowType = (row: PageRow) => row.type
const renderRow = ({ item }: { item: PageRow }) => <View style={{ paddingTop: item.space }}>{item.view()}</View>

/**
 * The Downloads tab's page: PhoneScreen's frame around a list that draws only what is near the screen (a list inside
 * PhoneScreen's scroll view would draw every row). `top` scrolls above the rows, `footer` below them.
 */
export function DownloadsList({ view, title, subtitle, top, rows, footer, children }: {
    /** what the page shows; another view starts at its top, "overview" comes back where it was */
    view: string
    title?: string
    subtitle?: string
    top: React.ReactNode
    /** the rows for the page's width in dp */
    rows: (width: number) => PageRow[]
    footer?: React.ReactNode
    /** the page's dialogs */
    children?: React.ReactNode
}) {
    const insets = useSafeAreaInsets()
    const pageTop = usePageTop()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    const { height } = useWindowDimensions()
    const pageTint = usePhonePageTint()
    const bottom = usePageBottomPad((rail ? 32 : barHeight + 32) + insets.bottom)
    const [width, setWidth] = React.useState(0)
    const list = React.useRef<FlashListRef<PageRow>>(null)
    const overviewOffset = React.useRef(0)
    const reportPill = useNavPillReport()
    useOnFreshOpen(() => {
        overviewOffset.current = 0
        list.current?.scrollToOffset({ offset: 0, animated: false })
        navPillScrolled(0)
    })
    const scrolled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const y = event.nativeEvent.contentOffset.y
        if (view === "overview") overviewOffset.current = y
        reportPill(y)
    }
    const { head, overlay } = usePageHead({
        title, subtitle, tray: true,
        classic: !!title && (
            <View className="flex-row flex-wrap items-center justify-between gap-x-2 pt-1">
                <Heading className="min-w-0 flex-1">{title}</Heading>
                <View style={HEAD_ACTIONS_STYLE}><PhoneHeadTray /></View>
                {!!subtitle && <Muted className="mt-[3px] w-full">{subtitle}</Muted>}
            </View>
        ),
    })
    return <View className="flex-1" onLayout={event => {
        const page = event.nativeEvent.layout.width
        setWidth((rail ? page : Math.min(page, PAGE_MAX_WIDTH)) - GUTTER * 2)
    }}>
        {width > 0 && <FlashList
            key={view}
            ref={list}
            data={rows(width)}
            keyExtractor={rowKey}
            getItemType={rowType}
            renderItem={renderRow}
            ListHeaderComponent={<View className="gap-6">{head}{top}</View>}
            ListFooterComponent={footer ? <View className="pt-6">{footer}</View> : null}
            onLoad={() => {
                const offset = view === "overview" ? overviewOffset.current : 0
                if (offset > 0) list.current?.scrollToOffset({ offset, animated: false })
                reportPill(offset)
            }}
            onScroll={scrolled}
            onScrollEndDrag={scrolled}
            onMomentumScrollEnd={scrolled}
            scrollEventThrottle={64}
            // a download that moves to another section must not pull the page along
            maintainVisibleContentPosition={{ disabled: true }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
                // at least a screen tall, so the tint never ends at the content edge (PhoneScreen)
                minHeight: height,
                paddingTop: pageTop,
                paddingBottom: bottom,
                paddingHorizontal: GUTTER,
                ...(!rail ? { width: "100%", maxWidth: PAGE_MAX_WIDTH, alignSelf: "center" } : null),
                ...(!rail && pageTint ? { backgroundImage: pageTint } : null),
            }}
        />}
        {overlay}
        {children}
    </View>
}

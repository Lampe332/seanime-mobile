import { type MdblistList, type MdblistListItem, useMdblistListItems } from "@/api/hooks/trackers.hooks"
import { TextAction } from "@/components/shared/phone-kit"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { plural, type Translate } from "@/lib/language/app-language"
import { haptic } from "@/lib/device/feedback"
import { WIDE_MIN_WIDTH } from "@/lib/device/tablet-ui"
import { useThemeColors } from "@/lib/theme/appearance"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { pickerListMaxHeight } from "@/features/settings/logic/settings-page-layout"
import { mdblistItemNote, mdblistRank, mdblistSearchHref } from "@/features/settings/logic/settings-trackers"
import { FlashList } from "@shopify/flash-list"
import { router } from "expo-router"
import { ActivityIndicator, Pressable, useWindowDimensions, View } from "react-native"

/*
 * Settings › Tracking services › MDBList: the titles of one own list (rank, title, year, movie or series) in a sheet. A tap
 * on a title closes the sheet and opens the search tab with the title typed in. The rows window in their own bounded
 * FlashList: the sheet's body is a ScrollView, and a list inside it without its own height would not window.
 */

const ROW_HEIGHT = 56
const ROW_GAP = 2

export function MdblistListSheet({ t, list, open, onOpenChange }: {
    t: Translate
    list: MdblistList
    open: boolean
    onOpenChange: (open: boolean) => void
}) {
    const { data, isLoading, isError, refetch } = useMdblistListItems(list.id)
    const items = data?.items
    const count = items ? items.length : list.items
    return <Sheet open={open} onOpenChange={onOpenChange} title={list.name}
        description={`${plural(t, count, ["1 title", "{0} titles"], ["1 Titel", "{0} Titel"])}. ${t("Tap a title to search for it.", "Tippe auf einen Titel, um ihn zu suchen.")}`}>
        {isLoading ? <SheetState t={t} loading />
            : isError || !data || items === null || items === undefined ? <SheetState t={t} text={t("MDBList could not be reached. Try again later.", "MDBList ist nicht erreichbar. Versuch es später noch einmal.")} onRetry={() => void refetch()} />
                : items.length === 0 ? <SheetState t={t} text={t("This list has no titles yet.", "Diese Liste hat noch keine Titel.")} />
                    : <TitleList t={t} items={items} onPick={item => {
                        haptic("tick")
                        onOpenChange(false)
                        router.push(mdblistSearchHref(item.title, Date.now()))
                    }} />}
    </Sheet>
}

function SheetState({ t, loading, text, onRetry }: { t: Translate, loading?: boolean, text?: string, onRetry?: () => void }) {
    const colors = useThemeColors()
    return <View accessible={!onRetry} accessibilityLiveRegion="polite"
        className="min-h-[56px] w-full flex-row items-center gap-3 rounded-surface bg-sm-surface-raised px-4 py-3">
        {loading && <ActivityIndicator size="small" color={colors.smTextSubtle} />}
        <Muted className="min-w-0 flex-1 text-[15px]">{loading ? t("Loading…", "Wird geladen …") : text}</Muted>
        {onRetry && <TextAction label={t("Try again", "Erneut versuchen")} onPress={onRetry} />}
    </View>
}

function TitleList({ t, items, onPick }: { t: Translate, items: MdblistListItem[], onPick: (item: MdblistListItem) => void }) {
    const { height: windowHeight } = useWindowDimensions()
    // the tablet's side sheet (sheet.tsx) bounds its body itself
    const { isTablet, window } = useTabletLayout()
    const sideSheet = isTablet && window.width >= WIDE_MIN_WIDTH
    // the side sheet gives no bound of its own, but the FlashList needs one to window
    const room = pickerListMaxHeight({ windowHeight, hasNote: true, hasFooter: false, sideSheet }) ?? Math.round(windowHeight * 0.7)
    const height = Math.min(room, items.length * ROW_HEIGHT + (items.length - 1) * ROW_GAP)
    // one rank column for all rows, only when MDBList ranked the list
    const ranked = items.some(item => mdblistRank(item.rank) !== "")
    return <View style={{ height }} className="w-full overflow-hidden rounded-surface">
        <FlashList data={items} keyExtractor={item => String(item.id)} nestedScrollEnabled showsVerticalScrollIndicator={false}
            ItemSeparatorComponent={RowGap}
            renderItem={({ item }) => <TitleRow t={t} item={item} ranked={ranked} onPress={() => onPick(item)} />} />
    </View>
}

function RowGap() {
    return <View style={{ height: ROW_GAP }} />
}

function TitleRow({ t, item, ranked, onPress }: { t: Translate, item: MdblistListItem, ranked: boolean, onPress: () => void }) {
    const rank = mdblistRank(item.rank)
    const note = mdblistItemNote(t, item)
    return <Pressable accessibilityRole="button" onPress={onPress}
        accessibilityLabel={[rank, item.title, note].filter(Boolean).join(", ")}
        accessibilityHint={t("Searches the app for this title", "Sucht diesen Titel in der App")}
        style={{ minHeight: ROW_HEIGHT }}
        className="w-full flex-row items-center gap-3 bg-sm-surface-raised px-4 py-2 active:bg-sm-surface-control">
        {ranked && <Muted numberOfLines={1} style={{ width: 32, fontVariant: ["tabular-nums"] }} className="text-right text-[13px]">{rank}</Muted>}
        <View className="min-w-0 flex-1 gap-0.5">
            <Text numberOfLines={1} className="text-[15px]">{item.title}</Text>
            {!!note && <Muted numberOfLines={1} className="text-[13px] leading-[19px]">{note}</Muted>}
        </View>
    </Pressable>
}

import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { featureCardWidth, featureGap } from "@/components/shared/cover-layout"
import { useRowFit } from "@/features/media/media-card-row"
import { View } from "react-native"
import { useGridColumns, useRowCoverWidth } from "@/components/shared/cover-sizes"

/** The spotlight while it loads. */
export function FeatureBones({ label }: { label: string }) {
    const { isTablet, window } = useTabletLayout()
    if (isTablet) return <View accessibilityRole="progressbar" accessibilityLabel={label} className="h-[216px] rounded-surface bg-sm-surface-raised" />
    // phone: the spotlight's two-across cards (featureCardWidth), picture and two text lines, so nothing jumps when it arrives
    const width = featureCardWidth(window.width, false)
    return (
        <View accessibilityRole="progressbar" accessibilityLabel={label} className="-mx-4 flex-row overflow-hidden px-4" style={{ gap: featureGap(false) }}>
            {Array.from({ length: 3 }, (_, i) => (
                <View key={i} style={{ width }} className="gap-2">
                    <View className="aspect-video w-full rounded-surface-sm bg-sm-surface-raised" />
                    <View className="h-3.5 w-4/5 rounded-full bg-sm-surface-raised" />
                    <View className="h-3 w-1/2 rounded-full bg-sm-surface-raised" />
                </View>
            ))}
        </View>
    )
}

/** A row of cover bones. */
export function CoverRowBones({ label }: { label: string }) {
    const { width, onLayout } = useRowFit(useRowCoverWidth())
    return (
        <View onLayout={onLayout} accessibilityRole="progressbar" accessibilityLabel={label} className="-mx-4 flex-row gap-4 overflow-hidden px-4">
            {Array.from({ length: 4 }, (_, i) => <View key={i} style={{ width, aspectRatio: 2 / 3 }} className="rounded-surface-sm bg-sm-surface-raised" />)}
        </View>
    )
}

/** Six cover bones in the grid's columns. */
export function GridBones({ label, contentWidth }: { label: string, contentWidth: number }) {
    const grid = useGridColumns(contentWidth)
    return (
        <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ columnGap: grid.gap, rowGap: grid.rowGap }} className="flex-row flex-wrap">
            {Array.from({ length: 6 }, (_, i) => <View key={i} style={{ width: grid.width, aspectRatio: 2 / 3 }} className="rounded-surface-sm bg-sm-surface-raised" />)}
        </View>
    )
}

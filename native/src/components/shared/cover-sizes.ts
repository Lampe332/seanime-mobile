import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { useAtomValue } from "jotai"
import { cardSizeFactor, gridLayout, rowCoverWidth } from "@/components/shared/cover-layout"
import { cardSizeAtom } from "@/lib/theme/card-size-setting"
import { PixelRatio, useWindowDimensions } from "react-native"

/**
 * Android's font size zooms the text, not the lengths: covers grow with it, so large text gets fewer,
 * wider cards instead of squeezed titles.
 */
export function useTextZoom() {
    return PixelRatio.getFontScale()
}

export function useRowCoverWidth() {
    const { width } = useWindowDimensions()
    const { rail } = useTabletLayout()
    const factor = cardSizeFactor(useAtomValue(cardSizeAtom))
    return rowCoverWidth(width, rail, useTextZoom(), factor)
}

/**
 * The grid of covers: columns of at least 100dp (78dp × zoom) with 12dp between; tablet 8.75rem and 16dp.
 * "Card size" (settings → Appearance, per device) scales that least width.
 */
export function useGridColumns(contentWidth: number) {
    const { rail } = useTabletLayout()
    const factor = cardSizeFactor(useAtomValue(cardSizeAtom))
    return gridLayout(contentWidth, rail, useTextZoom(), factor)
}

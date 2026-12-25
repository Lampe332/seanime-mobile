import type { AnimeEpisode } from "@/api/types"
import { featureCardWidth, featureGap, snapRow } from "@/components/shared/cover-layout"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useClock } from "@/lib/helpers/use-clock"
import { useIsTabletScreen, useTabletLayout } from "@/lib/device/use-tablet-ui"
import React from "react"
import { type LayoutChangeEvent, PixelRatio, useWindowDimensions, View } from "react-native"
import { freshEpisode, resumeTileWidth } from "./logic/home-rows"

/** What both Continue watching rows (Classic and New) share: the tile's width and the mark of an episode just out. */

/** The tile width with its snap step on whole device pixels; `onLayout` goes on the row's container */
export function useResumeTileFit(count: number) {
    const ts = useThemeSettings()
    const { width: screen } = useWindowDimensions()
    const tablet = useIsTabletScreen()
    const { rail } = useTabletLayout()
    const [measured, setMeasured] = React.useState(0)
    const onLayout = React.useCallback((event: LayoutChangeEvent) => setMeasured(Math.round(event.nativeEvent.layout.width)), [])
    const gap = featureGap(tablet)
    const base = featureCardWidth(screen, tablet, ts.smallerEpisodeCarouselSize)
    // "Smaller episode cards" is the user's own choice and stays
    const width = tablet && !ts.smallerEpisodeCarouselSize ? resumeTileWidth(base, count, measured || screen - (rail ? 112 : 32), gap) : base
    return { ...snapRow(width, PixelRatio.get(), gap), gap, tablet, onLayout }
}

/** "New today" / "New" for an episode that just came out and is not started yet, else "" */
export function useFreshLabel(episode: AnimeEpisode, started: boolean): string {
    const t = useTr()
    const now = useClock()
    const fresh = started || episode.isInvalid ? null : freshEpisode(episode, now)
    return fresh === "today" ? t("New today", "Heute neu") : fresh === "new" ? t("New", "Neu") : ""
}

/** The label on the picture's upper left corner */
export function FreshChip({ label }: { label: string }) {
    if (!label) return null
    return (
        <View pointerEvents="none" className="absolute left-2 top-2 rounded-full bg-brand-500 px-2 py-0.5">
            <Text className="text-[12px] font-semibold leading-[16px] text-white">{label}</Text>
        </View>
    )
}

import type { AnimeEntry, AnimeEpisode } from "@/api/types"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, useWatchPositions } from "@/api/hooks/continuity.hooks"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { getImageUrl } from "@/lib/server/assets"
import { backdropImageOf } from "@/lib/helpers/media-images"
import { usePalette } from "@/lib/theme/appearance"
import { episodeTitleText, ownEpisodeTitle } from "@/features/entry/logic/episode-row"
import { FlashList } from "@shopify/flash-list"
import { Image } from "expo-image"
import { PixelRatio, Pressable, useWindowDimensions, View } from "react-native"
import { snapRow } from "@/components/shared/cover-layout"

/** The episode cards over the list (the carousel of EpisodeCard): picture, episode title, "Episode 3", watch progress */
export function UpNextRow({ episodes, entry, watchHistory, onPlay }: {
    episodes: AnimeEpisode[], entry: AnimeEntry, watchHistory: ReturnType<typeof useWatchPositions>["data"], onPlay?: (episode: AnimeEpisode) => void
}) {
    const light = usePalette().mode === "light"
    const t = useTr()
    const { width } = useWindowDimensions()
    // the step on whole device pixels, so the row snaps without drift (snapRow)
    const { width: cardWidth, snapInterval } = snapRow(Math.round(Math.min(width * 0.72, 300)), PixelRatio.get(), 12)
    return <FlashList horizontal data={episodes} keyExtractor={(episode, i) => episode.localFile?.path || String(i)} showsHorizontalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={{ width: 12 }} />} snapToInterval={snapInterval} snapToAlignment="start" decelerationRate="fast"
        renderItem={({ item: episode }) => {
            // without the episode's own picture: ani.zip's Fanart (on the entry, no extra question), else the banner, else the cover
            const image = episode.episodeMetadata?.image || backdropImageOf(episode.baseAnime, entry.fanartImage)
            const percent = getEpisodePercentageComplete(watchHistory, entry.mediaId, episode.episodeNumber)
            const minutes = getEpisodeMinutesRemaining(watchHistory, entry.mediaId, episode.episodeNumber)
            const name = episodeTitleText(t, episode.displayTitle, entry.media?.format)
            const own = ownEpisodeTitle(episode.displayTitle, episode.episodeTitle, episode.episodeNumber)
            return <Pressable accessibilityRole="button" accessibilityState={{ disabled: !onPlay }} disabled={!onPlay} onPress={() => onPlay?.(episode)}
                accessibilityLabel={`${t("Play", "Abspielen")}: ${name}${own ? ` · ${own}` : ""}`}
                style={{ width: cardWidth }} className="aspect-video justify-end overflow-hidden rounded-surface bg-sm-surface-control">
                {!!image && <Image cachePolicy="memory-disk" source={getImageUrl(image)} contentFit="cover" style={{ position: "absolute", inset: 0 }} accessibilityIgnoresInvertColors />}
                <View className="px-3 pb-3 pt-8" style={{ backgroundImage: "linear-gradient(180deg, rgba(12,12,14,0) 0%, rgba(12,12,14,0.85) 60%)" }}>
                    {!!own && <Text numberOfLines={1} className={cn("text-[13px]", light ? "text-white/75" : "text-sm-text-muted")}>{own}</Text>}
                    <Text className={cn("text-[15px] font-semibold", light && "text-white")}>{name}{minutes ? `  ·  ${t(`${minutes} min left`, `noch ${minutes} Min.`)}` : ""}</Text>
                </View>
                {!!percent && <View className="absolute bottom-0 left-0 h-1 w-full bg-white/10"><View style={{ width: `${Math.min(100, percent)}%` }} className="h-full bg-brand-500" /></View>}
            </Pressable>
        }} />
}

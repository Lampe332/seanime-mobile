import type { AnimeEntry, OnlineEpisode } from "@/api/types"
import { type CardMenuAnchor } from "@/components/shared/card-menu"
import { cn } from "@/components/ui/core/styling"
import { Muted, Text } from "@/components/ui/text/text"
import { useWatchPositions } from "@/api/hooks/continuity.hooks"
import { startedPercent } from "@/features/onlinestream/logic/episode-progress"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { EpisodeRow, IconAction } from "@/features/entry/episode-list/episode-row"
import { WindowedRows } from "@/features/entry/episode-list/windowed-rows"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import Ellipsis from "lucide-react-native/icons/ellipsis"
import React from "react"
import { Pressable, View } from "react-native"

const onlineEpisodeKey = (episode: OnlineEpisode) => `${episode.number}-${episode.title ?? ""}`
/** EpisodeRow with a two-line title: 11 + 56 + 11 dp and the line below (only until the first rows were measured) */
const ONLINE_ROW_ESTIMATE = 80

/** The source's episodes as rows or as a grid of numbers */
export function OnlinestreamEpisodes({ viewMode, episodes, listed, onShowAll, media, selected, progress, watchHistory, onSelect, onMenu }: {
    viewMode: "list" | "grid"
    episodes: readonly OnlineEpisode[]
    /** the rows shown before "Show all" */
    listed: readonly OnlineEpisode[]
    onShowAll: () => void
    media: NonNullable<AnimeEntry["media"]>
    selected: number | null
    progress: number
    watchHistory: ReturnType<typeof useWatchPositions>["data"]
    onSelect: (number: number) => void
    /** undefined: no plugin offers anything for an episode */
    onMenu: ((anchor: CardMenuAnchor, episode: OnlineEpisode, title: string) => void) | undefined
}) {
    const colors = useThemeColors()
    const t = useTr()
    // Rows draw again only when what they show changes, not with every fetch state of the page
    const renderRow = React.useCallback((episode: OnlineEpisode) => <OnlineEpisodeRow episode={episode} media={media}
        selected={episode.number === selected} progress={progress}
        percent={startedPercent(watchHistory, media.id, episode.number, progress)} onSelect={onSelect} onMenu={onMenu} />,
    [media, selected, progress, watchHistory, onSelect, onMenu])

    if (viewMode === "grid") return <View className="mt-4">
        <View className="flex-row flex-wrap gap-2">
            {episodes.map(episode => <OnlineEpisodeTile key={episode.number} episode={episode}
                selected={episode.number === selected} watched={!!progress && episode.number <= progress} onSelect={onSelect} />)}
        </View>
    </View>
    return <View className="mt-4">
        {/* only the rows near the screen are drawn: long series have 1000 and more */}
        <WindowedRows items={listed} keyOf={onlineEpisodeKey} estimate={ONLINE_ROW_ESTIMATE} renderItem={renderRow} />
        {listed.length < episodes.length
            ? <Pressable accessibilityRole="button" onPress={onShowAll}
                className="mt-2 min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-control px-4 active:bg-sm-surface-raised">
                <Text className="text-[15px] font-semibold">{t(`Show all ${episodes.length} episodes`, `Alle ${episodes.length} Folgen anzeigen`)}</Text>
                <ChevronDown size={18} color={colors.smTextMuted} />
            </Pressable>
            : !!episodes.length && <Muted className="py-2 text-center">{t("End", "Ende")}</Muted>}
    </View>
}

type OnlineEpisodeRowProps = {
    episode: OnlineEpisode
    media: NonNullable<AnimeEntry["media"]>
    selected: boolean
    progress: number
    /** how far a started episode is, for the bar */
    percent: number | undefined
    onSelect: (number: number) => void
    onMenu: ((anchor: CardMenuAnchor, episode: OnlineEpisode, title: string) => void) | undefined
}

/** One list row; memo: a fetch state of the page leaves rows with the same props alone */
const OnlineEpisodeRow = React.memo(function OnlineEpisodeRow({ episode, media, selected, progress, percent, onSelect, onMenu }: OnlineEpisodeRowProps) {
    const t = useTr()
    const title = media.format === "MOVIE" ? t("Full movie", "Ganzer Film") : t(`Episode ${episode.number}`, `Folge ${episode.number}`)
    return <EpisodeRow mobileEntry selected={selected} media={media} image={episode.image} title={title} episodeTitle={episode.title}
        isWatched={progress ? episode.number <= progress : undefined} isFiller={episode.isFiller}
        episodeNumber={episode.number} watchedProgress={progress} percentageComplete={percent}
        onPress={() => onSelect(episode.number)}
        action={onMenu ? <IconAction icon={Ellipsis} label={t("Episode options", "Optionen der Folge")}
            onPress={anchor => onMenu(anchor, episode, title)} /> : undefined} />
})

/** One grid tile; memo like the row */
const OnlineEpisodeTile = React.memo(function OnlineEpisodeTile({ episode, selected, watched, onSelect }: {
    episode: OnlineEpisode, selected: boolean, watched: boolean, onSelect: (number: number) => void
}) {
    const t = useTr()
    return <Pressable accessibilityRole="button" accessibilityState={{ selected }}
        accessibilityLabel={`${t(`Episode ${episode.number}`, `Folge ${episode.number}`)}${episode.title ? ` · ${episode.title.replace(/`/g, "'")}` : ""}`}
        onPress={() => onSelect(episode.number)}
        className={cn("h-12 min-w-12 items-center justify-center rounded-surface-sm px-3",
            // a filler: the raised tile with the warning tone's edge
            selected ? "bg-brand-500" : episode.isFiller ? "border border-sm-warning bg-sm-surface-raised active:bg-sm-surface-control" : "bg-sm-surface-raised active:bg-sm-surface-control",
            watched && !selected && "opacity-50")}>
        <Text className={cn("text-[15px] font-semibold", selected ? "text-white" : "text-sm-text")} style={{ fontVariant: ["tabular-nums"] }}>{episode.number}</Text>
    </Pressable>
})

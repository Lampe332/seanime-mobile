import type { AnimeEntry, OnlineEpisode } from "@/api/types"
import { type CardMenuAnchor } from "@/components/shared/card-menu"
import { cn } from "@/components/ui/core/styling"
import { Muted, Text } from "@/components/ui/text/text"
import { useWatchPositions } from "@/api/hooks/continuity.hooks"
import { startedPercent } from "@/features/onlinestream/logic/episode-progress"
import { sameEpisodeProps } from "@/features/onlinestream/logic/onlinestream-partial"
import { useTr } from "@/lib/language/app-language"
import { useStagedCount } from "@/features/entry/logic/staged-count"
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
        <OnlineEpisodeGrid mediaId={media.id} episodes={episodes} selected={selected} progress={progress} onSelect={onSelect} />
    </View>
    return <View className="mt-4">
        {/* only the rows near the screen are drawn: long series have 1000 and more */}
        <WindowedRows key={media.id} items={listed} keyOf={onlineEpisodeKey} estimate={ONLINE_ROW_ESTIMATE} renderItem={renderRow} />
        {listed.length < episodes.length
            ? <Pressable accessibilityRole="button" onPress={onShowAll}
                className="mt-2 min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-control px-4 active:bg-sm-surface-raised">
                <Text className="text-[15px] font-semibold">{t(`Show all ${episodes.length} episodes`, `Alle ${episodes.length} Folgen anzeigen`)}</Text>
                <ChevronDown size={18} color={colors.smTextMuted} />
            </Pressable>
            : !!episodes.length && <Muted className="py-2 text-center">{t("End", "Ende")}</Muted>}
    </View>
}

/** From this many episodes on the grid has columns of one width, and its lines come a few per frame */
const LONG_GRID = 100
const TILE_GAP = 8
/** a tile's height and the gap under it */
const GRID_LINE = 48 + TILE_GAP
/** the lines a screen shows at once, and how many follow per frame */
const FIRST_LINES = 8
const LINES_PER_FRAME = 2
/** a tile's width for numbers up to 999, up to 9999 and longer ones ("1155.5") */
const tileWidth = (episodes: readonly OnlineEpisode[]) => [56, 64, 80][Math.min(2, Math.max(3, ...episodes.map(episode => String(episode.number).length)) - 3)]

/**
 * The episodes as numbers. One Piece's 1100 tiles at once froze the page for 350 ms (Pixel Tablet), so a long series
 * keeps the full height from the start and fills it line by line. Lines once drawn stay: drawing them while scrolling
 * made the scroll itself stutter.
 */
function OnlineEpisodeGrid({ mediaId, episodes, selected, progress, onSelect }: {
    mediaId: number, episodes: readonly OnlineEpisode[], selected: number | null, progress: number, onSelect: (number: number) => void
}) {
    const [width, setWidth] = React.useState(0)
    const long = episodes.length >= LONG_GRID
    const columns = Math.max(1, Math.floor((width + TILE_GAP) / (tileWidth(episodes) + TILE_GAP)))
    const lines = React.useMemo(() => long && width
        ? Array.from({ length: Math.ceil(episodes.length / columns) }, (_, i) => episodes.slice(i * columns, (i + 1) * columns)) : [],
    [episodes, long, width, columns])
    const shown = useStagedCount(lines.length, { first: FIRST_LINES, step: LINES_PER_FRAME, active: long && !!width, key: `${mediaId}|${columns}` })

    if (long) return <View onLayout={event => setWidth(Math.floor(event.nativeEvent.layout.width))}
        style={width ? { minHeight: lines.length * GRID_LINE } : undefined}>
        {lines.slice(0, shown).map(line => <OnlineEpisodeLine key={line[0].number} line={line} columns={columns}
            selected={line.some(episode => episode.number === selected) ? selected : null}
            // a line only needs to know how far it is watched itself
            progress={Math.min(progress, line[line.length - 1].number)} onSelect={onSelect} />)}
    </View>
    return <View className="flex-row flex-wrap gap-2">
        {episodes.map(episode => <OnlineEpisodeTile key={episode.number} episode={episode}
            selected={episode.number === selected} watched={!!progress && episode.number <= progress} onSelect={onSelect} />)}
    </View>
}

/** One line of a long grid; memo: the lines above stay as they are while more come in */
const OnlineEpisodeLine = React.memo(function OnlineEpisodeLine({ line, columns, selected, progress, onSelect }: {
    line: readonly OnlineEpisode[], columns: number, selected: number | null, progress: number, onSelect: (number: number) => void
}) {
    return <View className="mb-2 flex-row gap-2">
        {/* the last line keeps the columns' width */}
        {Array.from({ length: columns }, (_, i) => line[i]).map((episode, i) => <View key={i} className="flex-1">
            {episode && <OnlineEpisodeTile episode={episode} selected={episode.number === selected}
                watched={!!progress && episode.number <= progress} onSelect={onSelect} />}
        </View>)}
    </View>
})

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
}, sameEpisodeProps)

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
}, sameEpisodeProps)

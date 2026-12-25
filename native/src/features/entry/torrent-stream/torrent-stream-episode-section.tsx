import type { AnimeEntry, AnimeEpisode, AnimeEpisodeList } from "@/api/types"
import { getEpisodePercentageComplete, useWatchPositions } from "@/api/hooks/continuity.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/language/app-language"
import { useLatestFunction } from "@/lib/helpers/debug"
import { EpisodeInfoDialog } from "@/features/entry/episode-list/episode-info-dialog"
import { EpisodePages, ShowAllEpisodes } from "@/features/entry/episode-list/episode-pages"
import { EpisodeRow, IconAction, PluginEpisodeMenu } from "@/features/entry/episode-list/episode-row"
import { UpNextRow } from "@/features/entry/episode-list/up-next-row"
import { episodeWindowBy } from "@/features/onlinestream/logic/episode-window"
import { EPISODE_PAGE, PAGINATE_FROM } from "@/features/entry/logic/use-episode-pages"
import { usePlayNextVideoOnMount } from "@/features/entry/logic/use-play-on-mount"
import { episodeTitleText } from "@/features/entry/logic/episode-row"
import { episodesToWatch, episodeToStart } from "@/features/entry/logic/episodes-to-watch"
import { playRequestAtom } from "@/features/entry/logic/play-request"
import { FIRST_ROWS, ROW_STEP, useStagedCount } from "@/features/entry/logic/staged-count"
import { useLocalSearchParams } from "expo-router"
import { useAtom } from "jotai"
import Info from "lucide-react-native/icons/info"
import React from "react"
import { View } from "react-native"

/**
 * The episodes of the torrent and debrid sources: the next 30 to watch as cards
 * (all of them backwards once the anime is done), then every episode as a row, 24 to a page from 29 on, opening on the page
 * of the next episode. A tap on a card or row is the page's `onEpisodeClick`; without it they cannot be tapped.
 */
export function TorrentStreamEpisodeSection({ entry, episodeCollection, onEpisodeClick, onPlayNextEpisodeOnMount, bottomSection, pluginType }: {
    entry: AnimeEntry
    episodeCollection: AnimeEpisodeList | undefined
    onEpisodeClick?: (episode: AnimeEpisode) => void
    onPlayNextEpisodeOnMount: (episode: AnimeEpisode) => void
    bottomSection?: React.ReactNode
    /** which plugin episode items this list shows */
    pluginType: "torrentstream" | "debridstream"
}) {
    const t = useTr()
    const { data: watchHistory } = useWatchPositions()
    const progress = entry.listData?.progress
    const episodes = episodeCollection?.episodes

    const toWatch = episodesToWatch(episodes ?? [], progress, entry.media?.episodes).slice(0, 30)
    // the episode the tile showed comes along in the link
    const { episode: linkedEpisode } = useLocalSearchParams<{ episode?: string }>()
    const first = episodeToStart(episodes ?? [], toWatch, linkedEpisode ? Number(linkedEpisode) : undefined)

    usePlayNextVideoOnMount({
        mediaId: entry.mediaId,
        onPlay: () => first && onPlayNextEpisodeOnMount(first),
    }, !!first && !!onEpisodeClick)

    // "Continue with episode N" in the head (play-request.ts): the same as a tap on that episode
    const [playRequest, setPlayRequest] = useAtom(playRequestAtom)
    const requested = playRequest?.view === pluginType && playRequest.mediaId === entry.mediaId ? playRequest.episode : null
    const startRequested = useLatestFunction((number: number) => {
        setPlayRequest(null)
        const episode = episodes?.find(e => (e.progressNumber || e.episodeNumber) === number)
        if (episode) onEpisodeClick?.(episode)
        else toast.warning(t(`Episode ${number} isn't available here`, `Folge ${number} gibt es hier nicht`))
    })
    const loaded = !!episodeCollection
    React.useEffect(() => {
        if (requested !== null && loaded) startRequested(requested)
    }, [requested, loaded, startRequested])

    const count = episodes?.length ?? 0
    // ten episodes from the next unwatched one, the rest (and the pages) behind "Show all" in place (per anime)
    const [allShownFor, setAllShownFor] = React.useState<number | null>(null)
    const windowed = episodeWindowBy(episodes ?? [], e => e.progressNumber || e.episodeNumber, progress ?? 0)
    const allShown = allShownFor === entry.mediaId || windowed.length === count
    const paginate = allShown && count >= PAGINATE_FROM
    const pages = paginate ? Math.ceil(count / EPISODE_PAGE) : 1
    // The page holding the next episode, as long as the anime and the progress stay the same
    const startPage = paginate && progress ? Math.min(Math.max(1, Math.ceil((progress + 1) / EPISODE_PAGE)), pages) : 1
    const [page, setPage] = React.useState(startPage)
    const [pageFor, setPageFor] = React.useState(startPage)
    if (pageFor !== startPage) {
        setPageFor(startPage)
        setPage(startPage)
    }
    const pageEpisodes = !allShown ? windowed : paginate ? (episodes ?? []).slice((page - 1) * EPISODE_PAGE, page * EPISODE_PAGE) : episodes ?? []
    // a tab switch builds the rows on screen in its frame, the rest a few per frame (staged-count.ts); another page of
    // the list shows whole, so the scroll position by the page buttons stays
    const rows = useStagedCount(pageEpisodes.length, { first: FIRST_ROWS, step: ROW_STEP, key: entry.mediaId })
    const shown = pageEpisodes.slice(0, rows)
    const [info, setInfo] = React.useState<AnimeEpisode | null>(null)

    if (!episodeCollection || !entry.media) return null
    const media = entry.media

    return <View className="gap-6">
        {toWatch.length > 0 && <UpNextRow episodes={toWatch} entry={entry} watchHistory={watchHistory} onPlay={onEpisodeClick} />}

        <View>
            {shown.map(episode => <EpisodeRow key={episode.episodeNumber + (episode.displayTitle || "")} mobileEntry media={media}
                image={episode.episodeMetadata?.image || episode.baseAnime?.coverImage?.large} title={episode.displayTitle || episode.baseAnime?.title?.userPreferred || ""}
                episodeTitle={episode.episodeTitle} isFiller={episode.episodeMetadata?.isFiller} length={episode.episodeMetadata?.length}
                isWatched={!!progress && progress >= (episode.progressNumber || 0)} episodeNumber={episode.episodeNumber} watchedProgress={progress}
                percentageComplete={getEpisodePercentageComplete(watchHistory, entry.mediaId, episode.episodeNumber)}
                onPress={onEpisodeClick ? () => onEpisodeClick(episode) : undefined}
                action={<>
                    <IconAction icon={Info} label={t("Episode info", "Infos zur Folge")} onPress={() => setInfo(episode)} />
                    <PluginEpisodeMenu type={pluginType} episode={episode} title={episodeTitleText(t, episode.displayTitle || episode.baseAnime?.title?.userPreferred || "")} />
                </>} />)}
            {!allShown && <ShowAllEpisodes count={count} onPress={() => setAllShownFor(entry.mediaId)} />}
            {pages > 1 && <View className="mt-6"><EpisodePages numbers={(episodes ?? []).map(e => e.progressNumber || e.episodeNumber)} pages={pages} page={page}
                size={EPISODE_PAGE} onPick={setPage} /></View>}
        </View>

        {bottomSection}
        {!!info && <EpisodeInfoDialog episode={info} onClose={() => setInfo(null)} />}
    </View>
}

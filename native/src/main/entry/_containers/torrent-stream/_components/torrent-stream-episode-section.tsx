import type { Anime_Entry, Anime_Episode, Anime_EpisodeCollection } from "@/api/generated/types"
import { getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { toast } from "@/components/ui/toast/toast-store"
import { useTr } from "@/lib/app-language"
import { useLatestFunction } from "@/lib/helpers/debug"
import { EpisodeInfoDialog, EpisodePages, EpisodeRow, IconAction, PluginEpisodeMenu, ShowAllEpisodes, UpNextRow } from "@/main/entry/_containers/episode-list/episode-section"
import { episodeWindowBy } from "@/main/onlinestream/_lib/episode-window"
import { usePlayNextVideoOnMount } from "@/main/entry/_lib/handle-play-on-mount"
import { episodeTitleText } from "@/main/entry/_lib/episode-row"
import { episodesToWatch, episodeToStart } from "@/main/entry/_lib/episodes-to-watch"
import { playRequestAtom } from "@/main/entry/_lib/play-request"
import { FIRST_ROWS, ROW_STEP, useStagedCount } from "@/main/entry/_lib/staged-count"
import { useLocalSearchParams } from "expo-router"
import { useAtom } from "jotai"
import Info from "lucide-react-native/icons/info"
import React from "react"
import { View } from "react-native"

const PAGE = 24
const PAGINATE_FROM = 29

/**
 * The episodes of the torrent and debrid sources (torrent-stream-episode-section.tsx): the next 30 to watch as cards
 * (all of them backwards once the anime is done), then every episode as a row, 24 to a page from 29 on, opening on the page
 * of the next episode. A tap on a card or row is the page's `onEpisodeClick`; without it they cannot be tapped.
 */
export function TorrentStreamEpisodeSection({ entry, episodeCollection, onEpisodeClick, onPlayNextEpisodeOnMount, bottomSection, pluginType }: {
    entry: Anime_Entry
    episodeCollection: Anime_EpisodeCollection | undefined
    onEpisodeClick?: (episode: Anime_Episode) => void
    onPlayNextEpisodeOnMount: (episode: Anime_Episode) => void
    bottomSection?: React.ReactNode
    /** which plugin episode items this list shows (web contextType) */
    pluginType: "torrentstream" | "debridstream"
}) {
    const t = useTr()
    const { data: watchHistory } = useGetContinuityWatchHistory()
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
    // R18 (V1): ten episodes from the next unwatched one, the rest (and the pages) behind "Show all" in place (per anime)
    const [allShownFor, setAllShownFor] = React.useState<number | null>(null)
    const windowed = episodeWindowBy(episodes ?? [], e => e.progressNumber || e.episodeNumber, progress ?? 0)
    const allShown = allShownFor === entry.mediaId || windowed.length === count
    const paginate = allShown && count >= PAGINATE_FROM
    const pages = paginate ? Math.ceil(count / PAGE) : 1
    // The page holding the next episode, as long as the anime and the progress stay the same
    const startPage = paginate && progress ? Math.min(Math.max(1, Math.ceil((progress + 1) / PAGE)), pages) : 1
    const [page, setPage] = React.useState(startPage)
    const [pageFor, setPageFor] = React.useState(startPage)
    if (pageFor !== startPage) {
        setPageFor(startPage)
        setPage(startPage)
    }
    const pageEpisodes = !allShown ? windowed : paginate ? (episodes ?? []).slice((page - 1) * PAGE, page * PAGE) : episodes ?? []
    // a tab switch builds the rows on screen in its frame, the rest a few per frame (staged-count.ts); another page of
    // the list shows whole, so the scroll position by the page buttons stays
    const rows = useStagedCount(pageEpisodes.length, { first: FIRST_ROWS, step: ROW_STEP, key: entry.mediaId })
    const shown = pageEpisodes.slice(0, rows)
    const [info, setInfo] = React.useState<Anime_Episode | null>(null)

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
                size={PAGE} onPick={setPage} /></View>}
        </View>

        {bottomSection}
        {!!info && <EpisodeInfoDialog episode={info} onClose={() => setInfo(null)} />}
    </View>
}

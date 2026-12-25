import type { AnimeEntry, AnimeEpisode } from "@/api/types"
import { getEpisodePercentageComplete, useWatchPositions } from "@/api/hooks/continuity.hooks"
import { cn } from "@/components/ui/core/styling"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { IN_APP_PLAYER_READY } from "@/features/player/logic/player-availability"
import { useHandleEpisodeSection } from "@/features/entry/logic/use-episode-section"
import { useHandlePlayMedia } from "@/features/entry/logic/use-play-media"
import { showsLibraryEpisodes } from "@/features/entry/logic/media-server-play"
import { PhoneDownloadedEpisodes } from "./phone-downloaded-episodes"
import CircleAlert from "lucide-react-native/icons/circle-exclamation-point"
import LibraryBig from "lucide-react-native/icons/library-big"
import React from "react"
import { useAfterPageEnter } from "@/components/shared/cover-flight"
import { FIRST_ROWS, ROW_STEP, useStagedCount } from "@/features/entry/logic/staged-count"
import { View } from "react-native"
import { EPISODE_PAGE, useEpisodePages } from "@/features/entry/logic/use-episode-pages"
import { EpisodePages, ShowAllEpisodes } from "@/features/entry/episode-list/episode-pages"
import { UpNextRow } from "@/features/entry/episode-list/up-next-row"
import { EpisodeItem } from "@/features/entry/episode-list/episode-item"
import { SeasonDownloadButton, UNDOWNLOADED_MAX, UndownloadedEpisodeList } from "@/features/entry/episode-list/undownloaded-episodes"

/*
 * The local library tab of an anime page: the "up next" cards, the episodes as hairline rows, the episodes not in the
 * library, specials, others. Every row and card is one play target. "On this device" (phone-downloaded-episodes.tsx)
 * sits on top: the episodes saved on the phone. The download arrow of an episode not in the library opens the torrent
 * sheet for it (torrent-search-phone.tsx).
 */

export function EpisodeSection({ entry, bottomSection }: { entry: AnimeEntry, bottomSection?: React.ReactNode }) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    const { media, hasInvalidEpisodes, episodesToWatch, mainEpisodes, specialEpisodes, ncEpisodes } = useHandleEpisodeSection({ entry })
    const { playMediaFile } = useHandlePlayMedia()
    const { data: watchHistory } = useWatchPositions()
    const list = useEpisodePages(mainEpisodes, e => e.progressNumber, entry.listData?.progress ?? 0, entry.mediaId)
    // the tap's frame builds only the rows on screen; the rest (below the fold) follows once the page has come in, a few
    // rows per frame (staged-count.ts), then the specials and others. Both lists hold at most UNDOWNLOADED_MAX rows
    // (a page, or a list too short for pages).
    const ready = useAfterPageEnter(entry.mediaId)
    const rows = useStagedCount(UNDOWNLOADED_MAX + 1, { first: FIRST_ROWS, step: ROW_STEP, active: ready, key: entry.mediaId })
    const rest = rows > UNDOWNLOADED_MAX

    if (!media) return null

    const play = IN_APP_PLAYER_READY
        ? (episode: AnimeEpisode) => playMediaFile({ path: episode.localFile?.path ?? "", mediaId: entry.mediaId, episode })
        : undefined

    if (!showsLibraryEpisodes(entry)) {
        // the heading belongs to the list under it (56dp between them read as two blocks); the rest keeps 40dp
        return <View className="gap-10">
            <PhoneDownloadedEpisodes mediaId={entry.mediaId} />
            <View className="gap-4">
                {media.status !== "NOT_YET_RELEASED"
                    ? <View className="flex-row flex-wrap items-center gap-2">
                        <LibraryBig size={20} color={light ? colors.smText : "#fefce8"} />
                        <Text className={cn("shrink text-xl font-semibold tracking-[-0.5px]", light ? "text-sm-text" : "text-[#fefce8]")}>{entry._isNakamaEntry
                            ? t("Not in the Nakama library", "Nicht in der Nakama-Bibliothek")
                            : t("Not in your library", "Nicht in deiner Bibliothek")}</Text>
                        {!entry._isNakamaEntry && <SeasonDownloadButton />}
                    </View>
                    : <Text className={cn("text-lg font-semibold tracking-[-0.45px]", light ? "text-sm-text" : "text-[#fefce8]")}>{t("Not yet released", "Noch nicht erschienen")}</Text>}
                {!entry._isNakamaEntry && <UndownloadedEpisodeList downloadInfo={entry.downloadInfo} media={media} underHeading rows={rows} />}
            </View>
            {bottomSection}
        </View>
    }

    const shown = list.episodes.slice(0, rows)

    return <View className="gap-6">
        <PhoneDownloadedEpisodes mediaId={entry.mediaId} />
        {hasInvalidEpisodes &&<View className="flex-row items-center gap-2 rounded-surface-sm bg-[rgba(234,179,8,0.12)] p-3">
            <CircleAlert size={18} color={colors.smWarning} />
            <Text className="flex-1 text-sm">{t("Some episodes are invalid. Update the metadata to fix this.", "Einige Folgen sind ungültig. Ändere ihre Metadaten, um das zu beheben.")}</Text>
        </View>}

        {episodesToWatch.length > 0 && <UpNextRow episodes={episodesToWatch} entry={entry} watchHistory={watchHistory} onPlay={play} />}

        <View className="gap-10">
            <View>
                {shown.map(episode => <EpisodeItem key={episode.localFile?.path || episode.episodeNumber} mobileEntry episode={episode} media={media}
                    isWatched={!!entry.listData?.progress && entry.listData.progress >= episode.progressNumber} watchedProgress={entry.listData?.progress}
                    onPlay={play} percentageComplete={getEpisodePercentageComplete(watchHistory, entry.mediaId, episode.episodeNumber)} />)}
                {!list.allShown && <ShowAllEpisodes count={mainEpisodes.length} onPress={list.showAll} />}
                {list.pages > 1 && <View className="mt-6"><EpisodePages numbers={list.numbers} pages={list.pages} page={list.page} size={EPISODE_PAGE} onPick={list.setPage} /></View>}
            </View>

            {!entry._isNakamaEntry && <UndownloadedEpisodeList downloadInfo={entry.downloadInfo} media={media} watchedProgress={entry.listData?.progress} rows={rows} />}

            {rest && specialEpisodes.length > 0 &&<View className="gap-2">
                <SectionTitle>{t("Specials", "Specials")}</SectionTitle>
                <View>{specialEpisodes.map(episode => <EpisodeItem key={episode.localFile?.path || episode.displayTitle} episode={episode} media={media}
                    watchedProgress={entry.listData?.progress} onPlay={play} />)}</View>
            </View>}

            {rest && ncEpisodes.length > 0 &&<View className="gap-2">
                <SectionTitle>{t("Others", "Sonstiges")}</SectionTitle>
                <View>{ncEpisodes.map(episode => <EpisodeItem key={episode.localFile?.path} episode={episode} media={media}
                    watchedProgress={entry.listData?.progress} onPlay={play} />)}</View>
            </View>}

            {bottomSection}
        </View>
    </View>
}

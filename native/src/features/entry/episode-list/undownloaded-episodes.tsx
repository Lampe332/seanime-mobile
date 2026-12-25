import type { AnilistAnime, MissingEpisodesInfo, AnimeEpisode } from "@/api/types"
import { Button } from "@/components/ui/button/button"
import { Text } from "@/components/ui/text/text"
import { getAppLanguage, type Translate, useTr } from "@/lib/language/app-language"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { episodeTitleText } from "@/features/entry/logic/episode-row"
import { parseISO } from "date-fns/parseISO"
import { useHasTorrentProvider } from "@/state/use-server-status"
import { useOfflineEpisodes } from "@/features/android-downloads/logic/use-offline"
import { torrentSearchSelectionAtom, torrentSearchSelectionEpisodeAtom } from "@/features/entry/torrent-search/logic/torrent-search.atoms"
import { useSetAtom } from "jotai"
import CalendarDays from "lucide-react-native/icons/calendar-days"
import Download from "lucide-react-native/icons/download"
import Info from "lucide-react-native/icons/info"
import React from "react"
import { View } from "react-native"
import { formatDate } from "@/lib/i18n/format"
import { EPISODE_PAGE, useEpisodePages } from "@/features/entry/logic/use-episode-pages"
import { EpisodePages, ShowAllEpisodes } from "@/features/entry/episode-list/episode-pages"
import { EpisodeRow, IconAction, PluginEpisodeMenu } from "@/features/entry/episode-list/episode-row"
import { EpisodeInfoDialog } from "@/features/entry/episode-list/episode-info-dialog"

export const UNDOWNLOADED_MAX = 28

/**
 * The big Download of the local library (Online streaming has one too): the torrent search for the whole
 * season, where a batch is picked; the arrow of each row stays for one episode. Only with a torrent provider.
 */
export function SeasonDownloadButton() {
    const colors = useThemeColors()
    const t = useTr()
    const { hasTorrentProvider } = useHasTorrentProvider()
    const setTorrentSearchEpisode = useSetAtom(torrentSearchSelectionEpisodeAtom)
    const openTorrentSearch = useSetAtom(torrentSearchSelectionAtom)
    if (!hasTorrentProvider) return null
    return <Button intent="secondary" onPress={() => {
        setTorrentSearchEpisode(undefined)
        React.startTransition(() => openTorrentSearch("download"))
    }} leftIcon={<Download size={14} color={colors.smText} />}
        wrapperClassName="ml-auto" className="rounded-[0.75rem] bg-sm-surface-raised px-4 active:bg-sm-surface-control" labelClassName="text-sm">
        {t("Download", "Download")}
    </Button>
}

/** Episodes neither in the library nor (with a torrent provider) watched; at most 28. `underHeading`: under "Not in your library" */
export function UndownloadedEpisodeList({ downloadInfo, media, watchedProgress, underHeading, rows = UNDOWNLOADED_MAX }: {
    downloadInfo: MissingEpisodesInfo | undefined, media: AnilistAnime, watchedProgress?: number, underHeading?: boolean, rows?: number
}) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    const { hasTorrentProvider } = useHasTorrentProvider()
    const [info, setInfo] = React.useState<AnimeEpisode | null>(null)
    const setTorrentSearchEpisode = useSetAtom(torrentSearchSelectionEpisodeAtom)
    const openTorrentSearch = useSetAtom(torrentSearchSelectionAtom)
    // episodes already saved (or on their way) on the phone are not offered again
    const onPhone = useOfflineEpisodes(media.id)
    const episodes = downloadInfo?.episodesToDownload?.filter(ep => !onPhone.some(item => Number(item.episode) === ep.episodeNumber))
        .sort((a, b) => a.episodeNumber - b.episodeNumber)
    const list = useEpisodePages(episodes ?? [], e => e.episodeNumber, watchedProgress ?? 0, media.id)
    if (!episodes?.length) return null
    const text = !hasTorrentProvider ? t("These episodes are not in your library:", "Diese Folgen sind nicht in deiner Bibliothek:")
        : downloadInfo?.rewatch ? t("You haven't downloaded these episodes:", "Diese Folgen hast du noch nicht heruntergeladen:")
            : t("You haven't watched or downloaded these episodes:", "Diese Folgen hast du weder gesehen noch heruntergeladen:")
    // under the "Not in your library" heading the same sentence again only repeats it
    const repeatsHeading = underHeading && !hasTorrentProvider
    return <View className="gap-4">
        {!repeatsHeading && <Text className="text-base">{text}</Text>}
        <View>
            {list.episodes.slice(0, Math.min(rows, UNDOWNLOADED_MAX)).map((ep, idx) => {
                if (!ep.episode) return null
                const episode = ep.episode
                return <EpisodeRow key={episode.localFile?.path || idx} media={media} image={episode.episodeMetadata?.image} isInvalid={episode.isInvalid}
                    title={episode.displayTitle} episodeTitle={episode.episodeTitle} episodeNumber={episode.episodeNumber} watchedProgress={watchedProgress}
                    action={<>
                        {/* The torrent sheet, searching this episode to download */}
                        {hasTorrentProvider && <IconAction icon={Download} label={t("Download", "Herunterladen")} color={light ? colors.smWarning : "#fed7aa"} onPress={() => {
                            setTorrentSearchEpisode(episode.episodeNumber)
                            React.startTransition(() => openTorrentSearch("download"))
                        }} />}
                        <IconAction icon={Info} label={t("Episode info", "Infos zur Folge")} onPress={() => setInfo(episode)} />
                        <PluginEpisodeMenu type="undownloaded" episode={episode} title={episodeTitleText(t, episode.displayTitle)} />
                    </>}>
                    <View className="mt-1 flex-row items-center gap-1">
                        <CalendarDays size={14} color={colors.smTextMuted} />
                        <Text className="text-sm text-sm-text-muted">{episode.episodeMetadata?.airDate
                            ? airedOn(t, episode.episodeMetadata.airDate)
                            : t("Aired", "Ausgestrahlt")}</Text>
                    </View>
                </EpisodeRow>
            })}
        </View>
        {!list.allShown && <ShowAllEpisodes count={episodes.length} onPress={list.showAll} />}
        {list.pages > 1 && <EpisodePages numbers={list.numbers} pages={list.pages} page={list.page} size={EPISODE_PAGE} onPick={list.setPage} />}
        {!!info && <EpisodeInfoDialog episode={info} onClose={() => setInfo(null)} />}
    </View>
}

/** "Aired on 10/23/2026" in the app language; a date a source writes in its own way is shown as it came (format throws on it) */
function airedOn(t: Translate, airDate: string) {
    const date = parseISO(airDate)
    const day = Number.isNaN(date.getTime()) ? airDate : formatDate(date, getAppLanguage(), "numeric")
    return t(`Aired on ${day}`, `Ausgestrahlt am ${day}`)
}

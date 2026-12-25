import type { AnimeEpisode } from "@/api/types"
import { Button } from "@/components/ui/button/button"
import { Dialog } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { plural, useTr } from "@/lib/language/app-language"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { episodeTitleText, ownEpisodeTitle } from "@/features/entry/logic/episode-row"
import { View } from "react-native"

/** "File info": the file name and the episode's details, instead of the name under every title */
export function EpisodeInfoDialog({ episode, onClose }: { episode: AnimeEpisode, onClose: () => void }) {
    const t = useTr()
    const summary = (episode.episodeMetadata?.summary || episode.episodeMetadata?.overview)?.replaceAll("`", "'")?.replace(/source:.*/gi, "")
    const own = ownEpisodeTitle(episode.displayTitle, episode.episodeTitle, episode.episodeNumber)
    const length = episode.episodeMetadata?.length
    return <Dialog title={episodeTitleText(t, episode.displayTitle, episode.baseAnime?.format)} open onOpenChange={open => !open && onClose()}>
        {!!own && <Text className="text-lg font-semibold">{own.replaceAll("`", "'")}</Text>}
        <Muted>{[episode.episodeMetadata?.airDate || t("Unknown airing date", "Sendedatum unbekannt"), length ? plural(t, length, ["1 minute", "{0} minutes"], ["1 Minute", "{0} Minuten"]) : null].filter(Boolean).join(" · ")}</Muted>
        <Text className="text-sm-text-muted">{summary || t("No summary", "Keine Zusammenfassung")}</Text>
        <View className="h-px bg-sm-line" />
        <Muted numberOfLines={2}>{episode.localFile?.name || episode.localFile?.parsedInfo?.original}</Muted>
        {!!episode.episodeMetadata?.anidbId && <View className="flex-row flex-wrap items-center gap-2">
            <Text>{t("AniDB episode", "AniDB-Folge")}: {episode.fileMetadata?.aniDBEpisode}</Text>
            <Button intent="text" onPress={() => openInAppBrowser(`https://anidb.net/episode/${episode.episodeMetadata?.anidbId}#layout-footer`)}>{t("Open on AniDB", "Auf AniDB öffnen")}</Button>
        </View>}
    </Dialog>
}

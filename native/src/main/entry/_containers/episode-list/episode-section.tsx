import type { AL_BaseAnime, Anime_Entry, Anime_EntryDownloadInfo, Anime_Episode, Anime_LocalFileType } from "@/api/generated/types"
import { useUpdateAnimeEntryProgress } from "@/api/hooks/anime_entries.hooks"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { useUpdateLocalFileData } from "@/api/hooks/localfiles.hooks"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { PickRow, RowGroup } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Dialog, Sheet, SheetGroup } from "@/components/ui/sheet/sheet"
import { Muted, SectionTitle, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { getAppLanguage, plural, type Translate, useTr } from "@/lib/app-language"
import { openInAppBrowser } from "@/lib/helpers/browser"
import { getImageUrl } from "@/lib/server/assets"
import { backdropImageOf, posterImageOf } from "@/lib/helpers/media-images"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { episodeListSlots, episodeRowLine, episodeTitleText, firstOpenPage, ownEpisodeTitle, pageRange, pageWithin } from "@/main/entry/_lib/episode-row"
import { parseISO } from "date-fns/parseISO"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { useHasTorrentProvider, useServerStatus } from "@/main/_hooks/use-server-status"
import { useHandleEpisodeSection } from "@/main/entry/_lib/handle-episode-section"
import { useHandlePlayMedia } from "@/main/entry/_lib/handle-play-media"
import { isMediaServerEpisode, showsLibraryEpisodes } from "@/main/entry/_lib/media-server-play"
import { PhoneDownloadedEpisodes } from "./phone-downloaded-episodes"
import { useOfflineEpisodes } from "@/main/android-downloads/_lib/use-offline"
import { __torrentSearch_selectionAtom, __torrentSearch_selectionEpisodeAtom } from "@/main/entry/_containers/torrent-search/torrent-search.atoms"
import { useSetAtom } from "jotai"
import { FlashList } from "@shopify/flash-list"
import { Image } from "expo-image"
import { forEpisodeType, usePluginActions, useRunPluginAction } from "@/main/_features/plugin/plugin-actions"
import BadgeCheck from "lucide-react-native/icons/badge-check"
import Check from "lucide-react-native/icons/check"
import CalendarDays from "lucide-react-native/icons/calendar-days"
import CircleAlert from "lucide-react-native/icons/circle-exclamation-point"
import CircleCheck from "lucide-react-native/icons/circle-check"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import Download from "lucide-react-native/icons/download"
import EyeOff from "lucide-react-native/icons/eye-off"
import Ellipsis from "lucide-react-native/icons/ellipsis"
import Info from "lucide-react-native/icons/info"
import LibraryBig from "lucide-react-native/icons/library-big"
import LockOpen from "lucide-react-native/icons/lock-open"
import PencilLine from "lucide-react-native/icons/pencil-line"
import Puzzle from "lucide-react-native/icons/puzzle"
import Unlink from "lucide-react-native/icons/unlink"
import { successFeedback } from "@/lib/feedback"
import { episodeWindowBy } from "@/main/onlinestream/_lib/episode-window"
import React from "react"
import { useAfterPageEnter } from "@/components/shared/cover-flight"
import { FIRST_ROWS, ROW_STEP, useStagedCount } from "@/main/entry/_lib/staged-count"
import { PixelRatio, Pressable, TextInput, useWindowDimensions, View } from "react-native"
import { snapRow } from "@/components/shared/cover-layout"
import { formatDate } from "@/lib/i18n/format"

/*
 * The local library tab of an anime page (episode-section.tsx, episode-item.tsx, episode-grid-item.tsx,
 * undownloaded-episode-list.tsx, mobile-anime.css): the "up next" cards, the episodes as hairline rows (96×56 picture,
 * "Episode 8" over the episode title, the row's state in the accent), the episodes not in the library, specials, others.
 *
 * Playing: every row and card is one play target, disabled until the player exists (E3, IN_APP_PLAYER_READY).
 * "On this device" (phone-downloaded-episodes.tsx) sits on top: the episodes the Go server saved on the phone (E4, 2.9).
 * A library episode's menu ends with the plugins' items (2.17). The download arrow of an episode
 * not in the library opens the torrent sheet for it (torrent-search-phone.tsx).
 */

const PAGE = 24
const libraryEpisodeItems = forEpisodeType("library")
const PAGINATE_FROM = 29
const UNDOWNLOADED_MAX = 28

export function EpisodeSection({ entry, bottomSection }: { entry: Anime_Entry, bottomSection?: React.ReactNode }) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    const { media, hasInvalidEpisodes, episodesToWatch, mainEpisodes, specialEpisodes, ncEpisodes } = useHandleEpisodeSection({ entry })
    const { playMediaFile } = useHandlePlayMedia()
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const [chosenPage, setPage] = React.useState<number | null>(null)
    // R18 (V1): ten episodes from the next unwatched one, the rest (and the pages) behind "Show all" in place (per anime)
    const [allShownFor, setAllShownFor] = React.useState<number | null>(null)
    // the tap's frame builds only the rows on screen; the rest (below the fold) follows once the page has come in, a few
    // rows per frame (staged-count.ts), then the specials and others. Both lists hold at most UNDOWNLOADED_MAX rows
    // (a page of PAGE, or fewer than PAGINATE_FROM).
    const ready = useAfterPageEnter(entry.mediaId)
    const rows = useStagedCount(UNDOWNLOADED_MAX + 1, { first: FIRST_ROWS, step: ROW_STEP, active: ready, key: entry.mediaId })
    const rest = rows > UNDOWNLOADED_MAX

    if (!media) return null

    const play = IN_APP_PLAYER_READY
        ? (episode: Anime_Episode) => playMediaFile({ path: episode.localFile?.path ?? "", mediaId: entry.mediaId, episode })
        : undefined

    if (!showsLibraryEpisodes(entry)) {
        // the heading belongs to the list under it (S22 15.11.: 56dp between them read as two blocks); the rest keeps 40dp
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

    const windowed = episodeWindowBy(mainEpisodes, e => e.progressNumber, entry.listData?.progress ?? 0)
    const allShown = allShownFor === entry.mediaId || windowed.length === mainEpisodes.length
    const paginate = allShown && mainEpisodes.length >= PAGINATE_FROM
    const pages = paginate ? Math.ceil(mainEpisodes.length / PAGE) : 1
    // CA8: a long list opens on the page of the next unwatched episode
    const numbers = mainEpisodes.map(e => e.progressNumber)
    const page = pageWithin(chosenPage ?? firstOpenPage(numbers, entry.listData?.progress ?? 0, PAGE), pages)
    const pageEpisodes = !allShown ? windowed : paginate ? mainEpisodes.slice((page - 1) * PAGE, page * PAGE) : mainEpisodes
    const shown = pageEpisodes.slice(0, rows)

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
                {!allShown && <ShowAllEpisodes count={mainEpisodes.length} onPress={() => {
                    setAllShownFor(entry.mediaId)
                    setPage(null)
                }} />}
                {pages > 1 && <View className="mt-6"><EpisodePages numbers={numbers} pages={pages} page={page} size={PAGE} onPick={setPage} /></View>}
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

/** R18 (V1): the row under a shortened episode list that shows the whole list in place (as the online list's, R15) */
export function ShowAllEpisodes({ count, onPress }: { count: number, onPress: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return <Pressable accessibilityRole="button" onPress={onPress}
        className="mt-2 min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-sm-surface-control px-4 active:bg-sm-surface-raised">
        <Text className="text-[15px] font-semibold">{t(`Show all ${count} episodes`, `Alle ${count} Folgen anzeigen`)}</Text>
        <ChevronDown size={18} color={colors.smTextMuted} />
    </Pressable>
}

/** Stresstest 5: a spoiler title said plainly instead of grey bars that read as loading (the number stays above it) */
/** The pages of a long episode list, each named by its episodes ("25–48") */
export function EpisodePages({ numbers, pages, page, size, onPick }: { numbers: number[], pages: number, page: number, size: number, onPick: (page: number) => void }) {
    const t = useTr()
    return <View className="flex-row flex-wrap justify-center gap-1">
        {Array.from({ length: pages }, (_, i) => i + 1).map(n => <Pressable key={n} accessibilityRole="button" accessibilityState={{ selected: n === page }}
            accessibilityLabel={`${t("Episodes", "Folgen")} ${pageRange(numbers, n, size)}`} onPress={() => onPick(n)}
            className={cn("h-12 min-w-12 items-center justify-center rounded-full px-3", n === page ? "bg-sm-surface-control" : "active:bg-sm-surface-raised")}>
            <Text style={{ fontVariant: ["tabular-nums"] }} className={n === page ? "font-semibold" : "text-sm-text-muted"}>{pageRange(numbers, n, size)}</Text>
        </Pressable>)}
    </View>
}

function HiddenTitle() {
    const colors = useThemeColors()
    const t = useTr()
    return <View className="flex-row items-center gap-1.5 py-0.5">
        <EyeOff size={14} color={colors.smTextSubtle} />
        <Text numberOfLines={2} className="shrink text-[13px] leading-[18px] text-sm-text-subtle">{t("Hidden to avoid spoilers", "Wegen Spoilern ausgeblendet")}</Text>
    </View>
}

/** The episode cards over the list (the carousel of EpisodeCard): picture, episode title, "Episode 3", watch progress */
export function UpNextRow({ episodes, entry, watchHistory, onPlay }: {
    episodes: Anime_Episode[], entry: Anime_Entry, watchHistory: ReturnType<typeof useGetContinuityWatchHistory>["data"], onPlay?: (episode: Anime_Episode) => void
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

type EpisodeRowProps = {
    media: AL_BaseAnime
    image?: string | null
    title: string
    episodeTitle?: string | null
    isWatched?: boolean
    isInvalid?: boolean
    isFiller?: boolean
    length?: number | string | null
    percentageComplete?: number
    episodeNumber?: number
    watchedProgress?: number
    mobileEntry?: boolean
    /** the episode the page has open: tinted */
    selected?: boolean
    onPress?: () => void
    action?: React.ReactNode
    children?: React.ReactNode
}

/** One row of the episode list: the part "episode-list"'s one switch (episode-row.ts), Classic or New */
export function EpisodeRow(props: EpisodeRowProps) {
    return episodeListSlots(usePart("episode-list")).fresh ? <EpisodeRowNew {...props} />
        : <View className={cn(props.selected && "rounded-[10px] bg-sm-accent-soft")}><EpisodeRowClassic {...props} /></View>
}

/** New (package 11b): each episode a card, the picture flush left with its number and progress, the watched mark on the right */
function EpisodeRowNew({ media, image, title, episodeTitle, isWatched, isInvalid, isFiller, length, percentageComplete, episodeNumber, watchedProgress, selected,
    onPress, action, children }: EpisodeRowProps) {
    const light = usePalette().mode === "light"
    const colors = useThemeColors()
    const t = useTr()
    const ts = useThemeSettings()
    const serverStatus = useServerStatus()
    const glass = useGlassParts()
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: media.id, episodeNumber, watchedProgress })
    const words = episodeRowLine({ title, episodeTitle, length, episodeNumber, watchedProgress, isWatched })
    const line = { ...words, label: episodeTitleText(t, words.label, media.format) }
    // Stresstest 5 (Nick): a hidden episode picture shows the anime's cover sharp, not its own picture blurred
    const shown = (spoiler.blurImage ? null : image) || posterImageOf(media.coverImage)
    const playable = !!onPress
    const progress = serverStatus?.settings?.library?.enableWatchContinuity && !!percentageComplete && !isWatched ? Math.min(100, percentageComplete) : 0
    const minutes = line.minutes ? ` · ${line.minutes} ${t("min", "Min.")}` : ""
    // iOS 27 (Glas_vs_iOS27 2.5): rows are content, not glass; on glass they take the small blocks' tint with a hairline only
    return <View style={glass?.track} className={cn("mb-2 flex-row items-center overflow-hidden rounded-[16px]",
        !glass && cn("border bg-sm-surface-raised", light ? "border-sm-line" : "border-white/10"),
        isInvalid && "border-2 border-sm-danger", isFiller && "border-2 border-sm-warning")}>
        {selected && <View pointerEvents="none" className="absolute inset-0 bg-sm-accent-soft" />}
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !playable }} disabled={!playable} onPress={onPress}
            accessibilityLabel={`${t("Play", "Abspielen")}: ${line.label}${line.heading && !spoiler.blurTitle ? ` · ${line.heading}` : ""}`}
            className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80">
            <View className="min-h-[68px] w-[120px] self-stretch bg-sm-surface-control">
                {!!shown && <Image source={getImageUrl(shown)} contentFit="cover" cachePolicy="memory-disk"
                    style={{ position: "absolute", inset: 0, opacity: isWatched ? 0.45 : 1 }} accessibilityIgnoresInvertColors />}
                {episodeNumber != null && <View className="absolute bottom-1.5 left-1.5 rounded-[6px] bg-black/60 px-1.5">
                    <Text className="text-[12px] font-bold leading-[18px] text-white">{episodeNumber}</Text>
                </View>}
                {progress > 0 && <View className="absolute bottom-0 left-0 h-1 w-full bg-white/15"><View style={{ width: `${progress}%` }} className="h-full bg-brand-500" /></View>}
                {isFiller && <View className="absolute left-0 top-0 rounded-br-[6px] bg-sm-warning px-1"><Text className="text-[11px] font-semibold text-sm-surface">{t("Filler", "Filler")}</Text></View>}
            </View>
            <View className="min-w-0 flex-1 py-2">
                {isInvalid && <Text className="text-[13px] text-sm-danger">{t("Unidentified", "Nicht erkannt")}</Text>}
                {line.heading
                    ? <Text numberOfLines={1} className="text-xs leading-[17px] text-sm-text-subtle">
                        {line.label}{minutes}{line.upNext && <Text className="text-xs font-semibold text-sm-accent">{` · ${t("Up next", "Als Nächstes")}`}</Text>}
                    </Text>
                    : <Text numberOfLines={1} className="text-[15px] font-semibold leading-[20px]">
                        {line.label}<Text className="text-xs font-normal text-sm-text-subtle">{minutes}</Text>
                        {line.upNext && <Text className="text-xs font-semibold text-sm-accent">{` · ${t("Up next", "Als Nächstes")}`}</Text>}
                    </Text>}
                {!!line.heading && (spoiler.blurTitle
                    ? <HiddenTitle />
                    : <Text numberOfLines={2} className="text-[15px] font-semibold leading-[19px]">{line.heading}</Text>)}
                {children}
            </View>
        </Pressable>
        <View className="flex-row items-center pr-1.5">
            {action}
            {line.status === "watched" && <View accessibilityLabel={t("Watched", "Gesehen")} className="mx-2.5 h-6 w-6 items-center justify-center rounded-full bg-sm-text">
                <Check size={15} strokeWidth={3} color={colors.smSurface} />
            </View>}
            {line.status === "open" && <View accessibilityLabel={t("Not watched", "Nicht gesehen")} className="mx-2.5 h-6 w-6 rounded-full border-2 border-sm-text-muted" />}
        </View>
    </View>
}

/** Classic: one hairline row of the episode list (EpisodeGridItem, mobile-anime.css): the whole row plays, the actions sit on the right */
function EpisodeRowClassic({ media, image, title, episodeTitle: given, isWatched, isInvalid, isFiller, length, percentageComplete, episodeNumber, watchedProgress,
    mobileEntry, onPress, action, children }: EpisodeRowProps) {
    const light = usePalette().mode === "light"
    const t = useTr()
    const ts = useThemeSettings()
    const serverStatus = useServerStatus()
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: media.id, episodeNumber, watchedProgress })
    // Stresstest 5 (Nick): a hidden episode picture shows the anime's cover sharp, not its own picture blurred
    const shown = (spoiler.blurImage ? null : image) || posterImageOf(media.coverImage)
    const playable = !!onPress
    const name = episodeTitleText(t, title, media.format)
    const episodeTitle = ownEpisodeTitle(title, given, episodeNumber)
    const minutes = given && length ? `   ${length} ${t("min", "Min.")}` : ""
    return <View className="flex-row items-center border-b border-sm-line py-[11px] pl-1 pr-1">
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !playable }} disabled={!playable} onPress={onPress}
            accessibilityLabel={`${t("Play", "Abspielen")}: ${name}${episodeTitle && !spoiler.blurTitle ? ` · ${episodeTitle}` : ""}`}
            className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80">
            <View className={cn("h-14 w-24 overflow-hidden rounded-[8px] bg-sm-surface-control", isInvalid && "border-2 border-sm-danger", isFiller && "border-2 border-sm-warning")}>
                {/* memory-disk (r19): a row drawn again keeps its decoded thumbnail instead of reading the disk cache again */}
                {!!shown && <Image source={getImageUrl(shown)} contentFit="cover" cachePolicy="memory-disk"
                    style={{ position: "absolute", inset: 0, opacity: isWatched ? 0.25 : 1 }} accessibilityIgnoresInvertColors />}
                {serverStatus?.settings?.library?.enableWatchContinuity && !!percentageComplete && !isWatched &&
                    <View className="absolute bottom-0 left-0 h-1 w-full bg-white/10"><View style={{ width: `${Math.min(100, percentageComplete)}%` }} className="h-full bg-brand-500" /></View>}
                {isFiller && <View className="absolute left-0 top-0 rounded-br-[6px] bg-sm-warning px-1"><Text className="text-[11px] font-semibold text-sm-surface">{t("Filler", "Filler")}</Text></View>}
            </View>
            <View className="min-w-0 flex-1">
                {isInvalid && <Text className="text-[13px] text-sm-danger">{t("Unidentified", "Nicht erkannt")}</Text>}
                <Text numberOfLines={2} className={cn(episodeTitle ? "text-xs leading-[17px] text-sm-text-subtle" : "text-[15px] font-semibold")}>
                    {name.replaceAll("`", "'")}{!!minutes && <Text className="text-xs font-normal text-sm-text-subtle">{minutes}</Text>}
                </Text>
                {!!episodeTitle && (spoiler.blurTitle
                    // only the episode number stays readable (4.5.1, Nick); Stresstest 5: said plainly, not as grey bars
                    ? <HiddenTitle />
                    : <Text numberOfLines={2} className="text-[15px] font-medium leading-[21px]">
                        {episodeTitle.replaceAll("`", "'")}
                    </Text>)}
                {children}
                {mobileEntry && <Text className="mt-[3px] text-xs text-sm-accent">{isWatched ? t("Watched", "Gesehen") : t("Available", "Verfügbar")}</Text>}
            </View>
        </Pressable>
        {!!action && <View className="items-center">{action}</View>}
    </View>
}

export function IconAction({ icon: Icon, label, color: colorProp, disabled, onPress }: {
    icon: React.ComponentType<{ size?: number, color?: string }>, label: string, color?: string, disabled?: boolean, onPress?: (anchor: CardMenuAnchor) => void
}) {
    const colors = useThemeColors()
    const color = colorProp ?? colors.smTextSubtle
    return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled}
        onPress={event => onPress?.({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY })}
        className={cn("h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control", disabled && "opacity-60")}>
        <Icon size={20} color={color} />
    </Pressable>
}

const PLUGIN_EPISODE_FILTERS = {
    undownloaded: forEpisodeType("undownloaded"),
    torrentstream: forEpisodeType("torrentstream"),
    debridstream: forEpisodeType("debridstream"),
}

/**
 * The plugins' ⋯ on an episode that has no menu of its own (PluginEpisodeGridItemMenuItems isDropdownMenu): episodes not
 * in the library and the torrent/debrid stream lists. Nothing without plugin items.
 */
export function PluginEpisodeMenu({ type, episode, title }: { type: keyof typeof PLUGIN_EPISODE_FILTERS, episode: Anime_Episode, title: string }) {
    const t = useTr()
    const items = usePluginActions("episodeGridItems", PLUGIN_EPISODE_FILTERS[type])
    const run = useRunPluginAction()
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const close = React.useCallback(() => setMenuAt(null), [])
    if (!items.length) return null
    return <>
        <IconAction icon={Ellipsis} label={t("Episode options", "Optionen der Folge")} onPress={setMenuAt} />
        {!!menuAt && <CardMenu anchor={menuAt} title={title} onClose={close} items={items.map(item => ({ id: `plugin:${item.extensionId}:${item.id}`,
            label: item.label || "???", icon: Puzzle, onPress: () => run(item, { episode, type }) }))} />}
    </>
}

/** A library episode: lock toggle and its menu (Mark as watched, File info, Update metadata, Unmatch) */
/** memo: a stage of more rows (staged-count.ts) leaves the rows already built alone */
const EpisodeItem = React.memo(function EpisodeItem({ episode, media, isWatched, watchedProgress, onPlay, percentageComplete, mobileEntry }: {
    episode: Anime_Episode
    media: AL_BaseAnime
    isWatched?: boolean
    watchedProgress?: number
    onPlay?: (episode: Anime_Episode) => void
    percentageComplete?: number
    mobileEntry?: boolean
}) {
    const colors = useThemeColors()
    const t = useTr()
    const { updateLocalFile, isPending } = useUpdateLocalFileData()
    const { mutate: updateProgress, isPending: isUpdatingProgress } = useUpdateAnimeEntryProgress(media.id, episode.progressNumber, false)
    const [menuAt, setMenuAt] = React.useState<CardMenuAnchor | null>(null)
    const [sheet, setSheet] = React.useState<"info" | "metadata" | null>(null)
    const closeMenu = React.useCallback(() => setMenuAt(null), [])
    const pluginItems = usePluginActions("episodeGridItems", libraryEpisodeItems)
    const runPlugin = useRunPluginAction()

    // Nakama's and the media server's files are not this device's: no metadata, unmatching, locking or plugin items
    const ownFile = !episode._isNakamaEpisode && !isMediaServerEpisode(episode)

    const items = [
        // Sets the list progress to this episode, as the player's "Update progress" does
        ...(!isWatched && episode.progressNumber > 0 ? [{
            id: "watched", label: t("Mark as watched", "Als gesehen markieren"), icon: CircleCheck,
            onPress: () => !isUpdatingProgress && updateProgress({ episodeNumber: episode.progressNumber, mediaId: media.id, totalEpisodes: media.episodes || 0, malId: media.idMal || undefined },
                { onSuccess: () => {
                    toast.success(t("Marked as watched", "Als gesehen markiert"))
                    successFeedback()
                } }),
        }] : []),
        ...(episode.localFile ? [{ id: "info", label: t("File info", "Dateiinfo"), icon: Info, onPress: () => setSheet("info") }] : []),
        ...(ownFile ? [{ id: "metadata", label: t("Update metadata", "Metadaten ändern"), icon: PencilLine, onPress: () => setSheet("metadata") }] : []),
        ...(ownFile && episode.localFile ? [{ id: "unmatch", label: t("Unmatch", "Zuordnung lösen"), icon: Unlink,
            onPress: () => updateLocalFile(episode.localFile!, { mediaId: 0, locked: false, ignored: false }) }] : []),
        // the plugins' items for library episodes (PluginEpisodeGridItemMenuItems type "library")
        ...(ownFile ? pluginItems.map(item => ({ id: `plugin:${item.extensionId}:${item.id}`, label: item.label || "???", icon: Puzzle,
            onPress: () => runPlugin(item, { episode, type: "library" }) })) : []),
    ]

    return <>
        <EpisodeRow media={media} image={episode.episodeMetadata?.image} title={episode.displayTitle} episodeTitle={episode.episodeTitle}
            isWatched={episode.progressNumber > 0 && isWatched} isInvalid={episode.isInvalid} isFiller={episode.episodeMetadata?.isFiller}
            length={episode.episodeMetadata?.length} percentageComplete={percentageComplete} episodeNumber={episode.episodeNumber} watchedProgress={watchedProgress}
            mobileEntry={mobileEntry} onPress={onPlay ? () => onPlay(episode) : undefined}
            action={<>
                {ownFile && <IconAction icon={episode.localFile?.locked ? BadgeCheck : LockOpen} disabled={isPending}
                    label={episode.localFile?.locked ? t("Unlock file", "Datei entsperren") : t("Lock file", "Datei sperren")}
                    color={episode.localFile?.locked ? colors.smSuccess : colors.smWarning}
                    onPress={() => episode.localFile && updateLocalFile(episode.localFile, { locked: !episode.localFile.locked })} />}
                <IconAction icon={Ellipsis} label={t("Episode options", "Optionen der Folge")} onPress={setMenuAt} />
            </>} />
        {/* only while open: closed it renders nothing, but its window, inset and bar hooks ran in every row */}
        {!!menuAt && <CardMenu anchor={menuAt} title={episodeTitleText(t, episode.displayTitle)} items={items} onClose={closeMenu} />}
        {sheet === "info" && <EpisodeInfoDialog episode={episode} onClose={() => setSheet(null)} />}
        {sheet === "metadata" && <MetadataSheet episode={episode} onClose={() => setSheet(null)} />}
    </>
})

/** "File info": the file name and the episode's details, instead of the name under every title */
export function EpisodeInfoDialog({ episode, onClose }: { episode: Anime_Episode, onClose: () => void }) {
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

/** Episode number, AniDB episode and type of a local file */
function MetadataSheet({ episode, onClose }: { episode: Anime_Episode, onClose: () => void }) {
    const t = useTr()
    const { updateLocalFile, isPending } = useUpdateLocalFileData()
    const [number, setNumber] = React.useState(String(episode.fileMetadata?.episode ?? ""))
    const [anidb, setAnidb] = React.useState(episode.fileMetadata?.aniDBEpisode ?? "")
    const [type, setType] = React.useState<string>(episode.fileMetadata?.type ?? "main")
    const valid = number.trim() !== "" && Number(number) >= 0
    const save = () => episode.localFile && updateLocalFile(episode.localFile, {
        metadata: { ...episode.localFile.metadata, type: type as Anime_LocalFileType, episode: Number(number), aniDBEpisode: anidb.toUpperCase() },
    }, () => {
        onClose()
        toast.success(t("Metadata saved", "Metadaten gespeichert"))
    })
    const field = "min-h-12 rounded-surface-sm bg-sm-surface-raised px-4 font-sans text-base text-sm-text"
    return <Sheet title={episodeTitleText(t, episode.displayTitle)} description={episode.localFile?.name} open onOpenChange={open => !open && onClose()}
        footer={<Button wrapperClassName="flex-1" loading={isPending} disabled={!valid} onPress={save}>{t("Save", "Speichern")}</Button>}>
        <SheetGroup title={t("Episode number", "Folgennummer")} note={t("The episode number within this anime. For a movie, use 1.", "Die Nummer der Folge innerhalb dieses Anime. Bei einem Film ist sie 1.")}>
            <TextInput {...accentInput} value={number} onChangeText={v => setNumber(v.replace(/[^0-9]/g, ""))} keyboardType="number-pad" accessibilityLabel={t("Episode number", "Folgennummer")} className={field} />
        </SheetGroup>
        <SheetGroup title={t("AniDB episode", "AniDB-Folge")} note={t("Specials typically contain the letter S", "Specials enthalten meist den Buchstaben S")}>
            <TextInput {...accentInput} value={anidb} onChangeText={setAnidb} autoCapitalize="characters" accessibilityLabel={t("AniDB episode", "AniDB-Folge")} className={field} />
        </SheetGroup>
        <SheetGroup title={t("Type", "Typ")}>
            <RowGroup>
                {[["main", t("[episode] Main", "Hauptfolge")], ["special", "Special"], ["nc", t("NC/Other", "NC/Sonstiges")]].map(([value, label]) =>
                    <PickRow key={value} radio checked={type === value} label={label} onPress={() => setType(value)} />)}
            </RowGroup>
        </SheetGroup>
    </Sheet>
}

/**
 * The big Download of the local library (4.5.1, Nick: as Online streaming has one): the torrent search for the whole
 * season, where a batch is picked; the arrow of each row stays for one episode. Only with a torrent provider.
 */
function SeasonDownloadButton() {
    const colors = useThemeColors()
    const t = useTr()
    const { hasTorrentProvider } = useHasTorrentProvider()
    const setTorrentSearchEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    const openTorrentSearch = useSetAtom(__torrentSearch_selectionAtom)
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
function UndownloadedEpisodeList({ downloadInfo, media, watchedProgress, underHeading, rows = UNDOWNLOADED_MAX }: {
    downloadInfo: Anime_EntryDownloadInfo | undefined, media: AL_BaseAnime, watchedProgress?: number, underHeading?: boolean, rows?: number
}) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    const { hasTorrentProvider } = useHasTorrentProvider()
    const [info, setInfo] = React.useState<Anime_Episode | null>(null)
    const setTorrentSearchEpisode = useSetAtom(__torrentSearch_selectionEpisodeAtom)
    const openTorrentSearch = useSetAtom(__torrentSearch_selectionAtom)
    // episodes already saved (or on their way) on the phone are not offered again (web excludeEpisodes)
    const onPhone = useOfflineEpisodes(media.id)
    const episodes = downloadInfo?.episodesToDownload?.filter(ep => !onPhone.some(item => Number(item.episode) === ep.episodeNumber))
        .sort((a, b) => a.episodeNumber - b.episodeNumber)
    // R21a (n): a long list (Black Clover 170, not in the library) shows 10 from the next unwatched one, then "Show all" in place
    const [allShownFor, setAllShownFor] = React.useState<number | null>(null)
    const [chosenPage, setPage] = React.useState<number | null>(null)
    if (!episodes?.length) return null
    const windowed = episodeWindowBy(episodes, e => e.episodeNumber, watchedProgress ?? 0)
    const allShown = allShownFor === media.id || windowed.length === episodes.length
    const paginate = allShown && episodes.length >= PAGINATE_FROM
    const pages = paginate ? Math.ceil(episodes.length / PAGE) : 1
    const numbers = episodes.map(e => e.episodeNumber)
    const page = pageWithin(chosenPage ?? firstOpenPage(numbers, watchedProgress ?? 0, PAGE), pages)
    const pageEpisodes = !allShown ? windowed : paginate ? episodes.slice((page - 1) * PAGE, page * PAGE) : episodes
    const text = !hasTorrentProvider ? t("These episodes are not in your library:", "Diese Folgen sind nicht in deiner Bibliothek:")
        : downloadInfo?.rewatch ? t("You haven't downloaded these episodes:", "Diese Folgen hast du noch nicht heruntergeladen:")
            : t("You haven't watched or downloaded these episodes:", "Diese Folgen hast du weder gesehen noch heruntergeladen:")
    // under the "Not in your library" heading the same sentence again only repeats it
    const repeatsHeading = underHeading && !hasTorrentProvider
    return <View className="gap-4">
        {!repeatsHeading && <Text className="text-base">{text}</Text>}
        <View>
            {pageEpisodes.slice(0, Math.min(rows, UNDOWNLOADED_MAX)).map((ep, idx) => {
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
        {!allShown && <ShowAllEpisodes count={episodes.length} onPress={() => {
            setAllShownFor(media.id)
            setPage(null)
        }} />}
        {pages > 1 && <EpisodePages numbers={numbers} pages={pages} page={page} size={PAGE} onPick={setPage} />}
        {!!info && <EpisodeInfoDialog episode={info} onClose={() => setInfo(null)} />}
    </View>
}

/** "Aired on 10/23/2026" in the app language; a date a source writes in its own way is shown as it came (format throws on it) */
function airedOn(t: Translate, airDate: string) {
    const date = parseISO(airDate)
    const day = Number.isNaN(date.getTime()) ? airDate : formatDate(date, getAppLanguage(), "numeric")
    return t(`Aired on ${day}`, `Ausgestrahlt am ${day}`)
}

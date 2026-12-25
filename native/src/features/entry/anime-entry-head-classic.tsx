import { headProgressTotal } from "@/features/entry/logic/anime-head"
import type { AnilistAnimeDetails, AnimeEntry } from "@/api/types"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { formatAverageScore } from "@/lib/helpers/score"
import { Muted, Text } from "@/components/ui/text/text"
import { plural, useAppLanguage, useTr } from "@/lib/language/app-language"
import { userScoreColor } from "@/features/media/logic/media-card"
import { getImageUrl } from "@/lib/server/assets"
import { entryColumnGaps } from "@/lib/device/tablet-ui"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { AnilistMediaEntryButton } from "@/features/media/anilist-media-entry-sheet"
import { formatLabel, MEDIA_STATUS_LABELS } from "@/features/media/logic/media-labels"
import { listStatusLabel } from "@/features/discover/logic/discover-phone"
import { EntryFacts } from "@/features/entry/entry-facts"
import { airingPeriod } from "@/features/entry/logic/anime-meta"
import { useMdblistRatings } from "@/api/hooks/trackers.hooks"
import { mdblistRatingLine } from "@/features/settings/logic/settings-trackers"
import { type AnimeEntryView } from "@/features/entry/logic/anime-entry-view"
import { SubDubCounts } from "@/features/onlinestream/sub-dub-counts"
import { Image } from "expo-image"
import { useCoverFlightTarget } from "@/components/shared/cover-flight"
import { useImageFade } from "@/components/ui/core/image-fade"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Star from "lucide-react-native/icons/star"
import React from "react"
import { Pressable, useWindowDimensions, View } from "react-native"
import { useMyShows, useSaveMyShows } from "@/api/hooks/other-sources.hooks"
import { AboutAnime } from "@/features/entry/anime-entry-about"

/** The anime's facts under the title (entry-facts.tsx): its studios, ranking badges and genres */
const AnimeEntryFacts = React.memo(function AnimeEntryFacts({ media, details, detailsLoading, wide }: {
    media: NonNullable<AnimeEntry["media"]>
    details?: AnilistAnimeDetails
    detailsLoading: boolean
    wide: boolean
}) {
    const studios = React.useMemo(() => details?.studios?.nodes?.flatMap(s => s?.id && s.name ? [{ id: s.id, name: s.name }] : []) ?? [], [details?.studios])
    const genres = (media.genres?.length ? media.genres : details?.genres) ?? []
    return <EntryFacts kind="anime" studios={studios} rankings={details?.rankings} genres={genres} loading={detailsLoading && !details} wide={wide} />
})

/** Classic's header: identity, progress with Edit, the jump to the episodes, About, the actions */
export function EntryHeader({ entry, details, detailsLoading, wide, tablet, foreign, onEpisodes, actions, after, topRow, aboutOpen, onAbout, onEdit }: {
    entry: AnimeEntry
    /** Classic's phone head starts with Back and More (it had neither Back nor a place for More) */
    topRow?: React.ReactNode
    /** New's (anime-entry-head.tsx); Classic shows its sources as the tabs and its About below */
    view?: AnimeEntryView
    sources?: unknown
    onPickView?: unknown
    aboutMore?: React.ReactNode
    /** kept by the page: turning the tablet builds the head anew, the open text and the edit sheet stay */
    aboutOpen: boolean
    onAbout: () => void
    onEdit: () => void
    /** a title of TVmaze: its source instead of the AniList progress, About open */
    foreign: boolean
    details?: AnilistAnimeDetails
    detailsLoading: boolean
    wide: boolean
    tablet: boolean
    onEpisodes?: () => void
    actions: React.ReactNode
    after: React.ReactNode
}) {
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    const t = useTr()
    const { width } = useWindowDimensions()
    const media = entry.media!
    const listData = entry.listData
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || "Anime"
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    const coverWidth = wide ? (width >= 1400 ? 208 : 176) : tablet ? 136 : 88
    const progressTotal = headProgressTotal(media.episodes, media.nextAiringEpisode?.episode, listData?.progress ?? 0)
    const status = media.status && MEDIA_STATUS_LABELS[media.status] ? t(...MEDIA_STATUS_LABELS[media.status]) : media.status
    // the tapped cover flies into this one (cover-flight.tsx); hidden until it lands
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden } = useCoverFlightTarget(media.id, cover ? getImageUrl(cover) : undefined)
    const fade = useImageFade()

    // wide: the parts carry their own gaps; the phone and a narrow tablet keep the header's 1rem gap
    const gaps = wide ? entryColumnGaps("anime") : null
    // the AniList average as New shows it, ★ x.x out of 10
    const average = formatAverageScore(media.meanScore, t("en", "de") === "de")
    return <View className={gaps ? undefined : "gap-4"}>
        {topRow}
        <View className={cn(wide ? "items-start gap-4" : "flex-row flex-wrap items-end gap-4")}>
            {/* The cover loads at once and first, not lazily (entry-cover-transition.ts: the flight waited for a lazy one) */}
            <View ref={coverRef} collapsable={false} style={{ width: coverWidth, aspectRatio: tablet ? 23 / 33 : 88 / 124, elevation: 10, shadowColor: "#000", shadowOpacity: 0.8, shadowRadius: 14, shadowOffset: { width: 0, height: 12 } }}
                className="items-center justify-center overflow-hidden rounded-surface-sm border border-white/5 bg-sm-surface-control">
                {cover ? <Image source={getImageUrl(cover)} cachePolicy="memory-disk" recyclingKey={getImageUrl(cover)} priority="high" contentFit="cover" style={{ position: "absolute", inset: 0, opacity: coverHidden ? 0 : 1 }}
                    onLoad={onCoverLoad} transition={coverHidden ? null : fade} accessibilityLabel={title} accessibilityIgnoresInvertColors />
                    : <Text accessibilityLabel={t("No cover", "Kein Cover")} className="text-sm-text-subtle">◇</Text>}
            </View>
            <View className={cn("min-w-0", !wide && "min-w-[160px] flex-1")}>
                <Text accessibilityRole="header" numberOfLines={4} className={cn("font-bold text-sm-text", tablet ? "text-[28px] leading-[35px] tracking-[-0.56px]" : "text-[22px] leading-[28px] tracking-[-0.44px]")}>{title}</Text>
                <Muted className="mt-1.5">{[media.format === "MOVIE" && formatLabel(t, media.format), airingPeriod(t, media), status, foreign && "TVmaze"].filter(Boolean).join(" ·\u00a0")}</Muted>
                {!!average && <View className="mt-2 flex-row">
                    <View accessibilityLabel={t(`Average score ${average}`, `Durchschnittswertung ${average}`)}
                        className="h-7 flex-row items-center gap-1 rounded-full bg-sm-surface-raised px-2.5">
                        <Star size={13} color={colors.smAccent} fill={colors.smAccent} />
                        <Text className="text-[13px] font-semibold text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>{average}</Text>
                    </View>
                </View>}
                <MdblistRatingLine mediaId={media.id} />
                {/* episodes with subtitles and dubbed at the chosen online provider */}
                {!foreign && <SubDubCounts mediaId={media.id} />}
            </View>
        </View>

        {!foreign && <AnimeEntryFacts media={media} details={details} detailsLoading={detailsLoading} wide={wide} />}

        {!foreign && <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 border-y border-sm-line py-3" style={gaps ? { marginTop: gaps.progress } : undefined}>
            <View className="min-w-0 flex-1">
                <Text className="text-[11px] leading-6 font-semibold uppercase tracking-[0.88px] text-sm-text-subtle">{t("Your progress", "Dein Fortschritt")}</Text>
                <View className="h-8 flex-row items-center gap-2">
                    {!!listData?.score && <View className="flex-row items-center gap-1 rounded-full px-2 py-0.5" style={{ backgroundColor: userScoreColor(listData.score) }}>
                        <Star size={14} color="#fff" fill={listData.score >= 90 ? "#fff" : "transparent"} />
                        <Text className="text-base font-bold text-white">{listData.score / 10}</Text>
                    </View>}
                    <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white")}>
                        {listData?.progress ?? 0}
                        <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white", (!listData?.progress || listData.progress !== progressTotal) && (light ? "text-sm-text-muted" : "text-white/60"))}>{progressTotal ? `/${progressTotal}` : ""}</Text>
                    </Text>
                </View>
            </View>
            <AnilistMediaEntryButton media={media} listData={listData} type="anime" onEdit={onEdit} />
            {!!listData?.status && <Muted className="w-full">{listStatusLabel(t, "anime", listData.status)}{listData.repeat ? ` · ${plural(t, listData.repeat, ["1 rewatch", "{0} rewatches"], ["1 Wiederholung", "{0} Wiederholungen"])}` : ""}</Muted>}
        </View>}
        {foreign && <OwnShowBar mediaId={media.id} progress={listData?.progress ?? 0} total={media.episodes ?? undefined} marginTop={gaps?.progress} />}

        {/* the upright tablet too: as wide as the progress, About and the actions around it */}
        {!!onEpisodes && <Pressable accessibilityRole="button" onPress={onEpisodes}
            className={cn("min-h-12 flex-row items-center justify-center gap-2 rounded-full bg-brand-500 px-5 py-3 active:bg-brand-600")}>
            <Text className="text-[15px] font-semibold text-white">{t("Episodes & playback", "Folgen & Wiedergabe")}</Text>
            <Text className="text-[15px] font-semibold text-white">↓</Text>
        </Pressable>}

        <View className="border-b border-sm-line" style={gaps ? { marginTop: gaps.about } : undefined}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: aboutOpen }} onPress={() => onAbout()}
                className="min-h-12 flex-row items-center gap-1.5 py-3 active:opacity-70">
                {aboutOpen ? <ChevronDown size={16} color={colors.smTextSubtle} /> : <ChevronRight size={16} color={colors.smTextSubtle} />}
                <Text className="text-[15px] font-semibold">{t("About this anime", "Über diesen Anime")}</Text>
            </Pressable>
            {aboutOpen && <AboutAnime entry={entry} title={title} details={foreign ? undefined : details} />}
        </View>

        {gaps ? <View style={{ marginTop: gaps.actions }}>{actions}</View> : actions}
        {gaps ? <View className="gap-4 pt-4">{after}</View> : after}
    </View>
}

/** A title of TVmaze (negative id): its progress kept on the device and the button of "My shows" (core/tvmaze/own-shows.ts) */
function OwnShowBar({ mediaId, progress, total, marginTop }: { mediaId: number, progress: number, total?: number, marginTop?: number }) {
    const light = usePalette().mode === "light"
    const t = useTr()
    const { data: shows } = useMyShows()
    const { mutate, isPending } = useSaveMyShows()
    const listed = !!shows?.some(show => show.id === mediaId)
    const next = progress + 1
    return <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 border-y border-sm-line py-3" style={marginTop !== undefined ? { marginTop } : undefined}>
        <View className="min-w-0 flex-1">
            <Text className="text-[11px] leading-6 font-semibold uppercase tracking-[0.88px] text-sm-text-subtle">{t("Your progress", "Dein Fortschritt")}</Text>
            <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white")}>
                {progress}
                <Text className={cn("text-xl font-bold", light ? "text-sm-text" : "text-white", progress !== total && (light ? "text-sm-text-muted" : "text-white/60"))}>{total ? `/${total}` : ""}</Text>
            </Text>
            {progress > 0 && (!total || next <= total) && <Muted>{t(`Continue with episode ${next}`, `Weiter mit Folge ${next}`)}</Muted>}
        </View>
        <Button intent={listed ? "secondary" : "primary"} loading={isPending} onPress={() => mutate({ mediaId, listed: !listed })}>
            {listed ? t("Remove from My shows", "Aus „Meine Serien“ entfernen") : t("Add to My shows", "Zu „Meine Serien“ hinzufügen")}
        </Button>
    </View>
}

/** MDBList's ratings under the title, quiet; nothing without a key or a known rating */
function MdblistRatingLine({ mediaId }: { mediaId: number }) {
    const language = useAppLanguage()
    const { data } = useMdblistRatings(mediaId)
    const line = mdblistRatingLine(data?.ratings ?? [], language)
    if (!line) return null
    return <Muted className="mt-1">{line}</Muted>
}

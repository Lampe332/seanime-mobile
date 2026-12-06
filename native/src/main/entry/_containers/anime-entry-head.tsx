import type { AL_AnimeDetailsById_Media, Anime_Entry } from "@/api/generated/types"
import { useCoverFlightTarget } from "@/components/shared/cover-flight"
import { useImageFade } from "@/components/ui/core/image-fade"
import { cn } from "@/components/ui/core/styling"
import { Sheet } from "@/components/ui/sheet/sheet"
import type { TabItem } from "@/components/ui/tabs/tabs"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { getImageUrl } from "@/lib/server/assets"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { glowGround } from "@/lib/theme/palette"
import { usePart } from "@/lib/theme/use-ui-settings"
import { AnilistMediaEntryButton, AnilistMediaEntrySheet } from "@/main/_features/media/_containers/anilist-media-entry-sheet"
import { FORMAT_LABELS, MEDIA_STATUS_LABELS, plainDescription } from "@/main/_features/media/_lib/media-labels"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { listStatusLabel } from "@/main/discover/_lib/discover-phone"
import { hexToRgb, scoreRankParts } from "@/main/entry/_lib/anime-head"
import { airingPeriod, rankingBadges } from "@/main/entry/_lib/anime-meta"
import type { AnimeEntryView } from "@/main/entry/_lib/anime-entry-view"
import { useHandleEpisodeSection } from "@/main/entry/_lib/handle-episode-section"
import { useHandlePlayMedia } from "@/main/entry/_lib/handle-play-media"
import { Image } from "expo-image"
import { isTallHero } from "@/lib/helpers/media-images"
import Check from "lucide-react-native/icons/check"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Play from "lucide-react-native/icons/play"
import Star from "lucide-react-native/icons/star"
import React from "react"
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated"

type Media = NonNullable<Anime_Entry["media"]>

/** The banner's colour: the cover's own (part "cover-color" New) or else the accent, as "r,g,b" */
function useBannerTint(media: Media) {
    const palette = usePalette()
    const coverColor = usePart("cover-color") === "new"
    const accent = palette.ramp[500].join(",")
    return {
        tint: (coverColor && hexToRgb(media.coverImage?.color)) || accent,
        ground: glowGround(0, palette).join(","),
        light: palette.mode === "light",
    }
}

/**
 * New: the anime's banner (AniList banner, else its cover blurred) washed in the cover's colour and fading into the page.
 * The wide tablet lays it across both columns behind the page; the phone and the upright tablet scroll it with the head.
 * `follow` (wide): the right column's own scroll offset; the banner rides up with it, so the characters below never pass over its
 * light part. The page's own value, not the player's global boxScroll: that one could be stale when the page showed again (11a).
 */
export function AnimeEntryBanner({ media, height, style, follow }: { media: Media, height: number, style?: object, follow?: SharedValue<number> }) {
    const { tint, ground } = useBannerTint(media)
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    // R6c: the phone's head is tall, so the sharp extraLarge cover (its upper part) instead of the flat banner blown up;
    // the wide page keeps the banner, and only without one the cover blurred as a backdrop
    const tall = isTallHero({ width: useWindowDimensions().width, height }) && !!cover
    const banner = tall ? null : media.bannerImage
    const source = tall ? cover : banner || cover
    // Kritik 10/11: no veil and no colour wash over the picture; it stays clear to the middle, then fades softly into the page
    const wash = `linear-gradient(180deg, rgba(${ground},0) 0%, rgba(${ground},0) 48%, rgba(${ground},0.45) 64%, rgba(${ground},0.82) 80%, rgba(${ground},1) 100%)`
    const followStyle = useAnimatedStyle(() => follow
        ? { transform: [{ translateY: -Math.min(Math.max(follow.value, 0), height) }] }
        : { transform: [] })
    return (
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, height, overflow: "hidden" }, style, followStyle]}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgb(${tint})` }]} />
            {!!source && <Image source={getImageUrl(source)} cachePolicy="memory-disk" contentFit="cover" blurRadius={tall || banner ? 0 : 28}
                contentPosition={tall ? "top" : "center"}
                accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} />}
            <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: wash }]} />
        </Animated.View>
    )
}

export function NewEntryHeader({ entry, details, wide, tablet, view, sources, onPickView, onEpisodes, actions, after, aboutMore }: {
    entry: Anime_Entry
    details?: AL_AnimeDetailsById_Media
    wide: boolean
    tablet: boolean
    view: AnimeEntryView
    /** the page's sources (its view tabs): the source row under the primary button picks one in a sheet */
    sources: TabItem[]
    onPickView: (view: AnimeEntryView) => void
    onEpisodes?: () => void
    /** Classic's (anime-entry-page.tsx EntryHeader) */
    detailsLoading?: boolean
    foreign?: boolean
    actions: React.ReactNode
    after: React.ReactNode
    /** alternative titles, credits and links, shown with the full synopsis */
    aboutMore: React.ReactNode
}) {
    const t = useTr()
    const colors = useThemeColors()
    const { width } = useWindowDimensions()
    const media = entry.media!
    const listData = entry.listData
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || "Anime"
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    const coverWidth = wide ? (width >= 1400 ? 176 : 152) : tablet ? 144 : 112
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden } = useCoverFlightTarget(media.id, cover ? getImageUrl(cover) : undefined)
    const fade = useImageFade()
    const [synopsisOpen, setSynopsisOpen] = React.useState(false)
    const [sourceOpen, setSourceOpen] = React.useState(false)
    const [editOpen, setEditOpen] = React.useState(false)

    // the primary button plays the next library episode (the episode list's own play); elsewhere it leads to the episodes
    const { episodesToWatch } = useHandleEpisodeSection({ entry })
    const { playMediaFile } = useHandlePlayMedia()
    const next = view === "library" && IN_APP_PLAYER_READY && !entry._isNakamaEntry ? episodesToWatch[0] : undefined

    const status = media.status && MEDIA_STATUS_LABELS[media.status] ? t(...MEDIA_STATUS_LABELS[media.status]) : media.status
    const format = media.format && FORMAT_LABELS[media.format] ? t(...FORMAT_LABELS[media.format]) : media.format
    const meta = [format, airingPeriod(t, media), status].filter(Boolean).join(" · ")
    const total = media.episodes
    const progress = listData?.progress ?? 0
    const scoreRank = scoreRankParts(media.meanScore, rankingBadges(details?.rankings))
    const genres = (media.genres?.length ? media.genres : details?.genres) ?? []
    const synopsis = plainDescription(media.description) || t("No description available.", "Keine Beschreibung verfügbar.")
    const source = sources.find(s => s.value === view)

    return <View className="gap-5">
        <View className={wide ? "gap-4" : "flex-row items-end gap-4"}>
            <View ref={coverRef} collapsable={false} style={{ width: coverWidth, aspectRatio: 23 / 33, elevation: 12, shadowColor: "#000", shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 10 } }}
                className="items-center justify-center overflow-hidden rounded-surface-sm bg-sm-surface-control">
                {cover ? <Image source={getImageUrl(cover)} cachePolicy="memory-disk" recyclingKey={getImageUrl(cover)} priority="high" contentFit="cover" style={{ position: "absolute", inset: 0, opacity: coverHidden ? 0 : 1 }}
                    onLoad={onCoverLoad} transition={coverHidden ? null : fade} accessibilityLabel={title} accessibilityIgnoresInvertColors />
                    : <Text accessibilityLabel={t("No cover", "Kein Cover")} className="text-sm-text-subtle">◇</Text>}
            </View>
            <View className={cn("min-w-0", !wide && "flex-1")}>
                <Text accessibilityRole="header" numberOfLines={3} className={cn("font-bold text-sm-text", tablet ? "text-[30px] leading-[36px] tracking-[-0.6px]" : "text-[24px] leading-[30px] tracking-[-0.48px]")}>{title}</Text>
                {!!meta && <Muted className="mt-1.5">{meta}</Muted>}
            </View>
        </View>

        <View className="gap-1">
            <Pressable accessibilityRole="button" onPress={next ? () => playMediaFile({ path: next.localFile?.path ?? "", mediaId: entry.mediaId, episode: next }) : onEpisodes}
                className="min-h-[52px] flex-row items-center justify-center gap-2 rounded-full bg-brand-500 px-5 active:bg-brand-600">
                {next ? <Play size={18} color="#fff" fill="#fff" /> : null}
                <Text className="text-[16px] font-semibold text-white">{next
                    ? (progress > 0 ? t(`Continue with episode ${next.episodeNumber}`, `Weiter mit Folge ${next.episodeNumber}`) : t(`Play episode ${next.episodeNumber}`, `Folge ${next.episodeNumber} abspielen`))
                    : t("Episodes & playback", "Folgen & Wiedergabe")}</Text>
            </Pressable>
            {!!source && <Pressable accessibilityRole="button" accessibilityLabel={t(`Source: ${source.label}. Change`, `Quelle: ${source.label}. Ändern`)}
                disabled={sources.length < 2} onPress={() => setSourceOpen(true)}
                className="min-h-12 flex-row items-center justify-center gap-1.5 rounded-full px-4 active:bg-sm-surface-control">
                <Muted>{t("Source", "Quelle")}</Muted>
                <Text className="text-[15px] font-semibold text-sm-text">{source.label}</Text>
                {sources.length > 1 && <ChevronDown size={16} color={colors.smTextMuted} />}
            </Pressable>}
        </View>

        {/* not on the list: the list's own Add (it adds as Planning, as Classic's button does) */}
        {!listData?.status && <View className="min-h-14 flex-row items-center gap-3 rounded-surface-sm bg-sm-surface-control/60 py-1 pl-4 pr-1">
            <Text className="flex-1 text-[15px] text-sm-text-muted">{t("Not on your list", "Nicht auf deiner Liste")}</Text>
            <AnilistMediaEntryButton media={media} listData={listData} type="anime" />
        </View>}
        {!!listData?.status && <Pressable accessibilityRole="button" accessibilityHint={t("Edit your list entry", "Listeneintrag bearbeiten")} onPress={() => setEditOpen(true)}
            className="min-h-14 flex-row items-center gap-3 rounded-surface-sm bg-sm-surface-control/60 px-4 py-2.5 active:bg-sm-surface-control">
            <View className="min-w-0 flex-1 gap-1.5">
                <Text className="text-[15px] text-sm-text" numberOfLines={1}>
                    <Text className="font-bold text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>{progress}/{total || "–"}</Text>
                    <Text className="text-sm-text-muted">{`  ${listStatusLabel(t, "anime", listData.status)}`}</Text>
                    {!!listData.score && <Text className="text-sm-text-muted">{`  ★ ${listData.score / 10}`}</Text>}
                </Text>
                {!!total && <View className="h-1 overflow-hidden rounded-full bg-sm-line">
                    <View className="h-1 rounded-full bg-sm-text-muted" style={{ width: `${Math.min(100, Math.round(progress / total * 100))}%` }} />
                </View>}
            </View>
            <Muted>{t("Edit", "Bearbeiten")}</Muted>
            <ChevronRight size={16} color={colors.smTextSubtle} />
        </Pressable>}

        {(scoreRank.length > 0 || genres.length > 0) && <View className="gap-1">
            {scoreRank.length > 0 && <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
                {scoreRank.map(p => <View key={p.kind} className="flex-row items-center gap-1">
                    {p.kind === "score" && <Star size={14} color={colors.smText} fill={colors.smText} />}
                    <Text className="text-[15px] font-semibold text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>{p.value}</Text>
                    {p.kind !== "score" && <Muted>{p.kind === "RATED" ? t("Highest rated", "Bestbewertet") : t("Popular", "Beliebt")}</Muted>}
                </View>)}
            </View>}
            {genres.length > 0 && <Muted numberOfLines={2}>{genres.join(", ")}</Muted>}
        </View>}

        <Pressable accessibilityRole="button" accessibilityState={{ expanded: synopsisOpen }} onPress={() => setSynopsisOpen(v => !v)} className="gap-1">
            <Text className="text-[15px] leading-[22px] text-sm-text-muted" numberOfLines={synopsisOpen ? undefined : 3}>{synopsis}</Text>
            <Text className="min-h-8 text-[14px] font-semibold text-sm-text">{synopsisOpen ? t("Less", "Weniger") : t("More", "Mehr")}</Text>
        </Pressable>
        {synopsisOpen && aboutMore}

        {actions}
        <View className="gap-4">{after}</View>

        <Sheet open={sourceOpen} onOpenChange={setSourceOpen} title={t("Play from", "Abspielen über")} compact={tablet}>
            <View className="gap-1">
                {sources.map(s => <Pressable key={s.value} accessibilityRole="radio" accessibilityState={{ checked: s.value === view }}
                    onPress={() => { onPickView(s.value as AnimeEntryView); setSourceOpen(false) }}
                    className="min-h-12 flex-row items-center gap-3 rounded-surface-sm px-3 active:bg-sm-surface-control">
                    <Text className={cn("flex-1 text-[16px]", s.value === view ? "font-semibold text-sm-text" : "text-sm-text-muted")}>{s.label}</Text>
                    {s.value === view && <Check size={18} color={colors.smText} />}
                </Pressable>)}
            </View>
        </Sheet>
        {editOpen && !!listData && <AnilistMediaEntrySheet media={media} listData={listData} type="anime" open={editOpen} onOpenChange={setEditOpen} />}
    </View>
}

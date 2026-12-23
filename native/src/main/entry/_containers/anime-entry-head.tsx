import type { AL_AnimeDetailsById_Media, Anime_Entry } from "@/api/generated/types"
import { useCoverFlightTarget } from "@/components/shared/cover-flight"
import { useImageFade } from "@/components/ui/core/image-fade"
import { cn } from "@/components/ui/core/styling"
import { RoundButton } from "@/components/shared/floating-head"
import { ChipRow } from "@/components/shared/phone-cards"
import type { TabItem } from "@/components/ui/tabs/tabs"
import { Muted, Text } from "@/components/ui/text/text"
import { useAppLanguage, useTr } from "@/lib/app-language"
import { dateFnsLocale } from "@/lib/i18n/format"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { glowGround } from "@/lib/theme/palette"
import { usePart } from "@/lib/theme/use-ui-settings"
import { AnilistMediaEntryButton } from "@/main/_features/media/_containers/anilist-media-entry-sheet"
import { FORMAT_LABELS, MEDIA_STATUS_LABELS, plainDescription } from "@/main/_features/media/_lib/media-labels"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { genreLabel, listStatusLabel } from "@/main/discover/_lib/discover-phone"
import { headProgressTotal, hexToRgb, primaryAction, scoreRankParts } from "@/main/entry/_lib/anime-head"
import { usePlaySavedEpisode } from "@/main/android-downloads/_lib/offline-start"
import { playRequestAtom } from "@/main/entry/_lib/play-request"
import { airingYears, rankingBadges, rankingLabel } from "@/main/entry/_lib/anime-meta"
import { SubDubCounts } from "@/main/onlinestream/_components/sub-dub-counts"
import type { AnimeEntryView } from "@/main/entry/_lib/anime-entry-view"
import { useHandleEpisodeSection } from "@/main/entry/_lib/handle-episode-section"
import { useHandlePlayMedia } from "@/main/entry/_lib/handle-play-media"
import { formatAiringDistance } from "@/lib/helpers/date"
import { Image } from "expo-image"
import { useSetAtom } from "jotai"
import { isTallHero } from "@/lib/helpers/media-images"
import ChevronDown from "lucide-react-native/icons/chevron-down"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Clapperboard from "lucide-react-native/icons/clapperboard"
import Heart from "lucide-react-native/icons/heart"
import Pencil from "lucide-react-native/icons/pencil"
import Play from "lucide-react-native/icons/play"
import Star from "lucide-react-native/icons/star"
import React from "react"
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native"
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated"
import { ENTRY_COLUMN_VEIL, footScrim } from "@/main/_features/home/home-hero-model"

type Media = NonNullable<Anime_Entry["media"]>
/** R18 (V4): Classic's phone head row (the manga page uses it too), Back on the left and the page's More on the right, in More's round buttons */
export function ClassicTopRow({ onBack, more }: { onBack: () => void, more?: React.ReactNode }) {
    const colors = useThemeColors()
    const t = useTr()
    return <View className="-mt-2 flex-row items-center justify-between">
        <Pressable accessibilityRole="button" accessibilityLabel={t("Back", "Zurück")} onPress={onBack}
            className="h-12 w-12 items-center justify-center rounded-full bg-sm-surface-raised active:bg-sm-accent-soft">
            <ChevronLeft size={24} color={colors.smText} />
        </Pressable>
        {more}
    </View>
}

/** the banner needs only the pictures (the manga page uses it too, R16) */
type BannerMedia = { bannerImage?: string | null, coverImage?: { color?: string | null, extraLarge?: string | null, large?: string | null } | null }

/** The banner's colour: the cover's own (part "cover-color" New) or else the accent, as "r,g,b" */
function useBannerTint(media: BannerMedia) {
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
export function AnimeEntryBanner({ media, height, style, follow }: { media: BannerMedia, height: number, style?: object, follow?: SharedValue<number> }) {
    const { tint, ground } = useBannerTint(media)
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    // R6c: the phone's head is tall, so the sharp extraLarge cover (its upper part) instead of the flat banner blown up;
    // the wide page keeps the banner, and only without one the cover blurred as a backdrop
    const tall = isTallHero({ width: useWindowDimensions().width, height }) && !!cover
    const banner = tall ? null : media.bannerImage
    const source = tall ? cover : banner || cover
    // Kritik 10/11: no veil and no colour wash over the picture; it stays clear to the middle, then fades softly into the page
    // Stresstest 4: the phone's and upright tablet's head stands at the banner's foot: the hero's dp scrim gives title and meta
    // 4.5:1 in both modes; the wide banner keeps its wash (its right column has the veil below)
    const wash = follow ? `linear-gradient(180deg, rgba(${ground},0) 0%, rgba(${ground},0) 48%, rgba(${ground},0.45) 64%, rgba(${ground},0.82) 80%, rgba(${ground},1) 100%)`
        : footScrim(ground.split(",").map(Number), height)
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

/** VT1: the same veil on the anime page, beside the banner instead of in the scrolled column, so it neither ends in hard edges nor scrolls off alone */
export function AnimeEntryBannerVeil({ height, left, edge, ramp = 0, follow }: {
    height: number
    /** where the left column ends; 0 where words of both columns stand on the banner (manga) */
    left: number
    /** the gap between the columns, over which the veil comes in, so it shows no edge */
    edge: number
    /** V3-9: how far (dp) the veil already comes in over the left column; without a banner the blurred cover is so even that
     * the gap alone showed as a vertical line */
    ramp?: number
    follow: SharedValue<number>
}) {
    const ground = glowGround(0, usePalette()).join(",")
    const veil = `linear-gradient(180deg, rgba(${ground},${ENTRY_COLUMN_VEIL}) 0%, rgba(${ground},${ENTRY_COLUMN_VEIL}) 55%, rgba(${ground},1) 100%)`
    // the long way eased at both ends, the gap alone straight
    const side = (ramp ? [0, 0.1, 0.35, 0.65, 0.9, 1] : [0, 1]).map((part, i, all) => `rgba(${ground},${(ENTRY_COLUMN_VEIL * part).toFixed(3)}) ${i * 100 / (all.length - 1)}%`).join(", ")
    // it rides up with the banner, which lies behind both columns (AnimeEntryBanner)
    const followStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.min(Math.max(follow.value, 0), height) }] }))
    return <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: left - ramp, right: 0, height, flexDirection: "row" }, followStyle]}>
        <View style={{ width: edge + ramp, experimental_backgroundImage: `linear-gradient(90deg, ${side})` }} />
        <View style={{ flex: 1, experimental_backgroundImage: veil }} />
    </Animated.View>
}

/** where "Continue" plays from the library view, in this order */
const STREAM_VIEWS = ["onlinestream", "torrentstream", "debridstream"] as const

export function NewEntryHeader({ entry, details, wide, tablet, view, sources, onPickView, onEpisodes, actions, after, aboutMore, aboutOpen, onAbout, onEdit }: {
    entry: Anime_Entry
    details?: AL_AnimeDetailsById_Media
    wide: boolean
    tablet: boolean
    view: AnimeEntryView
    /** the page's sources: r10a picks them only in the view switch (once on the page), so New no longer repeats them here */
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
    /** kept by the page: turning the tablet builds the head anew, the open text and the edit sheet stay */
    aboutOpen: boolean
    /** closing it says where the text starts in the window */
    onAbout: (textTop?: number) => void
    onEdit: () => void
}) {
    const aboutRef = React.useRef<React.ComponentRef<typeof View>>(null)
    const language = useAppLanguage()
    const t = useTr()
    const colors = useThemeColors()
    const router = useRouter()
    const { width } = useWindowDimensions()
    const media = entry.media!
    const listData = entry.listData
    const title = media.title?.userPreferred || media.title?.romaji || media.title?.english || "Anime"
    const cover = media.coverImage?.extraLarge || media.coverImage?.large
    const coverWidth = wide ? (width >= 1400 ? 176 : 152) : tablet ? 144 : 104
    const { coverRef, onLoad: onCoverLoad, hidden: coverHidden } = useCoverFlightTarget(media.id, cover ? getImageUrl(cover) : undefined)
    const fade = useImageFade()
    const [actionsShown, setActionsShown] = React.useState(false)

    // the primary button plays the next episode: the library's file (the episode list's own play) or, through its source's
    // view, the stream (play-request.ts); without one it glides to the episodes (anime-head.ts primaryAction)
    const { episodesToWatch } = useHandleEpisodeSection({ entry })
    const { playMediaFile } = useHandlePlayMedia()
    const setPlayRequest = useSetAtom(playRequestAtom)
    const playSaved = usePlaySavedEpisode()

    const status = media.status && MEDIA_STATUS_LABELS[media.status] ? t(...MEDIA_STATUS_LABELS[media.status]) : media.status
    const format = media.format && FORMAT_LABELS[media.format] ? t(...FORMAT_LABELS[media.format]) : media.format
    // r10a: one meta line as on a TV app's show page, the period in years
    const meta = [format, airingYears(t, media), status].filter(Boolean).join(" · ")
    const total = media.episodes
    const progress = listData?.progress ?? 0
    const shownTotal = headProgressTotal(total, media.nextAiringEpisode?.episode, progress)
    const libraryNext = view === "library" && IN_APP_PLAYER_READY && !entry._isNakamaEntry
        ? episodesToWatch.find(e => e.progressNumber > progress) ?? episodesToWatch[0] : undefined
    const streamView = view !== "library" ? view : STREAM_VIEWS.find(v => sources.some(s => s.value === v))
    const airing = media.nextAiringEpisode
    const primary = primaryAction({ fileProgress: libraryNext?.progressNumber ?? null, progress, total, airingEpisode: airing?.episode ?? null,
        canStream: IN_APP_PLAYER_READY && !!streamView })
    const next = primary.kind === "library" ? libraryNext : undefined
    // r10c: Classic's facts (EntryFacts: studios, ranking badges, genres; the same links) plus the mean score, in one row
    // that scrolls sideways with a soft edge instead of a block of wrapped chips
    const badges = rankingBadges(details?.rankings)
    const score = scoreRankParts(media.meanScore, [], t("en", "de") === "de").find(p => p.kind === "score")?.value
    const genres = (media.genres?.length ? media.genres : details?.genres) ?? []
    const studios = details?.studios?.nodes?.flatMap(s => s?.id && s.name ? [{ id: s.id, name: s.name }] : []) ?? []
    const factChips = [
        ...studios.map(s => ({ value: `studio:${s.id}`, label: s.name, hint: t(`Studio ${s.name}, show its anime`, `Studio ${s.name}, Anime anzeigen`),
            icon: <Clapperboard size={15} color={colors.smTextMuted} />, trailing: <ChevronRight size={15} color={colors.smTextSubtle} /> })),
        ...(score ? [{ value: "score", label: score, inert: true, hint: t(`Average score ${score}`, `Durchschnittswertung ${score}`),
            icon: <Star size={14} color={colors.smAccent} fill={colors.smAccent} /> }] : []),
        ...badges.map(b => ({ value: `rank:${b.type}`, label: rankingLabel(t, b), inert: true,
            icon: b.type === "POPULAR" ? <Heart size={14} color={colors.smTextMuted} /> : <Star size={14} color={colors.smTextMuted} /> })),
        ...genres.map(g => {
            const label = genreLabel(t, g)
            return { value: `genre:${g}`, label, hint: t(`Search genre ${label}`, `Genre ${label} suchen`) }
        }),
    ]
    const openFact = (value: string) => {
        if (value.startsWith("studio:")) {
            const studio = studios.find(s => `studio:${s.id}` === value)
            if (studio) router.push(`/studio?id=${studio.id}&name=${encodeURIComponent(studio.name)}`)
        } else if (value.startsWith("genre:")) {
            router.push(`/search?genre=${encodeURIComponent(value.slice(6))}&at=${Date.now()}`)
        }
    }
    const synopsis = plainDescription(media.description) || t("No description available.", "Keine Beschreibung verfügbar.")
    const primaryLabel = next
        ? (primary.kind === "library" && primary.continues ? t(`Continue with episode ${next.episodeNumber}`, `Weiter mit Folge ${next.episodeNumber}`) : t(`Play episode ${next.episodeNumber}`, `Folge ${next.episodeNumber} abspielen`))
        : primary.kind === "stream" ? t(`Continue with episode ${primary.number}`, `Weiter mit Folge ${primary.number}`)
        : primary.kind === "wait" ? (airing?.airingAt && airing.episode === primary.number
            ? ((when: string) => t(`Episode ${primary.number} airs ${when}`, `Folge ${primary.number} erscheint ${when}`))(
                formatAiringDistance(new Date(airing.airingAt * 1000), dateFnsLocale(language)))
            : t(`Episode ${primary.number} isn't out yet`, `Folge ${primary.number} ist noch nicht erschienen`))
        : t("Episodes & playback", "Folgen & Wiedergabe")
    const plays = !!next || primary.kind === "stream"
    const onPrimary = () => {
        if (next) playMediaFile({ path: next.localFile?.path ?? "", mediaId: entry.mediaId, episode: next })
        // without a network the saved file, no stream could start
        else if (primary.kind === "stream" && playSaved(entry.mediaId, primary.number, { onlyOffline: true })) return
        else if (primary.kind === "stream" && streamView) {
            if (streamView !== view) onPickView(streamView)
            setPlayRequest({ mediaId: entry.mediaId, episode: primary.number, view: streamView })
            onEpisodes?.()
        } else onEpisodes?.()
    }

    return <View>
        <View className="gap-4">
        <View className={wide ? "gap-4" : "flex-row items-end gap-4"}>
            <View ref={coverRef} collapsable={false} style={{ width: coverWidth, aspectRatio: 23 / 33, elevation: 12, shadowColor: "#000", shadowOpacity: 0.6, shadowRadius: 16, shadowOffset: { width: 0, height: 10 } }}
                className="items-center justify-center overflow-hidden rounded-surface-sm bg-sm-surface-control">
                {cover ? <Image source={getImageUrl(cover)} cachePolicy="memory-disk" recyclingKey={getImageUrl(cover)} priority="high" contentFit="cover" style={{ position: "absolute", inset: 0, opacity: coverHidden ? 0 : 1 }}
                    onLoad={onCoverLoad} transition={coverHidden ? null : fade} accessibilityLabel={title} accessibilityIgnoresInvertColors />
                    : <Text accessibilityLabel={t("No cover", "Kein Cover")} className="text-sm-text-subtle">◇</Text>}
            </View>
            <View className={cn("min-w-0 gap-1", !wide && "flex-1 pb-1")}>
                <Text accessibilityRole="header" numberOfLines={3} className={cn("font-bold text-sm-text", tablet ? "text-[30px] leading-[36px] tracking-[-0.6px]" : "text-[26px] leading-[31px] tracking-[-0.52px]")}>{title}</Text>
                {!!meta && <Muted numberOfLines={2} className="text-[14px]">{meta}</Muted>}
                {/* Classic's counts at the chosen online source (4.5.1): SUB / DUB and the source's name */}
                <SubDubCounts mediaId={media.id} />
            </View>
        </View>

        {factChips.length > 0 && <ChipRow links bleed={!wide} wrap={wide} label={t("About this anime", "Über diesen Anime")} chips={factChips} selected={[]} onSelect={openFact} />}

        {/* r10a: one clear primary action; r10c: the list entry's edit sits with the progress below. R18 (V12): the wide
            tablet shows the episodes beside the head, so without an episode to play there is nothing to jump to */}
        {(plays || !!onEpisodes) && <View className="flex-row items-center">
            <Pressable accessibilityRole="button" onPress={onPrimary}
                className="min-h-[50px] flex-1 flex-row items-center justify-center gap-2 rounded-full bg-brand-500 px-5 active:bg-brand-600">
                {plays ? <Play size={18} color="#fff" fill="#fff" /> : <ChevronDown size={18} color="#fff" strokeWidth={2.5} />}
                <Text numberOfLines={1} className="text-[16px] font-semibold text-white">{primaryLabel}</Text>
            </Pressable>
        </View>}

        {/* not on the list: the list's own Add (it adds as Planning, as Classic's button does) */}
        {!listData?.status && <View className="min-h-14 flex-row items-center gap-3 rounded-surface-sm bg-sm-surface-control/60 py-1 pl-4 pr-1">
            <Text className="flex-1 text-[15px] text-sm-text-muted">{t("Not on your list", "Nicht auf deiner Liste")}</Text>
            <AnilistMediaEntryButton media={media} listData={listData} type="anime" onEdit={onEdit} />
        </View>}
        {/* r10c: the progress as legible as Classic's (the number large, the status, a bar) with a clear Edit beside it */}
        {!!listData?.status && <View className="flex-row items-center gap-4">
            <Pressable accessibilityRole="button" onPress={onEdit} className="min-w-0 flex-1 gap-2 active:opacity-70"
                accessibilityLabel={`${t("Your progress", "Dein Fortschritt")}: ${progress}${shownTotal ? `/${shownTotal}` : ""}, ${listStatusLabel(t, "anime", listData.status)}`}
                accessibilityHint={t("Edit your list entry", "Listeneintrag bearbeiten")}>
                <View className="flex-row items-center gap-2.5">
                    <Text className="text-[24px] font-bold leading-[30px] text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>
                        {progress}{!!shownTotal && <Text className="text-[24px] font-bold text-sm-text-muted">/{shownTotal}</Text>}
                    </Text>
                    <Text numberOfLines={1} className="shrink text-[15px] font-medium text-sm-text-muted">{listStatusLabel(t, "anime", listData.status)}</Text>
                    {!!listData.score && <View className="flex-row items-center gap-1">
                        <Star size={13} color={colors.smAccent} fill={colors.smAccent} />
                        <Text className="text-[15px] font-semibold text-sm-text" style={{ fontVariant: ["tabular-nums"] }}>{listData.score / 10}</Text>
                    </View>}
                </View>
                <View className="h-1.5 overflow-hidden rounded-full bg-sm-line">
                    {!!total && <View className="h-1.5 rounded-full bg-brand-500" style={{ width: `${Math.min(100, Math.round(progress / total * 100))}%` }} />}
                </View>
            </Pressable>
            <RoundButton size={48} label={t("Edit your list entry", "Listeneintrag bearbeiten")} onPress={onEdit}>
                <Pencil size={19} color={colors.smText} />
            </RoundButton>
        </View>}

        <Pressable ref={aboutRef} accessibilityRole="button" accessibilityState={{ expanded: aboutOpen }} className="gap-0.5"
            onPress={() => aboutOpen ? aboutRef.current?.measureInWindow((_x, y) => onAbout(y)) : onAbout()}>
            <Text className="text-[15px] leading-[21px] text-sm-text-muted" numberOfLines={aboutOpen ? undefined : 2}>{synopsis}</Text>
            <Text className="min-h-8 text-[14px] font-semibold text-sm-text">{aboutOpen ? t("Less", "Weniger") : t("More", "Mehr")}</Text>
        </Pressable>
        {aboutOpen && aboutMore}
        </View>

        {/* r11: an empty actions row takes no gap, so the next section sits one section step below "More" */}
        <View style={actionsShown ? { paddingTop: 16 } : undefined}>
            <View onLayout={event => setActionsShown(event.nativeEvent.layout.height > 0)}>{actions}</View>
        </View>
        <View className="gap-3" style={{ paddingTop: actionsShown ? 16 : 8 }}>{after}</View>
    </View>
}

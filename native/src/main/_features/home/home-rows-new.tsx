import type { AL_BaseAnime, Anime_Episode, Anime_UpcomingEpisode, Continuity_WatchHistory, Models_HomeItem } from "@/api/generated/types"
import { useAnilistListAnime } from "@/api/hooks/anilist.hooks"
import { useGetUpcomingEpisodes } from "@/api/hooks/anime_entries.hooks"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { cardLook } from "@/components/shared/card-look"
import { GlassTile } from "@/components/shared/glass-tile"
import { useRowCoverWidth } from "@/components/shared/phone-cards"
import { useImageFade } from "@/components/ui/core/image-fade"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/app-language"
import { backdropImageOf } from "@/lib/helpers/media-images"
import { listRowState, mediaPage } from "@/lib/helpers/media-page"
import { useRouter } from "@/lib/navigation"
import { getImageUrl } from "@/lib/server/assets"
import { getSpoilerFreeAnimeImage, useContinueWatchingSpoilers, useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeColors } from "@/lib/theme/appearance"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { usePlayNext } from "@/main/_atoms/playback.atoms"
import { MediaCardRow } from "@/main/_features/media/_components/media-card-row"
import { MediaEntryCard } from "@/main/_features/media/_components/media-entry-card"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { FlashList } from "@shopify/flash-list"
import { Image } from "expo-image"
import { useIsFocused } from "expo-router"
import Clock from "lucide-react-native/icons/clock"
import Play from "lucide-react-native/icons/play"
import React from "react"
import { Pressable, useWindowDimensions, View } from "react-native"
import { usePlaySavedEpisode } from "@/main/android-downloads/_lib/offline-start"
import { resumeHomeEpisode } from "./home-playback"
import { airingToday, carouselVariables, clockTime, countdownParts, type HomeRowKind, PLAY_KNOB, TOP_TEN } from "./home-rows"
import { FreshChip, useFreshLabel, useResumeTileFit } from "./resume-tile-parts"

/**
 * Part "home-rows" New (plan package 10b, template vorlage1_neu_home.png): Continue watching as wide stills with the play knob
 * and the progress, Airing today as small tiles with a countdown, the trending carousel as a Top 10 with big numerals.
 * Each falls back to the section as it was (`classic`) while it has nothing of its own to show.
 */
export function HomeRowNew({ kind, item, episodes, hasEntries, classic }: {
    kind: HomeRowKind
    item: Models_HomeItem
    episodes: Anime_Episode[]
    hasEntries: boolean
    classic: React.ReactElement
}) {
    switch (kind) {
        case "resume":
            return episodes.length ? <ResumeRow episodes={episodes} /> : classic
        case "airing-today":
            return hasEntries ? <AiringTodayRow classic={classic} /> : classic
        case "top-ten":
            return <TopTenRow item={item} classic={classic} />
    }
}

const CHIP = cardLook("new")
const STILL_RADIUS = 14

function ResumeRow({ episodes }: { episodes: Anime_Episode[] }) {
    const t = useTr()
    const ts = useThemeSettings()
    const spoilerActive = useContinueWatchingSpoilers(ts)
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const { width: tileWidth, snapInterval, gap, onLayout } = useResumeTileFit(episodes.length)
    return (
        <View onLayout={onLayout} accessibilityLabel={t("Continue watching", "Weiterschauen")} className="gap-3 pt-3">
            <SectionTitle>{t("Continue watching", "Weiterschauen")}</SectionTitle>
            <FlashList
                horizontal
                data={episodes}
                keyExtractor={episode => `${episode.baseAnime?.id}-${episode.episodeNumber}-${episode.localFile?.path || ""}`}
                renderItem={({ item }) => <ResumeStill episode={item} width={tileWidth} spoilerActive={spoilerActive} watchHistory={watchHistory} />}
                ItemSeparatorComponent={() => <View style={{ width: gap }} />}
                showsHorizontalScrollIndicator={false}
                snapToInterval={snapInterval}
                snapToAlignment="start"
                decelerationRate="fast"
                style={{ marginHorizontal: -16 }}
                contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
            />
        </View>
    )
}

const ResumeStill = React.memo(function ResumeStill({ episode, width, spoilerActive, watchHistory }: {
    episode: Anime_Episode
    width: number
    spoilerActive: boolean
    watchHistory: Continuity_WatchHistory | undefined
}) {
    const t = useTr()
    const fade = useImageFade()
    const ts = useThemeSettings()
    const serverStatus = useServerStatus()
    const router = useRouter()
    const { setPlayNext } = usePlayNext()
    const playSaved = usePlaySavedEpisode()
    const anime = episode.baseAnime
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: anime?.id, episodeNumber: episode.episodeNumber, spoilerMode: "replace", spoilerActive })
    const image = episode.episodeMetadata?.image || backdropImageOf(anime, episode.fanartImage)
    const shown = spoiler.replaceImage ? getSpoilerFreeAnimeImage(anime, episode.fanartImage) || anime?.coverImage?.medium || image : image
    const percent = getEpisodePercentageComplete(watchHistory, anime?.id || 0, episode.episodeNumber)
    const minutesLeft = getEpisodeMinutesRemaining(watchHistory, anime?.id || 0, episode.episodeNumber)
    const length = episode.episodeMetadata?.length
    const veiled = !!serverStatus?.settings?.anilist?.blurAdultContent && !!anime?.isAdult
    const progressShown = !!serverStatus?.settings?.library?.enableWatchContinuity && !!percent
    const title = anime?.title?.userPreferred || episode.episodeTitle || ""
    const invalid = !!episode.isInvalid
    const fresh = useFreshLabel(episode, !!percent)
    // the time chip: what is left of the episode, else its length; an unplayable episode says so
    const chip = invalid ? t("Unavailable", "Nicht verfügbar") : minutesLeft ? t(`${minutesLeft} min left`, `noch ${minutesLeft} Min.`)
        : length ? t(`${length} min`, `${length} Min.`) : ""
    const resume = () => resumeHomeEpisode(episode, IN_APP_PLAYER_READY ? setPlayNext : (_id, ready) => ready(), url => router.push(url), undefined, playSaved)
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: invalid }} disabled={invalid} onPress={resume}
            accessibilityLabel={[t(`Continue: ${title}, episode ${episode.episodeNumber}`, `Fortsetzen: ${title}, Folge ${episode.episodeNumber}`), fresh, chip].filter(Boolean).join(", ")}
            style={{ width }} className="gap-2 active:opacity-80">
            <View className="aspect-video w-full overflow-hidden bg-sm-surface-raised" style={{ borderRadius: STILL_RADIUS }}>
                {!!shown && (
                    <Image source={shown} recyclingKey={`${anime?.id}-${episode.episodeNumber}`} cachePolicy="memory-disk" contentFit="cover"
                        blurRadius={veiled ? 24 : 0} transition={fade} accessibilityIgnoresInvertColors
                        style={{ position: "absolute", inset: 0, opacity: invalid ? 0.5 : 1 }} />
                )}
                <View pointerEvents="none" className="absolute bottom-2.5 left-2.5 items-center justify-center rounded-full"
                    style={{ width: PLAY_KNOB.size, height: PLAY_KNOB.size, backgroundColor: PLAY_KNOB.ground, borderWidth: 1, borderColor: PLAY_KNOB.rim }}>
                    <Play size={14} color={PLAY_KNOB.glyph} fill={PLAY_KNOB.glyph} style={{ marginLeft: 2 }} />
                </View>
                <FreshChip label={fresh} />
                {!!chip && (
                    <View pointerEvents="none" className="absolute bottom-3 right-2.5 rounded-full px-2 py-0.5"
                        style={{ backgroundColor: CHIP.chipGround, borderWidth: 1, borderColor: CHIP.chipRim }}>
                        <Text className="text-[12px] font-semibold leading-[16px] text-white" style={{ fontVariant: ["tabular-nums"] }}>{chip}</Text>
                    </View>
                )}
                {progressShown && (
                    <View pointerEvents="none" className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/25">
                        <View style={{ width: `${Math.min(100, percent)}%` }} className="h-full bg-brand-500" />
                    </View>
                )}
            </View>
            <View className="gap-0.5 px-0.5">
                <Text numberOfLines={1} className="text-[15px] font-semibold leading-[20px]">{title}</Text>
                <Text numberOfLines={1} className="text-[13px] text-sm-text-subtle">{t(`Episode ${episode.episodeNumber}`, `Folge ${episode.episodeNumber}`)}</Text>
            </View>
        </Pressable>
    )
})

/** Now, moved on every minute while Home is shown: the countdowns' clock */
function useMinuteClock() {
    const focused = useIsFocused()
    const [now, setNow] = React.useState(() => Date.now())
    React.useEffect(() => {
        if (!focused) return
        // back on Home: catch up at once, then every minute
        const tick = () => setNow(Date.now())
        const first = setTimeout(tick, 0)
        const timer = setInterval(tick, 60_000)
        return () => {
            clearTimeout(first)
            clearInterval(timer)
        }
    }, [focused])
    return now
}

function AiringTodayRow({ classic }: { classic: React.ReactElement }) {
    const t = useTr()
    const { data } = useGetUpcomingEpisodes()
    const now = useMinuteClock()
    const { width } = useWindowDimensions()
    const today = React.useMemo(() => airingToday(data?.episodes ?? [], now), [data, now])
    // nothing left today: the upcoming episodes as they were
    if (!today.length) return classic
    const tileWidth = Math.min(320, Math.round((width - 32) * 0.8))
    return (
        <View className="gap-3">
            <SectionTitle>{t("Airing today", "Heute im Programm")}</SectionTitle>
            <FlashList
                horizontal
                data={today}
                keyExtractor={item => `${item.mediaId}-${item.episodeNumber}`}
                renderItem={({ item }) => <AiringTile item={item} width={tileWidth} now={now} />}
                ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
                showsHorizontalScrollIndicator={false}
                snapToInterval={tileWidth + 12}
                snapToAlignment="start"
                decelerationRate="fast"
                style={{ marginHorizontal: -16 }}
                contentContainerStyle={{ paddingHorizontal: 16 }}
            />
        </View>
    )
}

function AiringTile({ item, width, now }: { item: Anime_UpcomingEpisode, width: number, now: number }) {
    const t = useTr()
    const colors = useThemeColors()
    const fade = useImageFade()
    const router = useRouter()
    const serverStatus = useServerStatus()
    const anime = item.baseAnime
    const cover = getImageUrl(anime?.coverImage?.large || anime?.coverImage?.medium || "")
    const veiled = !!serverStatus?.settings?.anilist?.blurAdultContent && !!anime?.isAdult
    const title = anime?.title?.userPreferred ?? ""
    const { hours, minutes } = countdownParts(item.airingAt, now)
    const left = hours ? t(`in ${hours}h ${minutes}m`, `in ${hours} Std. ${minutes} Min.`) : t(`in ${minutes}m`, `in ${minutes} Min.`)
    const episode = t(`Episode ${item.episodeNumber}`, `Folge ${item.episodeNumber}`)
    return (
        <Pressable accessibilityRole="link" accessibilityLabel={`${title}, ${episode}, ${clockTime(item.airingAt)}, ${left}`}
            onPress={() => router.push(`/entry?id=${item.mediaId}`)} className="active:opacity-85">
            <GlassTile width={width}>
                <View className="flex-row items-center gap-3">
                    <View className="overflow-hidden rounded-lg bg-sm-surface" style={{ width: 44, height: 62 }}>
                        {!!cover && <Image source={cover} contentFit="cover" blurRadius={veiled ? 24 : 0} recyclingKey={String(item.mediaId)}
                            cachePolicy="memory-disk" transition={fade} style={{ position: "absolute", inset: 0 }} accessibilityIgnoresInvertColors />}
                    </View>
                    <View className="flex-1 gap-0.5">
                        <Text numberOfLines={1} className="text-[15px] font-semibold leading-[20px]">{title}</Text>
                        <Text numberOfLines={1} className="text-[13px] text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>
                            {`${episode} · ${clockTime(item.airingAt)}`}
                        </Text>
                    </View>
                    <View className="flex-row items-center gap-1">
                        <Clock size={14} color={colors.smTextMuted} />
                        <Text className="text-[13px] font-semibold" style={{ fontVariant: ["tabular-nums"] }}>{left}</Text>
                    </View>
                </View>
            </GlassTile>
        </Pressable>
    )
}

/** The numeral's share of a Top 10 place beside its cover */
const NUMERAL_SHARE = 0.42

function TopTenRow({ item, classic }: { item: Models_HomeItem, classic: React.ReactElement }) {
    const t = useTr()
    const cover = useRowCoverWidth()
    const query = useAnilistListAnime(carouselVariables(item.options as Record<string, unknown> | undefined, "anime") as never, true)
    const media = mediaPage<AL_BaseAnime>(query.data as never)
    const places = React.useMemo(() => (media ?? []).slice(0, TOP_TEN).map((m, i) => ({ media: m, rank: i + 1 })), [media])
    // loading, failed or empty: the carousel as it was says so
    if (listRowState(query, media) !== "items") return classic
    const name = (item.options?.name as string | undefined) || t("Top 10 trending", "Top 10 im Trend")
    return (
        <View>
            <SectionTitle className="mb-3">{name}</SectionTitle>
            <MediaCardRow data={places} keyOf={p => String(p.media.id)} desired={Math.round(cover * (1 + NUMERAL_SHARE))}
                renderCard={(p, width) => <TopTenPlace media={p.media} rank={p.rank} width={width} />} />
        </View>
    )
}

function TopTenPlace({ media, rank, width }: { media: AL_BaseAnime, rank: number, width: number }) {
    const card = Math.round(width / (1 + NUMERAL_SHARE))
    const numeral = Math.round(card * 0.78)
    return (
        <View style={{ width }} className="flex-row items-start">
            {/* the rank, big and quiet, the cover laps over its right edge */}
            <View style={{ width: width - card + 14, marginRight: -14, height: card * 1.5 }} className="justify-end" pointerEvents="none">
                <Text accessibilityElementsHidden importantForAccessibility="no" numberOfLines={1} adjustsFontSizeToFit
                    className="text-right font-black text-sm-text-subtle"
                    style={{ fontSize: numeral, lineHeight: numeral * 1.02, letterSpacing: -numeral * 0.08, fontVariant: ["tabular-nums"] }}>
                    {rank}
                </Text>
            </View>
            <MediaEntryCard media={media} type="anime" width={card} showLibraryBadge />
        </View>
    )
}

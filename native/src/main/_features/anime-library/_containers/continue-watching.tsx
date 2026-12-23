import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { useThemeColors } from "@/lib/theme/appearance"
import type { Anime_Episode, Continuity_WatchHistory } from "@/api/generated/types"
import { getEpisodeMinutesRemaining, getEpisodePercentageComplete, useGetContinuityWatchHistory } from "@/api/hooks/continuity.hooks"
import { Button } from "@/components/ui/button/button"
import { SectionTitle, Text } from "@/components/ui/text/text"
import { CONTINUE_WATCHING_EMPTY_ACTIONS } from "@/main/_features/anime-library/_lib/continue-watching-empty"
import { useTr } from "@/lib/app-language"
import { getSpoilerFreeAnimeImage, useContinueWatchingSpoilers, useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { useServerStatus } from "@/main/_hooks/use-server-status"
import { FlashList } from "@shopify/flash-list"
import { Image } from "expo-image"
import { useImageFade } from "@/components/ui/core/image-fade"
import { CirclePlayFilledIcon } from "@/components/shared/legacy-icons"
import React from "react"
import { PixelRatio, Pressable, View } from "react-native"
import { useRouter } from "@/lib/navigation"
import { usePlayNext } from "@/main/_atoms/playback.atoms"
import { usePlaySavedEpisode } from "@/main/android-downloads/_lib/offline-start"
import { resumeHomeEpisode } from "@/main/_features/home/home-playback"
import { FreshChip, useFreshLabel, useResumeTileFit } from "@/main/_features/home/resume-tile-parts"
import { IN_APP_PLAYER_READY } from "@/main/_features/player/player-availability"
import { backdropImageOf } from "@/lib/helpers/media-images"

/*
 * Android Home's resume row (continue-watching.tsx + the home variant of episode-card.tsx, home-mobile.css): the scene
 * image itself is the card, min(86vw, 22rem) wide and at least 13.5rem tall, the anime's title and the episode on a dark
 * scrim, one "Continue" pill; the watch progress as a thin line at the foot.
 *
 * A tap resumes (home-playback.ts): it opens the anime page; with the player (E3, IN_APP_PLAYER_READY) it also sends the
 * play-next request that makes the page start the episode. Until then the page only opens, nothing plays.
 *
 * Phone (P17, Nick): two tiles and a peek of the third, the picture 16:9 with a play mark and the progress at its foot,
 * title and episode under it. The tablet keeps the tall tile above.
 */
export function ContinueWatching({ episodes }: { episodes: Anime_Episode[] }) {
    const t = useTr()
    const ts = useThemeSettings()
    const spoilerActive = useContinueWatchingSpoilers(ts)
    const { data: watchHistory } = useGetContinuityWatchHistory()
    const { width: tileWidth, snapInterval, gap, tablet, onLayout } = useResumeTileFit(episodes.length)
    const router = useRouter()

    return (
        // 2.0.32 left 24dp more under the tiles (pb-6) than between the other rows; r16 (Nick 10.11., on purpose unlike 2.0.32/2.0.33):
        // the same rhythm as every Home row
        <View onLayout={onLayout} accessibilityLabel={t("Continue watching", "Weiterschauen")} className="gap-3 pt-3">
            <SectionTitle>{t("Continue watching", "Weiterschauen")}</SectionTitle>
            {episodes.length ? (
                <FlashList
                    horizontal
                    data={episodes}
                    keyExtractor={episode => `${episode.baseAnime?.id}-${episode.episodeNumber}-${episode.localFile?.path || ""}`}
                    renderItem={({ item }) => <ResumeTile episode={item} width={tileWidth} compact={!tablet} spoilerActive={spoilerActive} watchHistory={watchHistory} />}
                    ItemSeparatorComponent={() => <View style={{ width: gap }} />}
                    showsHorizontalScrollIndicator={false}
                    snapToInterval={snapInterval}
                    snapToAlignment="start"
                    decelerationRate="fast"
                    style={{ marginHorizontal: -16 }}
                    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}
                />
            ) : (
                <View className="gap-4 rounded-surface bg-sm-surface p-5">
                    <Text className="text-sm-text-muted">{t("No episodes to continue. Choose a series from your library.", "Keine Folge zum Weiterschauen. Wähle eine Serie aus deiner Bibliothek.")}</Text>
                    {/* the ways on (continue-watching-empty.ts): the lists as the filled button, Discover as the quiet one */}
                    <View className="flex-row flex-wrap gap-2">
                        {CONTINUE_WATCHING_EMPTY_ACTIONS.map((action, index) => (
                            <Button key={action.id} intent={index === 0 ? "primary" : "secondary"} onPress={() => router.push(action.href)}>
                                {t(action.labelEn, action.labelDe)}
                            </Button>
                        ))}
                    </View>
                </View>
            )}
        </View>
    )
}

/** --radius-surface (global.css, 1rem) */
const TILE_RADIUS = 16
/** two device pixels: the soft edge of the picture's rounded corners is at most that wide */
const SCRIM_BLEED = 2 / PixelRatio.get()

/** --radius-surface-sm (0.75rem): the phone's picture, as the covers of the rows */
const COMPACT_RADIUS = 12

const ResumeTile = React.memo(function ResumeTile({ episode, width, compact, spoilerActive, watchHistory }: {
    episode: Anime_Episode
    width: number
    /** Phone: picture on top, text under it */
    compact: boolean
    spoilerActive: boolean
    watchHistory: Continuity_WatchHistory | undefined
}) {
    const colors = useThemeColors()
    const t = useTr()
    const fade = useImageFade()
    const ts = useThemeSettings()
    const serverStatus = useServerStatus()
    const anime = episode.baseAnime
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: anime?.id, episodeNumber: episode.episodeNumber, spoilerMode: "replace", spoilerActive })
    const image = episode.episodeMetadata?.image || backdropImageOf(anime, episode.fanartImage)
    const shown = spoiler.replaceImage ? getSpoilerFreeAnimeImage(anime, episode.fanartImage) || anime?.coverImage?.medium || image : image
    const total = anime?.episodes
    const offset = episode.episodeNumber !== episode.progressNumber ? 1 : 0
    const showTotal = !!total && total > 1
    const length = episode.episodeMetadata?.length
    const percent = getEpisodePercentageComplete(watchHistory, anime?.id || 0, episode.episodeNumber)
    const minutesLeft = getEpisodeMinutesRemaining(watchHistory, anime?.id || 0, episode.episodeNumber)
    const veiled = !!serverStatus?.settings?.anilist?.blurAdultContent && !!anime?.isAdult
    const title = anime?.title?.userPreferred || episode.episodeTitle || ""
    const router = useRouter()
    const { setPlayNext } = usePlayNext()
    const playSaved = usePlaySavedEpisode()
    const progressShown = !!serverStatus?.settings?.library?.enableWatchContinuity && !!percent
    // glass (package 5): the compact tile stands on a quiet carrier like the template's resume cards (lg.css .cw.lt2)
    const glass = useGlassParts()
    const fresh = useFreshLabel(episode, !!percent)
    const left = minutesLeft ? t(`${minutesLeft} min left`, `noch ${minutesLeft} Min.`) : ""
    const label = [t(`Continue: ${title}, episode ${episode.episodeNumber}`, `Fortsetzen: ${title}, Folge ${episode.episodeNumber}`), fresh, left].filter(Boolean).join(", ")
    const resume = () => resumeHomeEpisode(episode, IN_APP_PLAYER_READY ? setPlayNext : (_id, ready) => ready(), url => router.push(url), undefined, playSaved)

    if (compact) {
        // one short line: the episode and what is left of it (else its length); an unplayable episode says so instead
        const meta = [`${t("Episode", "Folge")} ${episode.episodeNumber}`, episode.isInvalid ? t("Unavailable", "Nicht verfügbar")
            : left ? left : length ? t(`${length} min`, `${length} Min.`) : ""].filter(Boolean).join(" · ")
        return (
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!episode.isInvalid }} disabled={!!episode.isInvalid}
                onPress={resume} accessibilityLabel={label} style={[{ width }, glass ? [glass.carrier, { borderRadius: COMPACT_RADIUS + 4, paddingBottom: 10 }] : null]} className="gap-2 active:opacity-80">
                <View className="aspect-video w-full justify-end rounded-surface-sm bg-sm-surface-control">
                    {!!shown && (
                        <Image source={shown} recyclingKey={`${anime?.id}-${episode.episodeNumber}`} cachePolicy="memory-disk" contentFit="cover"
                            blurRadius={veiled ? 24 : 0} transition={fade} accessibilityIgnoresInvertColors
                            style={{ position: "absolute", inset: 0, borderRadius: COMPACT_RADIUS, opacity: episode.isInvalid ? 0.5 : 1 }} />
                    )}
                    <FreshChip label={fresh} />
                    {/* the play mark in the lower right, on a soft shade so it reads on a bright picture */}
                    <View pointerEvents="none" className="absolute bottom-2.5 right-2 h-8 w-8 items-center justify-center rounded-full"
                        style={{ backgroundColor: "rgba(12,12,14,0.55)" }}>
                        <CirclePlayFilledIcon size={28} color={episode.isInvalid ? colors.smTextMuted : "#ffffff"} />
                    </View>
                    {progressShown && (
                        <View pointerEvents="none" className="absolute inset-0 justify-end overflow-hidden" style={{ borderRadius: COMPACT_RADIUS }}>
                            <View className="h-1 w-full bg-black/40">
                                <View style={{ width: `${Math.min(100, percent)}%` }} className="h-full bg-brand-500" />
                            </View>
                        </View>
                    )}
                </View>
                <View className={glass ? "gap-0.5 px-2.5" : "gap-0.5 px-0.5"}>
                    <Text numberOfLines={2} className="text-[14px] font-semibold leading-[19px]">{title}</Text>
                    {!!meta && <Text numberOfLines={1} className="text-xs text-sm-text-subtle" style={{ fontVariant: ["tabular-nums"] }}>{meta}</Text>}
                </View>
            </Pressable>
        )
    }

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !!episode.isInvalid }}
            disabled={!!episode.isInvalid}
            onPress={resume}
            accessibilityLabel={label}
            // .home-resume-tile: 0 12px 28px -12px black/.7 (an Android elevation shadow drew a light rim the old tile does not have)
            // a wide tile (one or two episodes, resumeTileWidth) grows in height with it, so the picture stays a scene
            style={{ width, minHeight: Math.max(216, Math.round(width / 2)), boxShadow: "0 12px 28px -12px rgba(0,0,0,0.7)" }}
            // no shared clip: clipped together, the half-covered edge pixels let the picture shine through the dark scrim, a light
            // seam along the foot and the lower corners (Nick 29.11.). The picture rounds itself, the scrim reaches past its edge.
            className={`justify-end rounded-surface${shown ? "" : " bg-sm-surface-control"}`}
        >
            {!!shown && (
                <Image
                    source={shown}
                    recyclingKey={`${anime?.id}-${episode.episodeNumber}`}
                    cachePolicy="memory-disk"
                    contentFit="cover"
                    blurRadius={veiled ? 24 : 0}
                    transition={fade}
                    // TILE_RADIUS = rounded-surface
                    style={{ position: "absolute", inset: 0, borderRadius: TILE_RADIUS }}
                    accessibilityIgnoresInvertColors
                />
            )}
            {/* the scrim over the whole tile, eased so the picture fades into the text without a band; SCRIM_BLEED device pixels
                wider than the picture, so every pixel of the picture's soft edge lies fully under it */}
            <View
                pointerEvents="none"
                style={{
                    position: "absolute",
                    top: -SCRIM_BLEED,
                    left: -SCRIM_BLEED,
                    right: -SCRIM_BLEED,
                    bottom: -SCRIM_BLEED,
                    borderRadius: TILE_RADIUS + SCRIM_BLEED,
                    backgroundImage: "linear-gradient(180deg, rgba(12,12,14,0) 0%, rgba(12,12,14,0.14) 28%, rgba(12,12,14,0.55) 52%, rgba(12,12,14,0.84) 72%, rgba(12,12,14,0.95) 88%, rgba(12,12,14,0.97) 100%)",
                }}
            />
            <FreshChip label={fresh} />
            <View className="px-4 pb-4 pt-14">
                {/* on the dark scrim: light in both modes */}
                <Text numberOfLines={2} className="text-[15px] font-semibold leading-[21px] text-white">{title}</Text>
                <View className="mt-[3px] flex-row flex-wrap gap-x-2.5 gap-y-1">
                    <Text className="text-[13px] text-white/75">{t("Episode", "Folge")} {episode.episodeNumber}{showTotal ? ` / ${total! - offset}` : ""}</Text>
                    {/* what is left of a started episode, else its length */}
                    {!!(left || length) && <Text className="text-[13px] text-white/75">{left || t(`${length} min`, `${length} Min.`)}</Text>}
                </View>
                <View className={`mt-3 min-h-11 flex-row items-center gap-[7px] self-start rounded-full py-2 pl-[14px] pr-[18px] ${episode.isInvalid ? "bg-sm-surface-control" : "bg-brand-500"}`}>
                    <CirclePlayFilledIcon size={16} color={episode.isInvalid ? colors.smTextMuted : "#ffffff"} />
                    <Text className={`text-[13px] font-bold ${episode.isInvalid ? "text-sm-text-muted" : "text-white"}`}>
                        {episode.isInvalid ? t("Unavailable", "Nicht verfügbar") : t("Continue", "Fortsetzen")}
                    </Text>
                </View>
            </View>
            {progressShown && (
                // its own rounded clip, so the line follows the tile's lower corners
                <View pointerEvents="none" className="absolute inset-0 justify-end overflow-hidden" style={{ borderRadius: TILE_RADIUS }}>
                    <View className="h-1 w-full bg-white/10">
                        <View style={{ width: `${Math.min(100, percent)}%` }} className="h-full bg-brand-500" />
                    </View>
                </View>
            )}
        </Pressable>
    )
})

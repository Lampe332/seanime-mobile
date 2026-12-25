import type { AnilistAnime, AnimeEpisode } from "@/api/types"
import { CardMenu, type CardMenuAnchor } from "@/components/shared/card-menu"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { getImageUrl } from "@/lib/server/assets"
import { posterImageOf } from "@/lib/helpers/media-images"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { useEpisodeSpoilerState } from "@/lib/theme/anime-spoilers"
import { useThemeSettings } from "@/lib/theme/theme-hooks"
import { usePart } from "@/lib/theme/use-ui-settings"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { episodeListSlots, episodeRowLine, episodeTitleText, ownEpisodeTitle } from "@/features/entry/logic/episode-row"
import { useServerStatus } from "@/state/use-server-status"
import { Image } from "expo-image"
import { forEpisodeType, usePluginActions, useRunPluginAction } from "@/features/plugin/plugin-actions"
import Check from "lucide-react-native/icons/check"
import EyeOff from "lucide-react-native/icons/eye-off"
import Ellipsis from "lucide-react-native/icons/ellipsis"
import Puzzle from "lucide-react-native/icons/puzzle"
import React from "react"
import { Pressable, View } from "react-native"

/** A spoiler title said plainly: grey bars in its place read as loading */
function HiddenTitle() {
    const colors = useThemeColors()
    const t = useTr()
    return <View className="flex-row items-center gap-1.5 py-0.5">
        <EyeOff size={14} color={colors.smTextSubtle} />
        <Text numberOfLines={2} className="shrink text-[13px] leading-[18px] text-sm-text-subtle">{t("Hidden to avoid spoilers", "Wegen Spoilern ausgeblendet")}</Text>
    </View>
}

type EpisodeRowProps = {
    media: AnilistAnime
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

/** New: each episode a card, the picture flush left with its number and progress, the watched mark on the right */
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
    // a hidden episode picture shows the anime's cover sharp, not its own picture blurred
    const shown = (spoiler.blurImage ? null : image) || posterImageOf(media.coverImage)
    const playable = !!onPress
    const progress = serverStatus?.settings?.library?.enableWatchContinuity && !!percentageComplete && !isWatched ? Math.min(100, percentageComplete) : 0
    const minutes = line.minutes ? ` · ${line.minutes} ${t("min", "Min.")}` : ""
    // rows are content, not glass; on glass they take the small blocks' tint with a hairline only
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

/** Classic: one hairline row of the episode list: the whole row plays, the actions sit on the right */
function EpisodeRowClassic({ media, image, title, episodeTitle: given, isWatched, isInvalid, isFiller, length, percentageComplete, episodeNumber, watchedProgress,
    mobileEntry, onPress, action, children }: EpisodeRowProps) {
    const t = useTr()
    const ts = useThemeSettings()
    const serverStatus = useServerStatus()
    const spoiler = useEpisodeSpoilerState(ts, { mediaId: media.id, episodeNumber, watchedProgress })
    // a hidden episode picture shows the anime's cover sharp, not its own picture blurred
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
                {/* memory-disk: a row drawn again keeps its decoded thumbnail instead of reading the disk cache again */}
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
                    // only the episode number stays readable; said plainly, not as grey bars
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
export function PluginEpisodeMenu({ type, episode, title }: { type: keyof typeof PLUGIN_EPISODE_FILTERS, episode: AnimeEpisode, title: string }) {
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

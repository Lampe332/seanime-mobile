import { cn } from "@/components/ui/core/styling"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { getImageUrl } from "@/lib/server/assets"
import { LoadingDisc } from "@/features/player/torrent-stream-overlay"
import { useThemeColors } from "@/lib/theme/appearance"
import { PlayerBoxSlot } from "@/features/player/player-box"
import { Image } from "expo-image"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Play from "lucide-react-native/icons/play"
import { Pressable, View } from "react-native"

type StepProps = {
    hasPrevious: boolean
    hasNext: boolean
    onStep: (which: "next" | "previous") => void
}

/** Previous and next episode; `buttonClassName` is how one of the two looks, `offClassName` when there is none */
function EpisodeSteps({ hasPrevious, hasNext, onStep, buttonClassName, offClassName }: StepProps & { buttonClassName: string, offClassName: string }) {
    const colors = useThemeColors()
    const t = useTr()
    return <>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Previous episode", "Vorherige Folge")} accessibilityState={{ disabled: !hasPrevious }}
            disabled={!hasPrevious} onPress={() => onStep("previous")} className={cn("h-12 w-12 items-center justify-center", buttonClassName, !hasPrevious && offClassName)}>
            <ChevronLeft size={20} color={colors.smText} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Next episode", "Nächste Folge")} accessibilityState={{ disabled: !hasNext }}
            disabled={!hasNext} onPress={() => onStep("next")} className={cn("h-12 w-12 items-center justify-center", buttonClassName, !hasNext && offClassName)}>
            <ChevronRight size={20} color={colors.smText} />
        </Pressable>
    </>
}

/** The chosen episode in one line with previous/next */
export function EpisodeHeading({ heading, title, ...steps }: StepProps & { heading: string, title: string | undefined }) {
    return <View className="mb-2 mt-1 flex-row items-center gap-2">
        <Text numberOfLines={2} className="min-w-0 flex-1 text-[17px] font-bold leading-[23px]">{heading}{title ? ` · ${title}` : ""}</Text>
        <View className="flex-row overflow-hidden rounded-surface-sm" style={{ gap: 2 }}>
            <EpisodeSteps {...steps} buttonClassName="bg-sm-surface-raised active:bg-sm-surface-control" offClassName="opacity-45" />
        </View>
    </View>
}

type EpisodeBoxProps = StepProps & {
    /** a small card instead of the 16:9 place */
    compact: boolean
    heading: string
    /** the episode's title, empty when it would spoil */
    title: string | undefined
    image: string | null | undefined
    canPlay: boolean
    onPlay: () => void
    playing: boolean
    /** the player lies over the box: black under it, else the picture shows where the box is scrolled up under the status bar */
    playerOver: boolean
    /** what the source is doing; null = the play button */
    loadingText: string | null
}

/**
 * The place the app's player plays in while this page's stream runs; before that the episode with a play button. One
 * PlayerBoxSlot for both shapes, so it stays mounted when the box opens.
 */
export function EpisodeBox({ compact, heading, title, image, canPlay, onPlay, playing, playerOver, loadingText, ...steps }: EpisodeBoxProps) {
    const t = useTr()
    const playLabel = `${t("Play", "Abspielen")}: ${heading}`
    const picture = !!image && !playerOver && <Image source={getImageUrl(image)} contentFit="cover" style={{ position: "absolute", inset: 0 }} accessibilityIgnoresInvertColors />
    return compact ? <PlayerBoxSlot owner="online" active={playing} className="w-full flex-row items-center overflow-hidden rounded-surface bg-sm-surface-raised/90 p-2 pr-1">
        <Pressable accessibilityRole="button" accessibilityLabel={playLabel} disabled={!canPlay} onPress={onPlay}
            className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80">
            <View className="aspect-video w-[128px] items-center justify-center overflow-hidden rounded-[10px] bg-sm-surface-control">
                {picture}
                <View className="h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/45">
                    <Play size={16} color="#fff" fill="#fff" />
                </View>
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
                <Text numberOfLines={1} className="text-[16px] font-bold leading-[21px] text-sm-text">{heading}</Text>
                {!!title && <Muted numberOfLines={2} className="text-[14px] leading-[19px]">{title}</Muted>}
            </View>
        </Pressable>
        <View className="flex-row">
            <EpisodeSteps {...steps} buttonClassName="rounded-full active:bg-sm-surface-control" offClassName="opacity-35" />
        </View>
    </PlayerBoxSlot> : <PlayerBoxSlot owner="online" active={playing} className={`aspect-video w-full overflow-hidden rounded-surface ${playerOver ? "bg-black" : "bg-sm-surface-raised"}`}>
        <Pressable accessibilityRole="button" accessibilityLabel={playLabel} disabled={!canPlay} onPress={onPlay} className="flex-1 active:opacity-90">
            {picture}
            {/* full colour to start from; while it loads as dark as the player's own loading picture, which follows it */}
            <View className={cn("flex-1 items-center justify-center gap-2 px-6", loadingText !== null && "bg-black/50")}>
                {loadingText !== null ? <>
                    <LoadingDisc />
                    <Text className="text-center text-[15px] text-white/80">{loadingText}</Text>
                </> : <View className="h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-black/45">
                    <Play size={28} color="#fff" fill="#fff" />
                </View>}
            </View>
        </Pressable>
    </PlayerBoxSlot>
}

import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import RefreshCw from "lucide-react-native/icons/refresh-cw"
import X from "lucide-react-native/icons/x"
import React from "react"
import { type PlayerTimeStore, usePlayerTime } from "./logic/player-time"
import { ActivityIndicator, Pressable, View } from "react-native"
import { MINI_BAR, MINI_CARD, type MiniFrame, progressFraction } from "./logic/player-chrome"
import { BarSizeContext, BarButton, PlayPauseIcon } from "./player-bar-parts"

export function LiveMiniPlayer({ timeStore, duration, ...props }: Omit<React.ComponentProps<typeof MiniPlayer>, "progress"> & { timeStore: PlayerTimeStore, duration: number }) {
    const progress = usePlayerTime(timeStore, time => progressFraction(time.position, duration))
    return <MiniPlayer progress={progress} {...props} />
}

/**
 * The mini player around the picture: the picture and titles open the player, play/pause and × sit beside them as
 * their own 44dp buttons (before, they were nested in the "open" press area over the video, and a tap that slipped off
 * them opened the player), a progress line runs along the bottom edge. Phone: one row docked above the navigation bar;
 * tablet: the row under the picture. Only the buttons and the picture take touches; the page beside the card stays usable.
 */
function MiniPlayer({ frame, title, subtitle, playing, loading, picture, error, progress, onExpand, onPlay, onRetry, onClose }: {
    frame: MiniFrame, title: string, subtitle: string, playing: boolean, loading: boolean, picture: React.ReactNode, error: string | null, progress: number,
    onExpand: () => void, onPlay: () => void, onRetry?: () => void, onClose: () => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    const bar = frame.kind === "bar"
    const pad = bar ? MINI_BAR.pad : MINI_CARD.pad
    // the row of titles and buttons: right of the picture on a phone, under it on a tablet
    const row = bar
        ? { left: pad + frame.video.width + 10, top: 0, right: 4, height: frame.height }
        : { left: 12, top: pad + frame.video.height, right: 4, height: MINI_CARD.rowHeight }
    return (
        <>
            {!!picture && (
                <View pointerEvents="none" className="absolute overflow-hidden" style={{ left: pad, top: pad, width: frame.video.width, height: frame.video.height }}>
                    {picture}
                </View>
            )}
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Open player", "Player öffnen")}
                onPress={onExpand}
                className="absolute inset-0 active:bg-white/5"
            />
            {loading && (
                <View pointerEvents="none" className="absolute items-center justify-center" style={{ left: pad, top: pad, width: frame.video.width, height: frame.video.height }}>
                    <ActivityIndicator color="#fff" size="small" />
                </View>
            )}
            <View pointerEvents="box-none" className="absolute flex-row items-center" style={row}>
                <View pointerEvents="none" className="min-w-0 flex-1 justify-center pr-1">
                    {!!title && <Text numberOfLines={1} className="text-[14px] font-semibold" style={{ color: colors.smText }}>{title}</Text>}
                    {!!(error || subtitle) && (
                        <Text numberOfLines={error ? 2 : 1} className={cn("text-[12px]", error && "leading-[15px]")} style={{ color: error ? colors.smDanger : colors.smTextMuted }}>{error || subtitle}</Text>
                    )}
                </View>
                <BarSizeContext value={44}>
                    {!error && (
                        <BarButton label={playing ? t("Pause", "Pause") : t("Play", "Abspielen")} onPress={onPlay}>
                            <PlayPauseIcon playing={playing} size={24} color={colors.smText} />
                        </BarButton>
                    )}
                    {!!error && !!onRetry && (
                        <BarButton label={t("Try again", "Erneut versuchen")} onPress={onRetry}><RefreshCw size={20} color={colors.smText} /></BarButton>
                    )}
                    <BarButton label={t("Close player", "Player schließen")} onPress={onClose}><X size={22} color={colors.smText} /></BarButton>
                </BarSizeContext>
            </View>
            <View pointerEvents="none" className="absolute bottom-0 left-0 right-0" style={{ height: 2, backgroundColor: colors.smLine }}>
                <View style={{ height: 2, width: `${progress * 100}%`, backgroundColor: colors.smAccent }} />
            </View>
        </>
    )
}

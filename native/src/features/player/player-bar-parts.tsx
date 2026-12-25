import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { barButtonHitSlop } from "./logic/control-sizes"
import X from "lucide-react-native/icons/x"
import React from "react"
import { type BarsStore, useBarsShown } from "./logic/player-time"
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native"
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, withTiming } from "react-native-reanimated"
import Svg, { Path, Text as SvgText } from "react-native-svg"
import { seekStep, SEEK_BACK_SECONDS, SEEK_FORWARD_SECONDS, type SkipSegment } from "./logic/player-logic"
import { SKIP_ALONE_MS, skipAloneLeft } from "./logic/player-chrome"
import type { ViewRef } from "./player-screen"

// Bars: in 180 ms, out faster (140 ms), strong ease-out (lib/motion MOTION_EASE_OUT); pills and HUDs fade 150/120 ms
export const BAR_IN_MS = 180

export const BAR_OUT_MS = 140
export const BAR_EASE = Easing.bezier(0.23, 1, 0.32, 1)
export const POP_IN = FadeIn.duration(150).easing(BAR_EASE)
export const POP_OUT = FadeOut.duration(120)

/**
 * One fading part of the controls. It alone hears whether the bars are shown; hidden (opacity 0) it takes no touches and
 * leaves the accessibility tree, the picture's button brings it back.
 */
export function BarsLayer({ bars, fade, style, onTouchStart, children }: {
    bars: BarsStore
    fade: React.ComponentProps<typeof Animated.View>["style"]
    style: ViewStyle
    onTouchStart: () => void
    children: React.ReactNode
}) {
    const shown = useBarsShown(bars)
    return (
        <Animated.View pointerEvents={shown ? "box-none" : "none"} importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
            accessibilityElementsHidden={!shown} onTouchStart={onTouchStart} renderToHardwareTextureAndroid style={[style, fade]}>
            {children}
        </Animated.View>
    )
}

/** The picture as TalkBack's button; as large as the surface around it, which answers the touches */
export function PictureButton({ bars, onToggle }: { bars: BarsStore, onToggle: () => void }) {
    const t = useTr()
    const shown = useBarsShown(bars)
    return (
        <View
            style={StyleSheet.absoluteFill}
            accessible
            accessibilityRole="button"
            accessibilityLabel={shown ? t("Hide controls", "Steuerelemente ausblenden") : t("Show controls", "Steuerelemente einblenden")}
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={onToggle}
        />
    )
}

/** The bar buttons' size (44dp, a tablet 48dp); the mini player keeps 44dp */
export const BarSizeContext = React.createContext(44)

/** The top row's icons get the centre's quiet dark disc, so they read on a bright scene; no blur */
export const BarDiscContext = React.createContext(false)

export function BarButton({ label, disabled = false, onPress, children }: { label: string, disabled?: boolean, onPress: (button: ViewRef | null) => void, children: React.ReactNode }) {
    const ref = React.useRef<ViewRef>(null)
    const size = React.use(BarSizeContext)
    const disc = React.use(BarDiscContext)
    return (
        <Pressable
            ref={ref}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onPress(ref.current)}
            hitSlop={barButtonHitSlop(size)}
            className={disc ? "items-center justify-center rounded-full bg-black/30 active:bg-black/45" : "items-center justify-center rounded-full active:bg-white/15"}
            style={({ pressed }) => ({ width: size, height: size, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
            {children}
        </Pressable>
    )
}

/** Whether the skip button of this part still stands by itself (SKIP_ALONE_MS of playing); leaving the part starts it anew. */
export function useSkipAlone(part: SkipSegment | null | undefined, playing: boolean) {
    const start = part?.start ?? null
    const seen = React.useRef<{ start: number, spent: number } | null>(null)
    const [over, setOver] = React.useState<number | null>(null)
    if (start === null && over !== null) setOver(null)
    React.useEffect(() => {
        if (start === null) {
            seen.current = null
            return
        }
        if (!playing) return
        const left = skipAloneLeft(seen.current, start)
        const since = Date.now()
        const timer = setTimeout(() => setOver(start), left)
        return () => {
            clearTimeout(timer)
            seen.current = { start, spent: SKIP_ALONE_MS - left + Date.now() - since }
        }
    }, [start, playing])
    return start !== null && over !== start
}

/** "Skip Opening": its own small layer, shown while it stands `alone` or with the bars */
export function SkipPill({ bars, covered, alone, still, place, height, small, label, text, onSkip, onTouchStart }: {
    /** a window of the player stands open */
    covered: boolean
    bars: BarsStore, alone: boolean, still: boolean, place: { left: number, bottom: number }, height: number, small: boolean, label: string, text: string, onSkip: () => void, onTouchStart: () => void
}) {
    const barsShown = useBarsShown(bars)
    const shown = !covered && (alone || barsShown)
    const fade = useAnimatedStyle(() => ({
        opacity: withTiming(shown ? 1 : 0, { duration: still ? 0 : shown ? BAR_IN_MS : BAR_OUT_MS, easing: BAR_EASE }),
    }), [shown, still])
    return (
        <Animated.View entering={still ? undefined : POP_IN} exiting={still ? undefined : POP_OUT} pointerEvents="box-none" style={{ position: "absolute", ...place }}>
            <Animated.View pointerEvents={shown ? "box-none" : "none"} importantForAccessibility={shown ? "auto" : "no-hide-descendants"} onTouchStart={onTouchStart} style={fade}>
                <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onSkip} hitSlop={barButtonHitSlop(height)}
                    className={cn("justify-center rounded-full border border-white/25 bg-black/70 active:bg-black/85", small ? "px-3" : "px-4")} style={{ height }}>
                    <Text numberOfLines={1} className="font-semibold text-white" style={{ fontSize: small ? 13 : 14 }}>{text}</Text>
                </Pressable>
            </Animated.View>
        </Animated.View>
    )
}

// Material "replay" / "forward" arrows with the seconds inside
const SEEK_BACK_PATH = "M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"

const SEEK_FORWARD_PATH = "M18 13c0 3.31-2.69 6-6 6s-6-2.69-6-6 2.69-6 6-6v4l5-5-5-5v4c-4.42 0-8 3.58-8 8s3.58 8 8 8 8-3.58 8-8h-2z"

function CenterSeek({ seconds, size, onSeek }: { seconds: number, size: number, onSeek: (seconds: number) => void }) {
    const t = useTr()
    const back = seconds < 0
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={back ? t(`Back ${-seconds} seconds`, `${-seconds} Sekunden zurück`) : t(`Forward ${seconds} seconds`, `${seconds} Sekunden vor`)}
            onPress={() => onSeek(seconds)}
            hitSlop={barButtonHitSlop(size)}
            // A quiet dark disc keeps the white arrow readable on a bright scene (the play button has its own)
            className="items-center justify-center rounded-full bg-black/30 active:bg-black/45"
            style={({ pressed }) => ({ width: size, height: size, transform: [{ scale: pressed ? 0.92 : 1 }] })}
        >
            <Svg width={size * 0.64} height={size * 0.64} viewBox="0 0 24 24">
                <Path d={back ? SEEK_BACK_PATH : SEEK_FORWARD_PATH} fill="#fff" />
                <SvgText x="12" y="15.4" fontSize="6.5" fontWeight="700" fill="#fff" textAnchor="middle">{Math.abs(seconds)}</SvgText>
            </Svg>
        </Pressable>
    )
}

export function PlayPauseIcon({ playing, size, color = "#fff" }: { playing: boolean, size: number, color?: string }) {
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            {playing
                ? <><Path d="M7.25 5h1.75a1.25 1.25 0 0 1 1.25 1.25v11.5A1.25 1.25 0 0 1 9 19H7.25A1.25 1.25 0 0 1 6 17.75V6.25A1.25 1.25 0 0 1 7.25 5z" fill={color} /><Path d="M15 5h1.75A1.25 1.25 0 0 1 18 6.25v11.5A1.25 1.25 0 0 1 16.75 19H15a1.25 1.25 0 0 1-1.25-1.25V6.25A1.25 1.25 0 0 1 15 5z" fill={color} /></>
                : <Path d="M8.5 5.65v12.7a1 1 0 0 0 1.53.85l10.16-6.35a1 1 0 0 0 0-1.7L10.03 4.8a1 1 0 0 0-1.53.85z" fill={color} />}
        </Svg>
    )
}

/** A way out of an error over the picture; `main` is the first one to try */
export function ErrorButton({ text, main, onPress }: { text: string, main?: boolean, onPress: () => void }) {
    return (
        <Pressable accessibilityRole="button" onPress={onPress} className={main ? "min-h-12 justify-center rounded-full bg-white px-5 active:bg-white/80" : "min-h-12 justify-center rounded-full bg-white/15 px-5 active:bg-white/25"}>
            <Text className={main ? "font-semibold text-black" : "font-semibold text-white"}>{text}</Text>
        </Pressable>
    )
}

/** What went wrong, over the whole picture; the buttons come from the player, "Close" is always the last. */
export function ErrorCard({ text, small, onClose, children }: { text: string | null, small: boolean, onClose: () => void, children: React.ReactNode }) {
    const t = useTr()
    return (
        <View className={small ? "absolute inset-0 items-center justify-center gap-3 bg-black/80 px-4" : "absolute inset-0 items-center justify-center gap-4 bg-black/80 px-8"}>
            <Text accessibilityLiveRegion="polite" className="text-center text-[15px] text-white">{text}</Text>
            <View className="flex-row flex-wrap justify-center gap-2">
                {children}
                {small ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Close", "Schließen")} onPress={onClose} className="h-12 w-12 items-center justify-center rounded-full bg-white/15 active:bg-white/25">
                        <X size={20} color="#fff" />
                    </Pressable>
                ) : <ErrorButton text={t("Close", "Schließen")} onPress={onClose} />}
            </View>
        </View>
    )
}

/** The auto next countdown with "Cancel" and "Play now" */
export function CountdownPill({ seconds, still, place, onCancel, onPlayNow }: {
    seconds: number, still: boolean, place: { right: number, bottom: number }, onCancel: () => void, onPlayNow: () => void
}) {
    const t = useTr()
    return (
        <Animated.View entering={still ? undefined : POP_IN} exiting={still ? undefined : POP_OUT} className="absolute flex-row items-center gap-2 rounded-full bg-black/70 py-1.5 pl-4 pr-1.5"
            style={place}>
            <Text className="text-sm font-semibold text-white">{t(`Next episode in ${seconds}`, `Nächste Folge in ${seconds}`)}</Text>
            {/* 36dp pills, 48dp to touch */}
            <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={6} className="rounded-full px-3 py-2 active:bg-white/15">
                <Text className="text-sm text-white/80">{t("Cancel", "Abbrechen")}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={onPlayNow} hitSlop={6} className="rounded-full bg-white px-3 py-2 active:bg-white/80">
                <Text className="text-sm font-semibold text-black">{t("Play now", "Jetzt abspielen")}</Text>
            </Pressable>
        </Animated.View>
    )
}

/** Back, play or pause, forward */
export function CenterButtons({ sizes, playing, spinning, back, forward, onSeek, onTogglePlay }: {
    sizes: { seek: number, play: number, playIcon: number }, playing: boolean, spinning: boolean, back: number, forward: number, onSeek: (seconds: number) => void, onTogglePlay: () => void
}) {
    const t = useTr()
    return (
        <>
            <CenterSeek seconds={-seekStep(back, SEEK_BACK_SECONDS)} size={sizes.seek} onSeek={onSeek} />
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={playing ? t("Pause", "Pause") : t("Play", "Abspielen")}
                onPress={onTogglePlay}
                className="items-center justify-center rounded-full border border-white/20 bg-black/40 active:bg-black/55"
                style={({ pressed }) => ({ width: sizes.play, height: sizes.play, transform: [{ scale: pressed ? 0.92 : 1 }] })}
            >
                {!spinning && <PlayPauseIcon playing={playing} size={sizes.playIcon} />}
            </Pressable>
            <CenterSeek seconds={seekStep(forward, SEEK_FORWARD_SECONDS)} size={sizes.seek} onSeek={onSeek} />
        </>
    )
}

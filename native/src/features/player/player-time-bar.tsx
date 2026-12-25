import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import React from "react"
import { type PlayerTimeStore, usePlayerTime } from "./logic/player-time"
import { Pressable, View } from "react-native"
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue } from "react-native-reanimated"
import type { TimeBarPiece } from "./logic/player-menu-logic"
import { PICTURE_TEXT_SHADOW } from "./torrent-stream-overlay"
import { formatTime, SCRUB_IDLE, type ScrubState, scrubDown, scrubMove, scrubUp } from "./logic/player-logic"

// the time over the picture: a soft dark shadow under the white digits
const TIME_SHADOW = PICTURE_TEXT_SHADOW

/** The time beside the bar, drawn again only when its text changes */
function LiveTimeText({ timeStore, duration, remainingMode }: { timeStore: PlayerTimeStore, duration: number, remainingMode: boolean }) {
    return usePlayerTime(timeStore, time => remainingMode ? `-${formatTime(duration - time.position)}` : formatTime(time.position))
}

/**
 * Scrubs only after 10 px sideways; a cancelled touch never moves the video. The bar's progress, buffer, thumb and scrub label move on the UI thread (shared values), so neither the
 * player's 500 ms ticks nor a drag draw it again in React; only the scrub label's text changes, once per second shown.
 */
export function TimeBar({ timeStore, duration, pieces, highlight, track, thumbSize, onTouchDown, onScrubStart, onScrubEnd }: {
    timeStore: PlayerTimeStore
    duration: number
    pieces: TimeBarPiece[]
    highlight: boolean
    track: number
    thumbSize: number
    onTouchDown: () => void
    onScrubStart: () => void
    onScrubEnd: (target: number | null) => void
}) {
    const colors = useThemeColors()
    const t = useTr()
    // Touch moves arrive faster than React re-renders: the handlers read the latest state from the ref (with only the
    // state, the first moves saw "idle" and a drag never scrubbed – S22)
    const scrubRef = React.useRef<ScrubState>(SCRUB_IDLE)
    const width = React.useRef(0)
    const barWidth = useSharedValue(0)
    const position = useSharedValue(timeStore.get().position)
    const buffered = useSharedValue(timeStore.get().buffered)
    const scrubbing = useSharedValue(0)
    const scrubRatio = useSharedValue(0)
    const [label, setLabel] = React.useState<string | null>(null)
    const labelRef = React.useRef<string | null>(null)
    const showLabel = (text: string | null) => {
        if (text === labelRef.current) return
        labelRef.current = text
        setLabel(text)
    }
    React.useEffect(() => {
        const read = () => {
            const time = timeStore.get()
            position.set(time.position)
            buffered.set(time.buffered)
        }
        read()
        return timeStore.subscribe(read)
    }, [timeStore, position, buffered])
    // TalkBack: the value in 10 s steps (a value per tick would announce all the time)
    const spoken = usePlayerTime(timeStore, time => Math.floor(time.position / 10) * 10)
    const setScrub = (next: ScrubState) => {
        scrubRef.current = next
        if (next.phase === "scrubbing") {
            scrubRatio.set(next.ratio)
            scrubbing.set(1)
            showLabel(formatTime(next.ratio * duration))
        } else {
            scrubbing.set(0)
            showLabel(null)
        }
    }
    const step = (seconds: number) => {
        if (duration <= 0) return
        onTouchDown()
        onScrubEnd(Math.min(duration, Math.max(0, timeStore.get().position + seconds)))
    }
    const thumbStyle = useAnimatedStyle(() => {
        const on = scrubbing.get() === 1
        const ratio = on ? scrubRatio.get() : duration > 0 ? Math.min(1, Math.max(0, position.get() / duration)) : 0
        return { transform: [{ translateX: ratio * barWidth.get() - thumbSize / 2 }, { scale: on ? 1.35 : 1 }] }
    }, [duration, thumbSize])
    const labelStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: scrubRatio.get() * barWidth.get() - 28 }],
    }))

    return (
        <View
            className="h-11 flex-1 justify-center"
            // 44dp high, 48dp to touch
            hitSlop={{ top: 4 }}
            style={{ marginHorizontal: 14 }}
            onLayout={e => {
                width.current = e.nativeEvent.layout.width
                barWidth.set(e.nativeEvent.layout.width)
            }}
            onStartShouldSetResponder={() => duration > 0}
            onResponderTerminationRequest={() => scrubRef.current.phase !== "scrubbing"}
            onResponderGrant={e => {
                onTouchDown()
                setScrub(scrubDown(e.nativeEvent.locationX, e.nativeEvent.locationY))
            }}
            onResponderMove={e => {
                const current = scrubRef.current
                const next = scrubMove(current, e.nativeEvent.locationX, e.nativeEvent.locationY, width.current)
                if (next.phase === "scrubbing" && current.phase !== "scrubbing") onScrubStart()
                setScrub(next)
            }}
            onResponderRelease={e => {
                const target = scrubUp(scrubRef.current, e.nativeEvent.locationX, width.current, duration)
                setScrub(SCRUB_IDLE)
                onScrubEnd(target)
            }}
            onResponderTerminate={() => {
                setScrub(SCRUB_IDLE)
                onScrubEnd(null)
            }}
            accessibilityRole="adjustable"
            accessibilityLabel={t("Playback position", "Wiedergabeposition")}
            accessibilityValue={{ min: 0, max: Math.round(duration), now: spoken, text: `${formatTime(spoken)} / ${formatTime(duration)}` }}
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            onAccessibilityAction={e => step(e.nativeEvent.actionName === "increment" ? 10 : -10)}
        >
            {/* one rounded piece per chapter, 3 px apart: track, buffer, progress */}
            <View pointerEvents="none" className="flex-row" style={{ height: track }}>
                {pieces.map((piece, i) => (
                    <TimeBarPieceView key={piece.start} piece={piece} first={i === 0} duration={duration} highlight={highlight}
                        position={position} buffered={buffered} scrubbing={scrubbing} scrubRatio={scrubRatio} accent={colors.smAccent} />
                ))}
            </View>
            <Animated.View pointerEvents="none" className="absolute left-0 rounded-full"
                style={[{ width: thumbSize, height: thumbSize, backgroundColor: colors.smAccent }, thumbStyle]} />
            {label !== null && (
                <Animated.View pointerEvents="none" className="absolute left-0 rounded-md bg-black/70 px-2 py-1" style={[{ bottom: 40 }, labelStyle]}>
                    <Text className="text-sm text-white">{label}</Text>
                </Animated.View>
            )}
        </View>
    )
}

/** A chapter's piece of the time bar: its buffer and progress fills scale on the UI thread (no width, no layout) */
function TimeBarPieceView({ piece, first, duration, highlight, position, buffered, scrubbing, scrubRatio, accent }: {
    piece: TimeBarPiece, first: boolean, duration: number, highlight: boolean, accent: string
    position: SharedValue<number>, buffered: SharedValue<number>, scrubbing: SharedValue<number>, scrubRatio: SharedValue<number>
}) {
    const span = Math.max(piece.end - piece.start, 0.001)
    const total = Math.max(duration, 0.001)
    const bufferStyle = useAnimatedStyle(() => {
        const ratio = duration > 0 ? Math.min(1, buffered.get() / duration) : 0
        return { transform: [{ scaleX: Math.min(1, Math.max(0, (ratio * total - piece.start) / span)) }] }
    }, [duration, piece.start, span, total])
    const progressStyle = useAnimatedStyle(() => {
        const ratio = scrubbing.get() === 1 ? scrubRatio.get() : duration > 0 ? position.get() / duration : 0
        return { transform: [{ scaleX: Math.min(1, Math.max(0, (ratio * total - piece.start) / span)) }] }
    }, [duration, piece.start, span, total])
    return (
        <View className="h-full overflow-hidden rounded-lg"
            style={{ flexGrow: duration > 0 ? span : 1, flexBasis: 0, marginLeft: first ? 0 : 3,
                backgroundColor: highlight && piece.skip ? "rgba(253, 230, 138, 0.55)" : "rgba(255, 255, 255, 0.25)" }}>
            <Animated.View className="absolute inset-0 bg-white/25" style={[FILL_FROM_LEFT, bufferStyle]} />
            <Animated.View className="absolute inset-0" style={[FILL_FROM_LEFT, { backgroundColor: accent }, progressStyle]} />
        </View>
    )
}

const FILL_FROM_LEFT = { transformOrigin: "left center" } as const

/** Elapsed or remaining time. No "0:00 / 0:00" before the length is known; its place stays. */
export function TimeTextButton({ timeStore, duration, remainingMode, fontSize, onPress }: {
    timeStore: PlayerTimeStore, duration: number, remainingMode: boolean, fontSize: number, onPress: () => void
}) {
    const t = useTr()
    return (
        <Pressable accessibilityRole="button" onPress={onPress} disabled={!duration} importantForAccessibility={duration ? "auto" : "no-hide-descendants"}
            accessibilityHint={t("Switches between elapsed and remaining time", "Wechselt zwischen vergangener und verbleibender Zeit")}
            hitSlop={{ top: 4 }} className="h-full justify-center pl-1" style={{ opacity: duration ? 1 : 0 }}>
            {/* the episode's longest time holds the place, so the time bar never moves while the time runs */}
            <View>
                <Text className="font-semibold opacity-0" accessible={false} importantForAccessibility="no" style={{ fontSize, fontVariant: ["tabular-nums"] }}>
                    {`-${formatTime(duration || 600)} / ${formatTime(duration || 600)}`}
                </Text>
                {/* a shadow keeps the white time readable on a bright picture */}
                <Text numberOfLines={1} className="absolute left-0 right-0 top-0 font-semibold text-white" style={{ fontSize, fontVariant: ["tabular-nums"], ...TIME_SHADOW }}>
                    <LiveTimeText timeStore={timeStore} duration={duration} remainingMode={remainingMode} />
                    <Text className="font-medium text-white/80" style={{ fontSize, ...TIME_SHADOW }}> / {formatTime(duration)}</Text>
                </Text>
            </View>
        </Pressable>
    )
}

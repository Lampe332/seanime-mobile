import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { partClass } from "@/lib/theme/glass-parts"
import { Muted, Text } from "@/components/ui/text/text"
import { haptic } from "@/lib/feedback"
import { DURATION, MOTION_EASE_OUT } from "@/lib/motion"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import * as SwitchPrimitive from "@rn-primitives/switch"
import React from "react"
import { Pressable, View } from "react-native"
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated"

/*
 * `.ps-toggle` (phone-screen.css): a 48×28 track with a 20dp knob. Off: control surface with a hairline ring and a muted
 * knob; on: the accent track and a white knob 20dp to the right. The knob slides on the strong ease-out in 180 ms
 * (transform); the colours follow in the same time. Reanimated moves only position and opacity: the colours are plain styles
 * of two layers that cross-fade, so a new palette shows at once.
 * Light mode (Kritik 23, iOS 27): a white knob with a soft shadow in both states on a #E9E9EA track; on is the accent.
 */
const LIGHT_TRACK = "#E9E9EA"
const LIGHT_KNOB_SHADOW = "0px 2px 4px 0px rgba(0,0,0,0.18), 0px 0px 1px 0px rgba(0,0,0,0.12)"
const KNOB_TRAVEL = 20
const TOGGLE_EASING = Easing.bezier(...MOTION_EASE_OUT)

export type SwitchProps = {
    checked: boolean
    onCheckedChange: (checked: boolean) => void
    disabled?: boolean
    accessibilityLabel?: string
    className?: string
}

export function Switch({ checked, onCheckedChange, disabled, accessibilityLabel, className }: SwitchProps) {
    const colors = useThemeColors()
    // glass (package 4c): off a tinted track, on the one accent without glow (Kritik 6)
    const glass = useGlassParts()
    const light = usePalette().mode === "light"
    const progress = useDerivedValue(() => withTiming(checked ? 1 : 0, {
        duration: DURATION.toggle,
        easing: TOGGLE_EASING,
        reduceMotion: ReduceMotion.System,
    }), [checked])
    const onStyle = useAnimatedStyle(() => ({ opacity: progress.get() }))
    const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: progress.get() * KNOB_TRAVEL }] }))
    return (
        <SwitchPrimitive.Root
            hitSlop={10}
            checked={checked}
            onCheckedChange={value => {
                // every switch of the app ticks when it is flipped (lib/feedback.ts in the web app)
                haptic("tick")
                onCheckedChange(value)
            }}
            disabled={disabled}
            accessibilityLabel={accessibilityLabel}
            className={cn("h-7 w-12", disabled && "opacity-60", className)}
        >
            <View className="h-7 w-12 rounded-full border" style={light ? { backgroundColor: LIGHT_TRACK, borderColor: "transparent" }
                : glass ? { ...glass.track, borderColor: "transparent" } : { backgroundColor: colors.smSurfaceControl, borderColor: colors.smLineStrong }} />
            <Animated.View className="absolute inset-0 rounded-full border" style={[glass || light ? { backgroundColor: colors.smAccentStrong, borderColor: "transparent" }
                : { backgroundColor: colors.smAccentStrong, borderColor: colors.smAccentClear }, onStyle]} />
            <SwitchPrimitive.Thumb asChild>
                <Animated.View style={[knobStyle, light && { boxShadow: LIGHT_KNOB_SHADOW }]} className="absolute left-1 top-1 h-5 w-5 rounded-full">
                    <View className="absolute inset-0 rounded-full" style={{ backgroundColor: light ? "#FFFFFF" : colors.smTextMuted }} />
                    <Animated.View className="absolute inset-0 rounded-full bg-white" style={onStyle} />
                </Animated.View>
            </SwitchPrimitive.Thumb>
        </SwitchPrimitive.Root>
    )
}

/**
 * `.ps-check`: a whole row toggles (min 52dp, label and optional note left, the switch right); pressed, the row lights up.
 */
export function SwitchRow({ label, description, checked, onCheckedChange, disabled, className, plain }: {
    label: string
    description?: string
    checked: boolean
    onCheckedChange: (checked: boolean) => void
    disabled?: boolean
    className?: string
    /** between rows that are not glass (the reader's settings): no glass pane of its own */
    plain?: boolean
}) {
    const parts = useGlassParts()
    const glass = plain ? null : parts
    return (
        <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked, disabled: !!disabled }}
            accessibilityLabel={label}
            disabled={disabled}
            onPress={() => {
                haptic("tick")
                onCheckedChange(!checked)
            }}
            style={glass?.carrier}
            className={cn(partClass(!!glass, "switchRow"),
                disabled && "opacity-60", className)}
        >
            <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-[15px]">{label}</Text>
                {!!description && <Muted className="leading-[19px]">{description}</Muted>}
            </View>
            <View pointerEvents="none">
                {/* the row already dims as a whole; the switch would dim twice */}
                <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} className={disabled ? "opacity-100" : undefined} />
            </View>
        </Pressable>
    )
}

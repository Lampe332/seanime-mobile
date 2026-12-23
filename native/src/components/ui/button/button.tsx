import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { partClass } from "@/lib/theme/glass-parts"
import { Text } from "@/components/ui/text/text"
import { usePressScale } from "@/components/ui/core/press"
import { buttonAccessibility } from "./button-accessibility"
import { cva, type VariantProps } from "class-variance-authority"
import React from "react"
import { ActivityIndicator, Pressable, type PressableProps, View } from "react-native"
import Animated from "react-native-reanimated"
import { useThemeColors } from "@/lib/theme/appearance"
import type { ThemeColors } from "@/lib/theme/tokens"

/*
 * The phone kit's buttons (phone-screen.css): `.ps-primary` (brand fill), `.ps-secondary` (control surface),
 * `.ps-text-action` (accent text), `.ps-icon-button` (48dp round icon). All are at least 48dp tall, pills, and give way
 * to scale .97 on press (motion.css) while their colour changes at once.
 */
const ButtonAnatomy = {
    root: cva("flex-row items-center justify-center gap-2 rounded-full", {
        variants: {
            intent: {
                primary: "bg-brand-500 active:bg-brand-600 px-5",
                secondary: "px-5",
                danger: "bg-sm-danger px-5",
                text: "px-2 active:bg-sm-surface-control",
                icon: "w-12 h-12",
            },
            size: {
                md: "min-h-12",
                lg: "min-h-[52px]",
            },
            disabled: { true: "opacity-50" },
        },
        compoundVariants: [{ intent: "icon", size: "md", className: "min-h-12" }],
        defaultVariants: { intent: "primary", size: "md" },
    }),
    label: cva("text-[15px] text-center", {
        variants: {
            intent: {
                primary: "text-white font-semibold",
                secondary: "text-sm-text font-semibold",
                danger: "text-sm-on-danger font-semibold",
                text: "text-sm-accent font-semibold",
                icon: "text-sm-text-muted",
            },
        },
        defaultVariants: { intent: "primary" },
    }),
}

const SPINNER_COLOR = { primary: "onBrand", secondary: "smText", danger: "smOnDanger", icon: "smTextMuted" } as const satisfies Record<string, keyof ThemeColors>

export type ButtonProps = Omit<PressableProps, "children"> & VariantProps<typeof ButtonAnatomy.root> & {
    className?: string
    /** classes of the outer (scaling) view, e.g. flex-1 in a row of actions */
    wrapperClassName?: string
    labelClassName?: string
    children?: React.ReactNode
    leftIcon?: React.ReactNode
    rightIcon?: React.ReactNode
    loading?: boolean
    /** a long label may take this many lines instead of being cut (1) */
    labelLines?: number
}

/** The size a Button takes when it sets none: a sheet's footer makes its buttons 52dp (`.ps-sheet-actions > *`) */
export const ButtonSizeContext = React.createContext<"md" | "lg">("md")

export function Button(props: ButtonProps) {
    const colors = useThemeColors()
    const contextSize = React.useContext(ButtonSizeContext)
    const { intent = "primary", size = contextSize, className, wrapperClassName, labelClassName, children, leftIcon, rightIcon, loading, labelLines = 1, disabled, onPressIn, onPressOut, accessibilityLabel, style, ...rest } = props
    // `Save ({n} / {total})` comes as several parts: they are one label too
    const parts = React.Children.toArray(children)
    const text = parts.length > 0 && parts.every(part => typeof part === "string" || typeof part === "number") ? parts.join("") : null
    const isDisabled = !!disabled || !!loading
    const resolvedIntent = intent ?? "primary"
    // glass (package 4c): secondary is a tinted small part, the icon button a header disc; primary stays filled
    const glass = useGlassParts()
    // Liquid (package 6): the glass buttons (secondary, icon) swell on a press; the filled primary gives way as before
    const { animatedStyle, pressIn, pressOut } = usePressScale(undefined, !!glass && (resolvedIntent === "secondary" || resolvedIntent === "icon"))
    const glassStyle = glass && resolvedIntent === "secondary" ? glass.small : glass && resolvedIntent === "icon" ? glass.head : null
    const offOnly = resolvedIntent === "secondary" ? partClass(!!glass, "buttonSecondary") : resolvedIntent === "icon" ? partClass(!!glass, "buttonIcon") : null
    return (
        <Animated.View style={animatedStyle} className={wrapperClassName}>
            <Pressable
                accessibilityRole="button"
                {...buttonAccessibility({ label: accessibilityLabel, children, disabled: isDisabled, loading: !!loading })}
                disabled={isDisabled}
                onPressIn={e => {
                    pressIn()
                    onPressIn?.(e)
                }}
                onPressOut={e => {
                    pressOut()
                    onPressOut?.(e)
                }}
                className={cn(ButtonAnatomy.root({ intent, size, disabled: isDisabled }), offOnly, className)}
                style={glassStyle && typeof style !== "function" ? [glassStyle, style] : style}
                {...rest}
            >
                {loading ? <ActivityIndicator size="small" color={resolvedIntent === "text" ? colors.smAccent : colors[SPINNER_COLOR[resolvedIntent]]} /> : leftIcon}
                {text !== null
                    ? <Text numberOfLines={labelLines} className={cn(ButtonAnatomy.label({ intent }), labelLines > 1 && "shrink", labelClassName)} style={glass && resolvedIntent === "secondary" ? { color: glass.label } : undefined}>{text}</Text>
                    : children ? <View>{children}</View> : null}
                {rightIcon}
            </Pressable>
        </Animated.View>
    )
}

import { useNavBarHeight } from "@/components/navigation/use-nav-items"
import { useReleaseFocusOnLeave } from "@/components/ui/core/page-focus"
import { choiceFill } from "@/components/shared/card-look"
import { cn } from "@/components/ui/core/styling"
import { useGlassParts } from "@/components/ui/glass/glass-surface"
import { partClass } from "@/lib/theme/glass-parts"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { accentInput } from "@/lib/theme/tokens"
import { usePalette, useThemeColors } from "@/lib/theme/appearance"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import Check from "lucide-react-native/icons/check"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import Search from "lucide-react-native/icons/search"
import X from "lucide-react-native/icons/x"
import React from "react"
import { Pressable, TextInput, type TextInputInstance, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

/*
 * Rows and small parts of the phone kit that the screens share beside the UI blocks:
 *   ActionRow   icon, label with note, a value or a chevron; tone attention (accent) or danger
 *   PickRow     a box (several) or a ring (one) on the left, the chosen one in the accent
 *   SearchField a 48dp pill with the search icon and a clear button
 *   Facts       label/value pairs in one block
 *   FloatStatus one status above the bottom bar (a scan), with its progress line
 */

/** AniList formats in the app language (media-labels.ts) */
export { FORMAT_LABELS } from "@/features/media/logic/media-labels"

export function RowGroup({ children, className }: { children: React.ReactNode, className?: string }) {
    return <View className={cn("gap-0.5 overflow-hidden rounded-surface", className)}>{children}</View>
}

export function ActionRow({ icon: Icon, label, note, value, chevron, trailing, tone, disabled, onPress }: {
    icon?: React.ComponentType<{ size?: number, color?: string }>
    label: string
    note?: string
    value?: string | number
    chevron?: boolean
    /** in place of the chevron, e.g. the ↗ of a link that leaves the app */
    trailing?: React.ReactNode
    tone?: "attention" | "danger"
    disabled?: boolean
    onPress?: () => void
}) {
    const colors = useThemeColors()
    const glass = useGlassParts()
    const iconColor = tone === "attention" ? colors.smAccent : tone === "danger" ? colors.smDanger : colors.smTextMuted
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={[label, value, note].filter(v => v !== undefined && v !== "").join(", ")}
            disabled={disabled || !onPress}
            onPress={onPress}
            style={glass?.carrier}
            className={cn(partClass(!!glass, "actionRow"), disabled && "opacity-60")}
        >
            {!!Icon && <Icon size={20} color={iconColor} />}
            <View className="min-w-0 flex-1 gap-0.5">
                <Text className={cn("text-[15px]", tone === "danger" && "text-sm-danger")}>{label}</Text>
                {!!note && <Muted className="leading-[19px]">{note}</Muted>}
            </View>
            {value !== undefined && value !== "" && (
                <Text className={cn("max-w-[45%] text-right text-sm font-semibold", tone === "attention" ? "text-sm-accent" : "text-sm-text-muted")}>{value}</Text>
            )}
            {chevron && <ChevronRight size={18} color={colors.smTextSubtle} />}
            {trailing}
        </Pressable>
    )
}

export function PickRow({ checked, radio, label, note, value, media, onPress }: {
    checked: boolean
    radio?: boolean
    label: string
    note?: string
    /** at the end of the row, such as a size */
    value?: string
    /** a small cover in front of the text */
    media?: React.ReactNode
    onPress: () => void
}) {
    return (
        <Pressable
            accessibilityRole={radio ? "radio" : "checkbox"}
            accessibilityState={{ checked }}
            accessibilityLabel={[label, value, note].filter(Boolean).join(", ")}
            onPress={onPress}
            className="min-h-[52px] w-full flex-row items-center gap-3.5 bg-sm-surface-raised px-4 py-2.5 active:bg-sm-surface-control"
        >
            <View
                className={cn("h-[22px] w-[22px] items-center justify-center", radio ? "rounded-full" : "rounded-[6px]",
                    checked && !radio ? "bg-sm-accent-strong" : "border-2",
                    checked ? "border-sm-accent-strong" : "border-sm-text-subtle")}
            >
                {checked && !radio && <Check size={16} color="#ffffff" strokeWidth={3} />}
                {checked && radio && <View className="h-2.5 w-2.5 rounded-full bg-sm-accent-strong" />}
            </View>
            {media}
            <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-[15px]">{label}</Text>
                {!!note && <Muted className="leading-[19px]">{note}</Muted>}
            </View>
            {!!value && <Text className={cn("text-[15px]", checked ? "font-semibold" : "text-sm-text-muted")} style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>}
        </Pressable>
    )
}

export function SearchField({ value, onChangeText, placeholder, inputRef, onSubmit, onFocus, autoFocus }: {
    value: string
    onChangeText: (value: string) => void
    placeholder: string
    inputRef?: React.Ref<TextInputInstance>
    /** the keyboard's search key (Enter) */
    onSubmit?: () => void
    /** e.g. scroll the field to the top, so the hits show above the keyboard (My lists) */
    onFocus?: () => void
    /** takes the focus as it mounts (Search opened by a magnifier) */
    autoFocus?: boolean
}) {
    const t = useTr()
    // the field lets go of the keyboard when its page is left (page-focus.ts); the caller's ref gets the same field
    const colors = useThemeColors()
    const own = React.useRef<TextInputInstance>(null)
    useReleaseFocusOnLeave(own)
    const glass = useGlassParts()
    React.useImperativeHandle(inputRef, () => own.current!, [])
    return (
        <View className={partClass(!!glass, "searchField")} style={glass?.small}>
            <View className="pl-4 pr-2.5"><Search size={18} color={colors.smTextSubtle} /></View>
            <TextInput {...accentInput}
                ref={own}
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                placeholderTextColor={colors.smTextSubtle}
                accessibilityLabel={placeholder}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                onSubmitEditing={onSubmit}
                onFocus={onFocus}
                autoFocus={autoFocus}
                numberOfLines={1}
                // Arabic too starts at the magnifier: the layout stays left to right
                textAlign="left"
                className="min-h-12 flex-1 font-sans text-base text-sm-text"
            />
            {!!value && (
                <Pressable accessibilityRole="button" accessibilityLabel={t("Clear", "Leeren")} onPress={() => onChangeText("")}
                    className="h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
                    <X size={18} color={colors.smTextMuted} />
                </Pressable>
            )}
        </View>
    )
}

export function Facts({ items }: { items: { label: string, value: React.ReactNode, note?: string }[] }) {
    return (
        <View className="gap-0.5 overflow-hidden rounded-surface">
            {items.map(item => (
                <View key={item.label} className="flex-row flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 bg-sm-surface-raised px-4 py-3">
                    <Text className="text-sm text-sm-text-muted">{item.label}</Text>
                    <View className="ml-auto items-end">
                        {typeof item.value === "string" || typeof item.value === "number"
                            ? <Text className="text-right text-base font-semibold">{item.value}</Text>
                            : item.value}
                        {!!item.note && <Text className="text-xs text-sm-text-subtle">{item.note}</Text>}
                    </View>
                </View>
            ))}
        </View>
    )
}

/**
 * PhoneChips "wrap": chips that wrap to the next line, several or one chosen; the chosen ones in the
 * accent, with a check when `showCheck`.
 */
export function Choices({ label, chips, selected, onToggle, showCheck, quiet, onRaised }: {
    label: string
    /** `count` shows quietly after the label (My lists: titles of the shown list with that value) */
    chips: { value: string, label: string, count?: number }[]
    selected: string[]
    onToggle: (value: string) => void
    showCheck?: boolean
    /** chips without hits in the shown list (`.pl-chips-quiet`): sunken and subtler until chosen */
    quiet?: boolean
    /** chips inside a raised block (the settings' `.pst-chips`): unchosen ones on the control surface */
    onRaised?: boolean
}) {
    const colors = useThemeColors()
    const { isTablet } = useTabletLayout()
    return (
        <View accessibilityRole="none" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
            {chips.map(chip => {
                const pressed = selected.includes(chip.value)
                return (
                    <Pressable key={chip.value} accessibilityRole="togglebutton" accessibilityState={{ checked: pressed }}
                        accessibilityLabel={chip.count === undefined ? chip.label : `${chip.label}, ${chip.count}`}
                        onPress={() => onToggle(chip.value)}
                        className={cn("min-h-12 flex-row items-center gap-1.5 rounded-full px-3.5",
                            pressed ? "bg-sm-accent-soft active:bg-sm-surface-control" : choiceFill({ tablet: isTablet, quiet, onRaised }))}>
                        {showCheck && pressed && <Check size={16} color={colors.smAccent} strokeWidth={2.5} />}
                        <Text className={cn("text-sm", pressed ? "font-semibold text-sm-accent" : quiet ? "font-medium text-sm-text-subtle" : "font-medium text-sm-text-muted")}>{chip.label}</Text>
                        {chip.count !== undefined && <Text className={cn("text-sm", pressed ? "font-semibold text-sm-accent" : "text-sm-text-subtle")}
                            style={{ fontVariant: ["tabular-nums"] }}>{chip.count}</Text>}
                    </Pressable>
                )
            })}
        </View>
    )
}

/** A failed block, one sentence and its text actions (try again, a way around) */
export function Notice({ text, children }: { text: string, children?: React.ReactNode }) {
    return (
        <View accessibilityRole="alert" className="gap-1 rounded-surface bg-sm-surface-raised px-4 pb-1 pt-4">
            <Text className="text-[15px] leading-[22.5px]">{text}</Text>
            {children ? <View className="-mx-2 flex-row flex-wrap gap-x-4">{children}</View> : <View className="h-3" />}
        </View>
    )
}

/** The accent text button of a head or a notice */
export function TextAction({ label, onPress, disabled, expanded, accessibilityLabel, brand }: {
    label: string
    /** in light the accent itself (brand 500, "See all"); on dark ground that falls under 4.5:1, so there the accent text */
    brand?: boolean
    onPress: () => void
    disabled?: boolean
    expanded?: boolean
    /** when the label alone is unclear ("Clear" → "Clear genres") */
    accessibilityLabel?: string
}) {
    const light = usePalette().mode === "light"
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: !!disabled, expanded }} disabled={disabled} onPress={onPress}
            className={cn("min-h-12 justify-center rounded-full px-2 active:bg-sm-surface-control", disabled && "opacity-50")}>
            <Text className={cn("text-[15px] font-semibold", brand && light ? "text-brand-500" : "text-sm-accent")}>{label}</Text>
        </Pressable>
    )
}

/** Row bones: the shape of a list that is still loading */
export function LoadingRows({ label, count = 4 }: { label: string, count?: number }) {
    return (
        <View accessibilityRole="progressbar" accessibilityLabel={label} className="gap-3">
            {Array.from({ length: count }, (_, i) => <View key={i} className="h-[76px] rounded-surface-sm bg-sm-surface-raised" />)}
        </View>
    )
}

/** Above the phone's bottom bar (tablet: at the foot of the content beside the rail); hidden while a sheet covers the page. */
export function FloatStatus({ text, detail, progress, children }: { text: string, detail?: string, progress?: number, children?: React.ReactNode }) {
    const insets = useSafeAreaInsets()
    const barHeight = useNavBarHeight()
    const { rail } = useTabletLayout()
    const colors = useThemeColors()
    const light = usePalette().mode === "light"
    return (
        <View
            accessibilityRole="progressbar"
            accessibilityLabel={detail ? `${text}, ${detail}` : text}
            style={{ bottom: (rail ? 16 : barHeight + 12) + insets.bottom, shadowColor: light ? colors.smShadowStrong : "#000", shadowOpacity: light ? 1 : 0.5, shadowRadius: 16, elevation: 12 }}
            className="absolute left-4 right-4 max-w-[512px] self-center flex-row items-center gap-3 rounded-surface bg-sm-surface-control py-2 pl-4 pr-2 min-h-14"
        >
            <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-sm leading-[20px]">{text}</Text>
                {!!detail && <Muted numberOfLines={1}>{detail}</Muted>}
            </View>
            {children}
            {progress != null && (
                <View className="absolute bottom-0 left-4 right-4 h-[3px] overflow-hidden rounded-full bg-sm-line-strong">
                    <View style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} className="h-full bg-sm-accent-strong" />
                </View>
            )}
        </View>
    )
}

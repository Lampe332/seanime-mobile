import { type MenuOption, optionText } from "../logic/player-menu-logic"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { Slider } from "@/components/ui/slider/slider"
import { useTr } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import type { StreamChoice } from "@/features/onlinestream/logic/onlinestream-source"
import Check from "lucide-react-native/icons/check"
import ChevronLeft from "lucide-react-native/icons/chevron-left"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import XIcon from "lucide-react-native/icons/x"
import React from "react"
import { Pressable, ScrollView, View } from "react-native"
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated"
import { useRealWindow } from "../logic/page-window"
import { sliderFromVolume, volumeFromSlider } from "../player-volume"
import { CARD_PAD, CHIP_FONT, CHIP_GAP, chipColumns, WINDOW_HEAD } from "../logic/player-window-layout"

export type RoundButtonProps = { icon: Icon, label: string, disabled: boolean, onPress: () => void }

/** One step down or up */
export function RoundButton({ icon: StepIcon, label, disabled, onPress }: RoundButtonProps) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
            className="size-12 items-center justify-center active:opacity-60" style={disabled ? { opacity: 0.4 } : undefined}>
            <View className="size-9 items-center justify-center rounded-full bg-sm-surface-control"><StepIcon size={18} color={colors.smText} /></View>
        </Pressable>
    )
}

/** A value to tap, 36dp high in its 48dp; the chosen one is tinted with an accent line. Without `checked` it is a button */
export function Chip({ name, label, checked, disabled, style, onPress }: {
    name: string
    label: string
    checked?: boolean
    disabled?: boolean
    style?: { flex?: number, flexGrow?: number, width?: number }
    onPress: () => void
}) {
    const colors = useThemeColors()
    const choice = checked !== undefined
    return (
        <Pressable accessibilityRole={choice ? "radio" : "button"} accessibilityState={choice ? { checked, disabled: !!disabled } : { disabled: !!disabled }}
            accessibilityLabel={label} disabled={disabled} onPress={onPress} className="h-12 justify-center active:opacity-60" style={[{ minWidth: 40 }, style]}>
            <View className={cn("h-9 items-center justify-center rounded-lg", checked ? "bg-sm-accent-soft" : "bg-sm-surface-control")}
                style={{ borderWidth: 1.5, borderColor: checked ? colors.smAccentStrong : "transparent", paddingHorizontal: 6 }}>
                <Text numberOfLines={1} className={checked ? "font-semibold" : "font-medium"} style={{ fontSize: CHIP_FONT, fontVariant: ["tabular-nums"] }}>{name}</Text>
            </View>
        </Pressable>
    )
}

/** One of a few values in `width` dp: side by side, or in even columns where a word would be cut (chipColumns) */
export function ChipRow<T extends number>({ label, options, value, disabled, width, onChange }: {
    label: string
    options: { value: T, name: string }[]
    /** null = none of them is in effect */
    value: T | null
    disabled?: boolean
    width: number
    onChange: (value: T) => void
}) {
    const { fontScale } = useRealWindow()
    const columns = chipColumns(options.map(option => option.name), width, fontScale)
    const single = columns === options.length
    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} className={cn("flex-row", !single && "flex-wrap")} style={{ width, columnGap: CHIP_GAP }}>
            {options.map(option => (
                <Chip key={option.value} name={option.name} label={`${label}, ${option.name}`} checked={option.value === value} disabled={disabled}
                    style={single ? { flexGrow: 1 } : { width: Math.floor((width - CHIP_GAP * (columns - 1)) / columns) }} onPress={() => onChange(option.value)} />
            ))}
        </View>
    )
}

type Icon = React.ComponentType<{ size?: number, color?: string }>
const ROW = "min-h-12 w-full flex-row items-center gap-2 rounded-surface-sm px-3 py-1 active:bg-sm-surface-control"
const ROW_LABEL = "min-w-0 flex-1 text-[15px] leading-[19px]"
export const CARD = "overflow-hidden rounded-surface bg-sm-surface-raised"

/** Between two rows of a card; takes no height */
function Divider() {
    const colors = useThemeColors()
    return <View pointerEvents="none" className="absolute top-0" style={{ left: CARD_PAD, right: CARD_PAD, height: 1, backgroundColor: colors.smLine }} />
}

/** Rows of a card, a fine line between them */
export function Group({ children }: { children: React.ReactNode }) {
    return <>{React.Children.toArray(children).map((child, index) => <View key={index}>{child}{index > 0 && <Divider />}</View>)}</>
}

/** Above a card */
export function CardTitle({ children, className }: { children: React.ReactNode, className?: string }) {
    return <Text accessibilityRole="header" className={cn("mx-3 mb-1 mt-3 text-[13px] font-medium leading-[17px] text-sm-text-muted", className)}>{children}</Text>
}

/** What is changed most, as a field of its own: label, below it the value */
export function FieldButton({ label, value, onPress }: { label: string, value?: string, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress}
            className="w-full flex-row items-center gap-2 px-3 py-2 active:bg-sm-surface-control" style={{ minHeight: 60 }}>
            <View className="min-w-0 flex-1">
                <Text className="text-[13px] leading-[17px] text-sm-text-muted">{label}</Text>
                {!!value && <Text numberOfLines={1} className="text-[17px] font-semibold leading-[23px]" style={{ fontVariant: ["tabular-nums"] }}>{value}</Text>}
            </View>
            <ChevronRight size={16} color={colors.smTextSubtle} />
        </Pressable>
    )
}

/** A title of the window's columns */
export function ColumnTitle({ children, className }: { children: React.ReactNode, className?: string }) {
    return <Text accessibilityRole="header" numberOfLines={1} className={cn("min-w-0 pl-3 text-base font-semibold leading-[21px]", className)}>{children}</Text>
}

/** Opens a choice: its value and a chevron on the right */
export function LinkRow({ label, value, onPress }: { label: string, value?: string, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress} className={ROW}>
            <Text className={ROW_LABEL}>{label}</Text>
            {!!value && <Text numberOfLines={1} className="shrink-0 text-sm text-sm-text-muted" style={{ maxWidth: "45%", fontVariant: ["tabular-nums"] }}>{value}</Text>}
            <ChevronRight size={16} color={colors.smTextSubtle} />
        </Pressable>
    )
}

/** Does something at once; `chevron` = leads to a choice first */
export function ActionRow({ icon: RowIcon, label, disabled, chevron, onPress }: { icon: Icon, label: string, disabled?: boolean, chevron?: boolean, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} className={ROW} style={disabled ? { opacity: 0.6 } : undefined}>
            <RowIcon size={20} color={colors.smTextMuted} />
            <Text className={ROW_LABEL}>{label}</Text>
            {chevron && <ChevronRight size={16} color={colors.smTextSubtle} />}
        </Pressable>
    )
}

/** The whole row flips */
export function SwitchRow({ label, checked, onChange }: { label: string, checked: boolean, onChange: (value: boolean) => void }) {
    return (
        <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked }} onPress={() => onChange(!checked)} className={ROW}>
            <Text className={ROW_LABEL}>{label}</Text>
            <Toggle checked={checked} />
        </Pressable>
    )
}

export function Toggle({ checked }: { checked: boolean }) {
    const colors = useThemeColors()
    const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(checked ? 16 : 0, { duration: 150 }) }] }), [checked])
    return (
        <View style={{
            width: 38, height: 22, borderRadius: 999, padding: 3,
            backgroundColor: checked ? colors.smAccentStrong : colors.smSurfaceControl,
            borderWidth: checked ? 0 : 1, borderColor: colors.smLineStrong,
        }}>
            <Animated.View style={[{
                width: 16, height: 16, borderRadius: 999, marginTop: checked ? 0 : -1, marginLeft: checked ? 0 : -1,
                backgroundColor: checked ? "#fff" : colors.smTextMuted,
            }, thumb]} />
        </View>
    )
}

/** The player's own volume: linear in loudness, like the slider under the speaker */
export function VolumeRow({ value, onChange }: { value: number, onChange: (value: number) => void }) {
    const t = useTr()
    const level = sliderFromVolume(value, false)
    return (
        <View className="min-h-12 w-full flex-row items-center gap-2 px-3">
            <Text className="text-[15px] leading-[19px]" style={{ maxWidth: "45%" }}>{t("Volume", "Lautstärke")}</Text>
            <View className="min-w-0 flex-1">
                <Slider value={level} min={0} max={1} step={0.01} onValueChange={next => onChange(volumeFromSlider(next))} accessibilityLabel={t("Volume", "Lautstärke")} />
            </View>
            <Text numberOfLines={1} className="w-14 text-right text-sm text-sm-text-muted" style={{ fontVariant: ["tabular-nums"] }}>{Math.round(level * 100)} %</Text>
        </View>
    )
}

/** The height the open menu leaves a page (the surface's room inside its padding), set by PlayerMenu */
export const MenuRoom = React.createContext(0)

export function MenuScrollArea({ style, children }: { style: { flex?: number, flexShrink?: number, width?: number }, children: React.ReactNode }) {
    return (
        <ScrollView style={{ ...style, flexGrow: style.flex ? 1 : 0 }} nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} overScrollMode="never">
            {children}
        </ScrollView>
    )
}

/**
 * A page: its head (title, Back) stays on top, the rest scrolls under it in the page's own scroll area, which starts at
 * the top whenever the page opens (a new page is a new scroll area).
 */
export function MenuScroll({ head, children }: { head: React.ReactNode, children: React.ReactNode }) {
    const room = React.use(MenuRoom)
    return (
        <View style={{ maxHeight: room }}>
            {head}
            <MenuScrollArea style={{ flexShrink: 1 }}>{children}</MenuScrollArea>
        </View>
    )
}

/** A choice of the settings: Back with its title and the X, always in view above the rows */
export function Page({ title, onBack, onClose, children }: { title: string, onBack?: () => void, onClose: () => void, children: React.ReactNode }) {
    const colors = useThemeColors()
    const t = useTr()
    return (
        <MenuScroll head={
            <View className="flex-row items-center" style={{ minHeight: WINDOW_HEAD }}>
                {onBack ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t(`Back: ${title}`, `Zurück: ${title}`)} onPress={onBack} hitSlop={4}
                        className="min-h-10 min-w-0 flex-1 flex-row items-center rounded-lg px-1 active:bg-white/10">
                        <View className="w-8"><ChevronLeft size={20} color={colors.smText} /></View>
                        <Text className="min-w-0 flex-1 text-base font-semibold">{title}</Text>
                    </Pressable>
                ) : <ColumnTitle className="flex-1">{title}</ColumnTitle>}
                <CloseButton onPress={onClose} />
            </View>
        }>
            {children}
        </MenuScroll>
    )
}

export function CloseButton({ onPress }: { onPress: () => void }) {
    const colors = useThemeColors()
    const t = useTr()
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={t("Close", "Schließen")} onPress={onPress} hitSlop={4}
            className="size-10 items-center justify-center rounded-full active:bg-white/10">
            <XIcon size={20} color={colors.smText} />
        </Pressable>
    )
}

/** Rows two by two; `lines` = a fine line between them */
export function Pairs({ lines, children }: { lines?: boolean, children: React.ReactNode }) {
    return (
        <View className="flex-row flex-wrap">
            {React.Children.toArray(children).map((child, index) => <View key={index} style={{ width: "50%" }}>{child}{lines && index > 1 && <Divider />}</View>)}
        </View>
    )
}

/** The rows of a choice on their card: two by two where the window is wide */
export function Choices({ wide, children }: { wide?: boolean, children: React.ReactNode }) {
    return <View className={cn(CARD, "p-1")}>{wide ? <Pairs>{children}</Pairs> : children}</View>
}

/** The chosen one is tinted with a check at its end, as in the languages (TrackList) */
export function OptionRow({ checked, label, note, onPress }: { checked: boolean, label: string, note?: string, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked }} onPress={onPress}
            className={cn("min-h-12 flex-row items-center gap-1 rounded-surface-sm px-2 py-2", checked ? "bg-sm-accent-soft" : "active:bg-white/10")}>
            <View className="min-w-0 flex-1">
                <Text numberOfLines={2} className={checked ? "font-semibold" : "font-medium"}>{label}</Text>
                {!!note && <Text className="text-xs leading-[15px] text-sm-text-muted">{note}</Text>}
            </View>
            {checked && <Check size={18} color={colors.smAccent} />}
        </Pressable>
    )
}

/** A stream addon's stream: every line of its name and description, as the addon writes them */
export function StreamOptionRow({ checked, choice, onPress }: { checked: boolean, choice: StreamChoice, onPress: () => void }) {
    const colors = useThemeColors()
    return (
        <Pressable accessibilityRole="radio" accessibilityState={{ checked }} onPress={onPress}
            className={cn("min-h-12 flex-row items-center gap-2 rounded-surface-sm px-2 py-2.5", checked ? "bg-sm-accent-soft" : "active:bg-white/10")}>
            <View className="min-w-0 flex-1 gap-1">
                <Text className={checked ? "font-semibold" : "font-medium"}>{choice.name}</Text>
                {!!choice.description && <Text className="text-[13px] leading-[18px] text-sm-text-muted">{choice.description}</Text>}
            </View>
            {checked && <Check size={18} color={colors.smAccent} />}
        </Pressable>
    )
}

/** One of many values, wrapped over as many lines as they need */
export function Chips<T extends string>({ label, options, value, onChange }: { label: string, options: MenuOption<T>[], value: string, onChange: (value: T) => void }) {
    const t = useTr()
    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} className="mx-3 flex-row flex-wrap" style={{ columnGap: CHIP_GAP }}>
            {options.map(option => {
                const name = optionText(option, t)
                return <Chip key={option.value} name={name} label={name} checked={option.value === value} onPress={() => onChange(option.value)} />
            })}
        </View>
    )
}

/** The pages' notes: 14dp, muted */
export function Para({ children, className }: { children: React.ReactNode, className: string }) {
    return <Text className={cn("text-sm leading-[20px] text-sm-text-muted", className)}>{children}</Text>
}

export function PageLabel({ children }: { children: React.ReactNode }) {
    return <Text className="mx-3 mb-1 mt-3 text-[13px] font-medium text-sm-text-muted">{children}</Text>
}

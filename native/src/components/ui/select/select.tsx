import { GlassFill } from "@/components/ui/glass/glass-surface"
import { radii } from "@/lib/theme/tokens"
import { popoverIn, popoverOut } from "@/components/ui/core/animations"
import { EnterLayerView } from "@/components/ui/core/page-transition"
import { cn } from "@/components/ui/core/styling"
import { DURATION } from "@/lib/motion"
import { usePortalKey } from "@/components/ui/core/portal-key"
import { Text } from "@/components/ui/text/text"
import { MobileIcon } from "@/lib/mobile-icons"
import { useThemeColors } from "@/lib/theme/appearance"
import { SELECT_ROW_HEIGHT, selectStartOffset } from "./select-start"
import * as SelectPrimitive from "@rn-primitives/select"
import React from "react"
import { type LayoutChangeEvent, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Path } from "react-native-svg"

// the rows' container takes a touch itself, so that Content above never becomes the JS responder and holds the drag back (sheet.tsx)
const claimTouch = () => true
/** The list's `p-1.5` */
const LIST_PADDING = 6

/*
 * Select (Auswahl) on @rn-primitives/select. The trigger looks like `.ps-select` (phone-screen.css): 52dp, 16dp corners,
 * --sm-surface-raised, a chevron on the right. The list opens like the phone menus (`.ps-menu`): raised surface, 48dp
 * rows, the chosen row marked with the accent check.
 */
export type SelectOption = { value: string, label: string }

function Chevron() {
    const colors = useThemeColors()
    return (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.smTextMuted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <Path d="m6 9 6 6 6-6" />
        </Svg>
    )
}

export function Select({ value, onValueChange, options, placeholder, disabled, className, triggerClassName, valueClassName, accessibilityLabel, prefix }: {
    value: string | undefined
    onValueChange: (value: string) => void
    options: SelectOption[]
    placeholder: string
    disabled?: boolean
    className?: string
    /** e.g. the control surface of a select inside a raised settings row (`.pst-select .ps-select`) */
    triggerClassName?: string
    /** the shown value's text, e.g. the smaller `.mobile-source-fields` combobox */
    valueClassName?: string
    accessibilityLabel?: string
    /** a quiet caption inside the trigger before the value (r10a: "Source Anikoto" in one compact pill) */
    prefix?: string
}) {
    const insets = useSafeAreaInsets()
    const { height } = useWindowDimensions()
    const [triggerWidth, setTriggerWidth] = React.useState(0)
    const portalKey = usePortalKey()
    const listHeight = Math.min(400, height * 0.5)
    const selected = options.find(o => o.value === value)

    return (
        <SelectPrimitive.Root
            value={selected ? { value: selected.value, label: selected.label } : undefined}
            onValueChange={option => {
                if (option) onValueChange(option.value)
            }}
            disabled={disabled}
            className={className}
        >
            <SelectPrimitive.Trigger
                accessibilityLabel={accessibilityLabel}
                onLayout={e => setTriggerWidth(e.nativeEvent.layout.width)}
                className={cn("min-h-[52px] flex-row items-center justify-between gap-2 rounded-surface bg-sm-surface-raised pl-4 pr-4",
                    "active:bg-sm-surface-control", triggerClassName)}
            >
                {!!prefix && <Text numberOfLines={1} className={cn("font-sans text-[13px] text-sm-text-muted", disabled && "opacity-60")}>{prefix}</Text>}
                <SelectPrimitive.Value
                    placeholder={placeholder}
                    numberOfLines={1}
                    className={cn("flex-1 font-sans text-[15px]", selected ? "text-sm-text" : "text-sm-text-subtle", disabled && "opacity-60", valueClassName)}
                />
                {/* only the content fades: a see-through field let the page behind it show and looked darker than its neighbour */}
                <View className={cn(disabled && "opacity-60")}><Chevron /></View>
            </SelectPrimitive.Trigger>
            <SelectPrimitive.Portal>
                <SelectPrimitive.Overlay key={portalKey} style={StyleSheet.absoluteFill}>
                    <SelectPrimitive.Content
                        sideOffset={6}
                        insets={{ top: insets.top + 8, bottom: insets.bottom + 8, left: 12, right: 12 }}
                    >
                        <EnterLayerView
                            layerMs={DURATION.popoverIn}
                            entering={popoverIn}
                            exiting={popoverOut}
                            style={{ width: triggerWidth || undefined, maxHeight: listHeight }}
                            className="rounded-surface-sm bg-sm-surface-raised p-1.5 shadow-menu"
                        >
                            <GlassFill surface="menu" flat shape={{ borderRadius: radii.smSm }} />
                            <SelectRows options={options} value={value} visible={listHeight - 2 * LIST_PADDING} />
                        </EnterLayerView>
                    </SelectPrimitive.Content>
                </SelectPrimitive.Overlay>
            </SelectPrimitive.Portal>
        </SelectPrimitive.Root>
    )
}

/** The open list's rows. It mounts with every opening and starts where the chosen row shows (select-start.ts). */
function SelectRows({ options, value, visible }: { options: SelectOption[], value: string | undefined, visible: number }) {
    const colors = useThemeColors()
    const listRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null)
    const [start] = React.useState(() => {
        const y = options.findIndex(o => o.value === value) * SELECT_ROW_HEIGHT
        return { x: 0, y: selectStartOffset({ y, height: SELECT_ROW_HEIGHT, content: options.length * SELECT_ROW_HEIGHT, visible }) }
    })
    // rows over several lines put the chosen one elsewhere: corrected with its first layout, while the list still fades in
    const onChosenLayout = (event: LayoutChangeEvent) => {
        const { y, height } = event.nativeEvent.layout
        const offset = selectStartOffset({ y, height, content: Infinity, visible })
        if (Math.abs(offset - start.y) > 1) listRef.current?.scrollTo({ y: offset, animated: false })
    }
    return (
        // "handled": with the keyboard open the first tap on a row only closed the keyboard and chose nothing
        <ScrollView ref={listRef} contentOffset={start} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View onStartShouldSetResponder={claimTouch}>
                {options.map(option => (
                    <SelectPrimitive.Item
                        key={option.value}
                        value={option.value}
                        label={option.label}
                        onLayout={option.value === value ? onChosenLayout : undefined}
                        className="min-h-12 flex-row items-center gap-3 rounded-[8px] px-3 active:bg-sm-surface-control"
                    >
                        <SelectPrimitive.ItemText className="flex-1 font-sans text-[15px] text-sm-text" />
                        <View className="h-5 w-5 items-center justify-center">
                            <SelectPrimitive.ItemIndicator>
                                <MobileIcon name="check" size={20} color={colors.smAccent} />
                            </SelectPrimitive.ItemIndicator>
                        </View>
                    </SelectPrimitive.Item>
                ))}
            </View>
        </ScrollView>
    )
}

/** A labelled select row group like the settings pages: label above, the select under it. */
export function SelectField(props: React.ComponentProps<typeof Select> & { label: string }) {
    const { label, ...rest } = props
    return (
        <View className="gap-2">
            <Text className="text-[13px] font-medium text-sm-text-muted">{label}</Text>
            <Select {...rest} accessibilityLabel={rest.accessibilityLabel ?? label} />
        </View>
    )
}

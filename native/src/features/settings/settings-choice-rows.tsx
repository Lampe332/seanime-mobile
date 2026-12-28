import { Button } from "@/components/ui/button/button"
import { HueRing } from "@/components/ui/color-wheel/color-wheel"
import { cn } from "@/components/ui/core/styling"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { haptic } from "@/lib/device/feedback"
import { useThemeColors } from "@/lib/theme/appearance"
import { WIDE_MIN_WIDTH } from "@/lib/device/tablet-ui"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { pickerListMaxHeight } from "@/features/settings/logic/settings-page-layout"
import { checkColorOn, withStoredOption, type Option } from "@/features/settings/logic/settings-phone"
import { Image } from "expo-image"
import type { LucideIcon } from "lucide-react-native"
import Check from "lucide-react-native/icons/check"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import React from "react"
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native"
import { Tabs } from "@/components/ui/tabs/tabs"
import { type SettingScope, useShownScope, useTrueNote, ROW, RowHighlight, RowText, spoken, SUB, changedText, scopeText, rowHeight, WRAPPED_VALUE_STYLE, VALUE } from "@/features/settings/settings-row-parts"


/** A colour circle: its name for the screen reader, the colour it shows */
type SwatchOption = { value: string, color: string, label: string }

/**
 * A row of colour circles: name and note above, the circles below (48dp to tap, the colour 36dp inside). The current one
 * is ringed and checked; with `defaultValue` a dot marks a changed value. `custom` adds a last circle with a rainbow ring
 * that opens a picker; it shows the own colour once one is in use.
 */
export function SwatchRow({ label, note, value, options, onChange, scope: storedIn, defaultValue, custom }: {
    label: string
    note?: string
    value: string
    options: SwatchOption[]
    onChange: (value: string) => void
    scope?: SettingScope
    defaultValue?: string
    custom?: { label: string, selected: boolean, color?: string, onPress: () => void }
}) {
    const colors = useThemeColors()
    const scope = useShownScope(storedIn)
    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} className={cn(ROW, "flex-col items-stretch gap-3")}>
            <RowHighlight label={label} />
            <RowText label={label} note={note} scope={scope} changed={defaultValue !== undefined && value !== defaultValue} className="min-w-0" />
            <View className="flex-row flex-wrap gap-1.5">
                {options.map(option => {
                    const selected = option.value === value
                    return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label}
                        accessibilityState={{ checked: selected }}
                        onPress={() => {
                            if (selected) return
                            haptic("tick")
                            onChange(option.value)
                        }}
                        className="size-12 items-center justify-center rounded-full border-2 active:opacity-70"
                        style={{ borderColor: selected ? colors.smText : "transparent" }}>
                        <View className="size-9 items-center justify-center rounded-full" style={{ backgroundColor: option.color }}>
                            {selected && <Check size={18} strokeWidth={3} color={checkColorOn(option.color) ?? colors.paper} />}
                        </View>
                    </Pressable>
                })}
                {custom && <Pressable accessibilityRole="radio" accessibilityLabel={custom.label} accessibilityState={{ checked: custom.selected }}
                    onPress={() => {
                        haptic("tick")
                        custom.onPress()
                    }}
                    className="size-12 items-center justify-center rounded-full border-2 active:opacity-70"
                    style={{ borderColor: custom.selected ? colors.smText : "transparent" }}>
                    <HueRing size={36} inner={custom.color ?? colors.smSurfaceRaised} />
                    {custom.selected && <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
                        <Check size={18} strokeWidth={3} color={checkColorOn(custom.color ?? colors.smSurfaceRaised) ?? colors.paper} />
                    </View>}
                </Pressable>}
            </View>
        </View>
    )
}

/**
 * A picture to choose: its name for the screen reader, the picture (a bundled asset or a uri) or an icon with a caption.
 * `again` lets a chosen tile be tapped once more (the photo tile opens the picker every time).
 */
export type ImageChoice = { value: string, label: string, source?: number | string, icon?: LucideIcon, caption?: string, again?: boolean }

/**
 * A grid of wide picture tiles, two per line (the banner's own shape, so each previews what it gives): name and note above.
 * The current one is ringed with a check; icon tiles carry their caption inside, a picture with a caption gets it on a
 * dark strip at its foot.
 */
export function ImageChoiceRow({ label, note, value, options, onChange, scope }: {
    label: string
    note?: string
    value: string
    options: ImageChoice[]
    onChange: (value: string) => void
    scope?: SettingScope
}) {
    const colors = useThemeColors()
    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} className={cn(ROW, "flex-col items-stretch gap-3 active:bg-sm-surface-raised")}>
            <RowHighlight label={label} />
            <RowText label={label} note={note} scope={scope} className="min-w-0" />
            <View className="flex-row flex-wrap justify-between gap-y-2">
                {options.map(option => {
                    const selected = option.value === value
                    const Icon = option.icon
                    return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={spoken(option.label, option.caption !== option.label ? option.caption : undefined)}
                        accessibilityState={{ checked: selected }}
                        onPress={() => {
                            if (selected && !option.again) return
                            haptic("tick")
                            onChange(option.value)
                        }}
                        className="overflow-hidden rounded-xl border-2 bg-sm-surface-control active:opacity-80"
                        style={{ width: "48.5%", borderColor: selected ? colors.smText : "transparent" }}>
                        {/* the tile's height comes from this inner box: aspectRatio on the Pressable itself was lost (tiles 15 px high) */}
                        <View style={{ width: "100%", aspectRatio: 2.4 }}>
                        {option.source !== undefined
                            ? <Image source={option.source} contentFit="cover" transition={{ duration: 160, effect: "cross-dissolve" }}
                                style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
                            : <View className="flex-1 items-center justify-center gap-1 px-2">
                                {!!Icon && <Icon size={20} color={colors.smTextMuted} />}
                                {!!option.caption && <Text numberOfLines={2} className="text-center text-[13px] leading-[17px] text-sm-text-muted">{option.caption}</Text>}
                            </View>}
                        {option.source !== undefined && !!option.caption &&
                            <View className="absolute inset-x-0 bottom-0 flex-row items-center gap-1.5 px-2 py-1" style={{ backgroundColor: "rgba(12,12,14,0.66)" }}>
                                {!!Icon && <Icon size={13} color="#fff" />}
                                <Text numberOfLines={1} className="shrink text-xs text-white">{option.caption}</Text>
                            </View>}
                        {selected && <View className="absolute right-1.5 top-1.5 size-6 items-center justify-center rounded-full" style={{ backgroundColor: colors.smText }}>
                            <Check size={14} strokeWidth={3} color={colors.paper} />
                        </View>}
                        </View>
                    </Pressable>
                })}
            </View>
        </View>
    )
}

/** An option may say in one sentence what it does (shown in the sheet of all options) */
export type SelectOption = Option & { note?: string }

/** Two or three short options fit side by side in the row; anything else opens the sheet */
function fitsSegments(options: Option[], value: string) {
    if (options.length < 2 || options.length > 3 || !options.some(option => option.value === value)) return false
    const longest = options.length === 2 ? 16 : 10
    return options.every(option => option.label.length <= longest)
}

/**
 * One of several values. Two or three short options are a segmented control in the row; more are a row that shows the
 * current value and opens a sheet with all of them, the current one checked. With `defaultValue` a dot marks a changed
 * value and the sheet offers the way back.
 */
export function SelectRow({ label, note: given, value, options, onChange, disabled, sub, scope: storedIn, defaultValue }: {
    label: string
    note?: string
    value: string
    options: SelectOption[]
    onChange: (value: string) => void
    disabled?: boolean
    sub?: boolean
    scope?: SettingScope
    defaultValue?: string
}) {
    const colors = useThemeColors()
    const t = useTr()
    const note = useTrueNote(given)
    const scope = useShownScope(storedIn)
    const { height: windowHeight } = useWindowDimensions()
    // the tablet's side sheet (sheet.tsx) bounds its body itself
    const { isTablet, window } = useTabletLayout()
    const sideSheet = isTablet && window.width >= WIDE_MIN_WIDTH
    const [open, setOpen] = React.useState(false)
    const changed = defaultValue !== undefined && value !== defaultValue

    if (fitsSegments(options, value)) {
        return (
            <View className={cn("gap-2.5 bg-sm-surface-raised px-4 py-3", disabled && "opacity-60", sub && SUB)}>
                <RowHighlight label={label} />
                <RowText label={label} note={note} scope={scope} changed={changed} className="" />
                {/* the app's one switch (Tabs): a bubble made by hand here turned square after a switch */}
                <View accessibilityLabel={spoken(label, note, changedText(t, changed))} pointerEvents={disabled ? "none" : "auto"}>
                    <Tabs value={value} items={options.map(option => ({ value: option.value, label: option.label }))}
                        onValueChange={next => {
                            if (next === value) return
                            haptic("tick")
                            onChange(next)
                        }} />
                </View>
            </View>
        )
    }

    // A stored value the options no longer list stays visible
    const all: SelectOption[] = withStoredOption(options, value)
    const current = all.find(option => option.value === value)
    return <>
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={() => setOpen(true)}
            accessibilityLabel={spoken(label, current?.label, note, scopeText(t, scope), changedText(t, changed))}
            className={cn(ROW, rowHeight(note || scope), disabled && "opacity-60", sub && SUB)}>
            <RowHighlight label={label} />
            <RowText label={label} note={note} scope={scope} changed={changed} />
            {/* a long value wraps instead of being cut ("Liquid (Android 13 and n…") */}
            <Text numberOfLines={3} style={WRAPPED_VALUE_STYLE} className={VALUE}>{current?.label ?? value}</Text>
            <ChevronRight size={18} color={colors.smTextSubtle} />
        </Pressable>
        <Sheet title={label} description={note} open={open} onOpenChange={setOpen}
            footer={changed ? <Button intent="secondary" wrapperClassName="flex-1" onPress={() => {
                setOpen(false)
                onChange(defaultValue)
            }}>{t("Reset to default", "Auf Standard zurücksetzen")}</Button> : undefined}>
            {/* As tall as the options, at most ~85 % of the screen with the sheet's head and foot (the side sheet: its body); past it they scroll here */}
            <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}
                style={{ flexGrow: 0, maxHeight: pickerListMaxHeight({ windowHeight, hasNote: !!note, hasFooter: changed, sideSheet }) }}>
            <View accessibilityRole="radiogroup" accessibilityLabel={label} className="gap-0.5 overflow-hidden rounded-surface">
                {all.map(option => {
                    const selected = option.value === value
                    return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                        accessibilityLabel={spoken(option.label, option.note)}
                        onPress={() => {
                            setOpen(false)
                            if (selected) return
                            haptic("tick")
                            onChange(option.value)
                        }}
                        className="min-h-[52px] w-full flex-row items-center gap-3 bg-sm-surface-raised px-4 py-2.5 active:bg-sm-surface-control">
                        <View className="min-w-0 flex-1 gap-0.5">
                            <Text className={cn("text-[15px]", selected && "font-semibold")}>{option.label}</Text>
                            {!!option.note && <Muted className="text-[13px] leading-[19px]">{option.note}</Muted>}
                        </View>
                        {selected && <Check size={20} color={colors.smAccent} />}
                    </Pressable>
                })}
            </View>
            </ScrollView>
        </Sheet>
    </>
}

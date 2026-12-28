import type { ThemeSettings } from "@/api/types"
import { cn } from "@/components/ui/core/styling"
import { Switch } from "@/components/ui/switch/switch"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { haptic } from "@/lib/device/feedback"
import { useThemeColors } from "@/lib/theme/appearance"
import { THEME_DEFAULT_VALUES } from "@/lib/theme/theme-hooks"
import { SettingsPageTitleContext, useGroupReady, useJumpTarget } from "@/features/settings/settings-page"
import { repeatsPageTitle } from "@/features/settings/logic/settings-page-layout"
import { GroupTitleContext, type SettingScope, useShownScope, useTrueNote, spoken, scopeText, changedText, ROW, rowHeight, SUB, RowHighlight, RowText, PATH_STYLE, VALUE_STYLE, VALUE, WRAPPED_VALUE_STYLE } from "@/features/settings/settings-row-parts"
import { useSaveSetting, useSettingValue, useSaveTheme, useThemeValue } from "@/features/settings/settings-values"
import type { LucideIcon } from "lucide-react-native"
import ChevronRight from "lucide-react-native/icons/chevron-right"
import React from "react"
import { Pressable, View } from "react-native"


/** A small heading over a card of rows (as the list of areas: round corners, fine lines), an optional note under the heading */
export function SettingsGroup({ title, note: given, staysHere, notice, children }: {
    title?: string
    note?: string
    /** Its settings stay with the device whatever the account syncs (useTrueNote) */
    staysHere?: boolean
    /**
     * A Notice of its own above the rows (inside the rows its round corners sat on the square top of the next row,
     * the rows looked stuck to it); the rows keep their own rounded block below it
     */
    notice?: React.ReactNode
    children: React.ReactNode
}) {
    // On a page with jump chips the title is one of them (settings-page.tsx)
    const ref = useJumpTarget(title)
    const note = useTrueNote(given, staysHere)
    const repeated = repeatsPageTitle(title, React.useContext(SettingsPageTitleContext))
    // rows of groups further down mount after the page's first frames (settings-page.tsx GroupGate)
    const ready = useGroupReady()
    return (
        <GroupTitleContext.Provider value={title}>
            <View className="min-w-0 gap-2">
                {/* Marks the top of the group for the jump (out of the flow: no gap of its own) */}
                <View ref={ref} collapsable={false} pointerEvents="none" className="absolute left-0 top-0 h-px w-px" />
                {/* ~6dp more above the heading and ~8dp more under it than the bare gap */}
                {!!title && !repeated && <Text accessibilityRole="header" className="mb-2 mt-1.5 px-1 text-[13px] font-semibold tracking-[0.26px] text-sm-text-muted">{title}</Text>}
                {!!note && <Text className="-mt-1 px-1 text-[13px] leading-[19.5px] text-sm-text-subtle">{note}</Text>}
                {ready && notice}
                {ready && <View className="gap-0.5 overflow-hidden rounded-surface">{children}</View>}
            </View>
        </GroupTitleContext.Provider>
    )
}

/** The switch row all three kinds share */
function SwitchSettingRow({ label, note: given, checked, onCheckedChange, disabled, sub, scope: storedIn, changed }: {
    label: string
    note?: string
    checked: boolean
    onCheckedChange: (checked: boolean) => void
    disabled?: boolean
    sub?: boolean
    scope?: SettingScope
    changed?: boolean
}) {
    const t = useTr()
    const note = useTrueNote(given)
    const scope = useShownScope(storedIn)
    return (
        <Pressable accessibilityRole="switch" accessibilityState={{ checked, disabled: !!disabled }}
            accessibilityLabel={spoken(label, note, scopeText(t, scope), changedText(t, changed))} disabled={disabled}
            onPress={() => {
                haptic("tick")
                onCheckedChange(!checked)
            }}
            className={cn(ROW, rowHeight(note || scope), disabled && "opacity-60", sub && SUB)}>
            <RowHighlight label={label} />
            <RowText label={label} note={note} scope={scope} changed={changed} />
            <View pointerEvents="none">
                <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
            </View>
        </Pressable>
    )
}

/** A switch row for a server setting. */
export function SettingSwitch({ path, label, note, disabled, invert, sub, scope, defaultChecked }: {
    path: string
    label: string
    note?: string
    disabled?: boolean
    /** Shows the opposite of the stored flag ("Look for new versions" for disableUpdateCheck) */
    invert?: boolean
    sub?: boolean
    scope?: SettingScope
    /** The switch as the app starts (as shown, after `invert`): a dot marks the row once it differs */
    defaultChecked?: boolean
}) {
    const save = useSaveSetting()
    const stored = useSettingValue<boolean>(path, false)
    const checked = invert ? !stored : !!stored
    return <SwitchSettingRow label={label} note={note} disabled={disabled} checked={checked} sub={sub} scope={scope}
        changed={defaultChecked !== undefined && checked !== defaultChecked}
        onCheckedChange={next => void save(path, invert ? !next : next)} />
}

/** A switch row for a theme field; a dot marks a value that is not the app's default. */
export function ThemeSwitch({ field, label, note, sub, scope }: {
    field: Exclude<keyof ThemeSettings, "id">
    label: string
    note?: string
    sub?: boolean
    scope?: SettingScope
}) {
    const save = useSaveTheme()
    const value = useThemeValue(field)
    return <SwitchSettingRow label={label} note={note} checked={!!value} sub={sub} scope={scope} changed={!!value !== !!THEME_DEFAULT_VALUES[field]}
        onCheckedChange={checked => void save({ [field]: checked })} />
}

/** A switch row for a value of this device */
export function LocalSwitch({ label, note, checked, onCheckedChange, sub, disabled, scope, defaultChecked }: {
    label: string
    note?: string
    checked: boolean
    onCheckedChange: (checked: boolean) => void
    sub?: boolean
    disabled?: boolean
    scope?: SettingScope
    /** The value the app starts with: a dot marks the row once it differs */
    defaultChecked?: boolean
}) {
    return <SwitchSettingRow label={label} note={note} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} sub={sub} scope={scope}
        changed={defaultChecked !== undefined && checked !== defaultChecked} />
}

/**
 * A row that opens or does something; the value and a chevron on the right. A short value ("None", "Default") keeps
 * its full width and the label wraps instead; a long one (a path) stops at 55 % with an ellipsis, else "None" was cut
 * to "No…".
 */
export function LinkRow({ ref, label, value, note, onPress, disabled, tone, chevron = true, sub, icon: Icon, scope: storedIn, path }: {
    /** the row itself, so a sheet it opened can hand the focus back */
    ref?: React.Ref<React.ComponentRef<typeof View>>
    label: string
    value?: string
    /** The value is a folder's path: shortened in its middle, so the folder's name at its end stays (S22: "/storage/emulated/0/An…") */
    path?: boolean
    note?: string
    onPress: () => void
    disabled?: boolean
    tone?: "danger" | "accent"
    chevron?: boolean
    sub?: boolean
    /** a small muted icon in front of the label (About › Support) */
    icon?: LucideIcon
    scope?: SettingScope
}) {
    const colors = useThemeColors()
    const t = useTr()
    const scope = useShownScope(storedIn)
    return (
        <Pressable ref={ref} accessibilityRole="button" accessibilityLabel={spoken(label, value, note, scopeText(t, scope))} accessibilityState={{ disabled: !!disabled }}
            disabled={disabled} onPress={onPress}
            className={cn(ROW, rowHeight(note || scope), disabled && "opacity-60", sub && SUB)}>
            <RowHighlight label={label} />
            {!!Icon && <Icon size={20} color={colors.smTextMuted} />}
            <RowText label={label} note={note} scope={scope} tone={tone} />
            {!!value && <Text numberOfLines={1} ellipsizeMode={path ? "middle" : "tail"} style={path ? PATH_STYLE : VALUE_STYLE} className={VALUE}>{value}</Text>}
            {chevron && <ChevronRight size={18} color={colors.smTextSubtle} />}
        </Pressable>
    )
}

/** A row that only shows something (a security event, a loading line): no button, so TalkBack does not call it disabled */
export function InfoRow({ label, value, note }: { label: string, value?: string, note?: string }) {
    return (
        <View accessible accessibilityLabel={spoken(label, value, note)}
            className={cn("w-full flex-row items-center gap-3 bg-sm-surface-raised px-4 py-3", rowHeight(note))}>
            <RowHighlight label={label} />
            <RowText label={label} note={note} />
            {/* wraps like SelectRow ("Best level on this device") */}
            {!!value && <Text numberOfLines={3} style={WRAPPED_VALUE_STYLE} className={VALUE}>{value}</Text>}
        </View>
    )
}

/** Radio rows: one of a few */
export function ChoiceRows({ label, children }: { label: string, children: React.ReactNode }) {
    return <View accessibilityRole="radiogroup" accessibilityLabel={label} className="gap-0.5">{children}</View>
}

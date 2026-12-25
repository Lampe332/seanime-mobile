import { FIELD } from "@/features/settings/settings-row-parts"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { useTr } from "@/lib/language/app-language"
import { accentInput } from "@/lib/theme/tokens"
import { useThemeColors } from "@/lib/theme/appearance"
import React from "react"
import { Keyboard, TextInput, View } from "react-native"
import { returnFocusOnClose } from "@/features/settings/logic/settings-focus"
import { useDiscardGuard } from "@/features/settings/settings-confirm"
import { LinkRow } from "@/features/settings/settings-kit"


/** Edits a text value in a sheet; Apply saves, Cancel and Back keep the stored value. A long text asks before it is dropped. */
function TextSheet({ open, onOpenChange, title, label, note, value, placeholder, secure, multiline, keyboardType, validate, onApply, extra }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    label: string
    note?: string
    value: string
    placeholder?: string
    secure?: boolean
    multiline?: boolean
    keyboardType?: "default" | "url"
    /** An error sentence, or null when the value can be saved */
    validate?: (value: string) => string | null
    onApply: (value: string) => void
    /** Below the field, e.g. "Choose folder"; it may fill the draft */
    extra?: (setDraft: (value: string) => void) => React.ReactNode
}) {
    const colors = useThemeColors()
    const t = useTr()
    // The row mounts the sheet anew for each opening (key), so the draft starts from the stored value
    const [draft, setDraft] = React.useState(value)
    const error = validate?.(draft) ?? null
    // The keyboard goes down while the field is still in the sheet: dismissed only once the sheet has closed, it stayed
    // up on Android over the page (MDBList key, TMDB token), also after the error toast
    const close = () => {
        Keyboard.dismiss()
        onOpenChange(false)
    }
    const guard = useDiscardGuard(!!multiline && draft !== value, close)
    const apply = () => {
        if (error) return
        close()
        if (draft !== value) onApply(draft)
    }
    const sheet = <Sheet title={title} open={open} onOpenChange={multiline ? next => next ? onOpenChange(true) : guard.requestClose() : onOpenChange}
        footer={<>
            <Button intent="secondary" wrapperClassName="flex-1" onPress={guard.requestClose}>{t("Cancel", "Abbrechen")}</Button>
            <Button wrapperClassName="flex-1" disabled={!!error} onPress={apply}>{t("Apply", "Übernehmen")}</Button>
        </>}>
        <View className="gap-2">
            {/* The sheet's title already names the field when they are the same */}
            {label !== title && <Text className="text-[15px] font-semibold">{label}</Text>}
            <TextInput {...accentInput} value={draft} onChangeText={setDraft} placeholder={placeholder} placeholderTextColor={colors.smTextSubtle}
                accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} autoComplete="off" secureTextEntry={secure}
                keyboardType={keyboardType === "url" ? "url" : "default"} multiline={multiline} returnKeyType={multiline ? "default" : "done"}
                onSubmitEditing={multiline ? undefined : apply} textAlignVertical={multiline ? "top" : "center"}
                style={multiline ? { minHeight: 192, fontFamily: "monospace", fontSize: 14, lineHeight: 21 } : undefined}
                className={cn(FIELD, !!error && "border-2 border-sm-danger")} />
            {(!!error || !!note) && <Text accessibilityRole={error ? "alert" : undefined}
                className={cn("text-[13px] leading-[19.5px]", error ? "text-sm-danger" : "text-sm-text-muted")}>{error ?? note}</Text>}
            {extra?.(setDraft)}
        </View>
    </Sheet>
    return multiline ? <>{sheet}{guard.question}</> : sheet
}

/** Opens a TextSheet from a row showing the value. */
export function TextSettingRow({ label, value, empty, note, sheetTitle, placeholder, secure, multiline, keyboardType, validate, onApply, display, sub, extra, path }: {
    label: string
    value: string
    /** Shown in the row when the value is empty */
    empty: string
    note?: string
    sheetTitle?: string
    placeholder?: string
    secure?: boolean
    multiline?: boolean
    keyboardType?: "default" | "url"
    validate?: (value: string) => string | null
    onApply: (value: string) => void
    /** How the row shows a set value (passwords as dots) */
    display?: (value: string) => string
    sub?: boolean
    extra?: (setDraft: (value: string) => void) => React.ReactNode
    /** The value is a folder's path (LinkRow) */
    path?: boolean
}) {
    const [open, setOpen] = React.useState(false)
    const [opened, setOpened] = React.useState(0)
    // Enter in the field closes the sheet: the focus goes back to this row, not to the rail's first item
    const row = React.useRef<React.ComponentRef<typeof View>>(null)
    const onOpenChange = (next: boolean) => returnFocusOnClose(next, setOpen, row)
    return <>
        <LinkRow ref={row} label={label} value={value ? (display ? display(value) : value) : empty} sub={sub} path={path && !!value} onPress={() => {
            setOpened(count => count + 1)
            setOpen(true)
        }} />
        <TextSheet key={opened} open={open} onOpenChange={onOpenChange} title={sheetTitle ?? label} label={label} note={note} value={value} placeholder={placeholder}
            secure={secure} multiline={multiline} keyboardType={keyboardType} validate={validate} onApply={onApply} extra={extra} />
    </>
}

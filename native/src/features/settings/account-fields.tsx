import { FIELD } from "@/features/settings/settings-row-parts"
import { useReleaseFocusOnLeave } from "@/components/ui/core/page-focus"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { type CodeEdit, backspaceInCode, repeatMismatch, strengthLabel, typeInCode } from "@/lib/account/account-view"
import { useTabletLayout } from "@/lib/device/use-tablet-ui"
import { type Translate } from "@/lib/language/app-language"
import { useThemeColors } from "@/lib/theme/appearance"
import { accentInput } from "@/lib/theme/tokens"
import React from "react"
import Eye from "lucide-react-native/icons/eye"
import EyeOff from "lucide-react-native/icons/eye-off"
import { Pressable, TextInput, type TextInputInstance, View } from "react-native"


/*
 * Settings › Account, the page's fields and forms. Signed out: Create account, Sign in. A new device without the
 * account's key: "Approve on another device" with the number, the recovery code or Start fresh. Signed in: when it
 * last synced, Sync now, the devices, the recovery code, password, sign out and the two deletes. The account is
 * optional: without one nothing in the app changes.
 */

/**
 * Six boxes, one digit each, on the number pad. The phone's keyboard can fill the code from the mail (oneTimeCode /
 * sms-otp on the first box); a paste anywhere spreads over the boxes (account-view.ts typeInCode). A tablet gets larger
 * boxes, never stretched over the whole pane.
 */
export function CodeBoxes({ t, digits, boxes, disabled, invalid, onEdit }: {
    t: Translate
    digits: string[]
    boxes: React.RefObject<(TextInputInstance | null)[]>
    disabled: boolean
    invalid: boolean
    onEdit: (change: CodeEdit) => void
}) {
    const { isTablet } = useTabletLayout()
    // all six let go of the keyboard when the page is left (RN blurs only the focused one)
    const allBoxes = React.useRef({ blur: () => boxes.current.forEach(box => box?.blur()) })
    useReleaseFocusOnLeave(allBoxes)
    return <View accessibilityLabel={t("Sign-in code", "Anmeldecode")} className="w-full flex-row gap-2" style={{ maxWidth: isTablet ? 440 : 380 }}>
        {digits.map((digit, index) => <TextInput {...accentInput} key={index} ref={box => {
            boxes.current[index] = box
        }} value={digit} editable={!disabled} onChangeText={text => onEdit(typeInCode(digits, index, text))}
            onKeyPress={event => {
                if (event.nativeEvent.key === "Backspace") onEdit(backspaceInCode(digits, index))
            }}
            keyboardType="number-pad" inputMode="numeric" textContentType="oneTimeCode" autoComplete={index === 0 ? "sms-otp" : "off"} autoCorrect={false}
            selectTextOnFocus caretHidden accessibilityLabel={t(`Digit ${index + 1} of 6`, `Ziffer ${index + 1} von 6`)}
            className={cn("min-w-0 flex-1 rounded-surface bg-sm-surface-raised text-center font-sans font-semibold text-sm-text", isTablet ? "h-16 text-[26px]" : "h-14 text-[22px]",
                invalid && "border-2 border-sm-danger")} />)}
    </View>
}

export function StrengthMeter({ t, score }: { t: Translate, score: 0 | 1 | 2 | 3 | 4 }) {
    const tone = score <= 1 ? "bg-sm-danger" : score === 2 ? "bg-sm-warning" : "bg-brand-500"
    return <View className="gap-1.5 px-1" accessibilityLabel={strengthLabel(t, score)}>
        <View className="flex-row gap-1">
            {[1, 2, 3, 4].map(step => <View key={step} className={cn("h-1 flex-1 rounded-full", step <= score ? tone : "bg-sm-surface-control")} />)}
        </View>
        <Text className="text-[13px] leading-[19.5px] text-sm-text-muted">{strengthLabel(t, score)}</Text>
    </View>
}

/** A password field with a Show / Hide button, so a typo can be seen before it locks the user out */
export function PasswordField({ t, value, onChangeText, label, newPassword, returnKeyType, onSubmitEditing, invalid, inputRef }: {
    t: Translate
    value: string
    onChangeText: (value: string) => void
    label: string
    newPassword?: boolean
    returnKeyType?: "next" | "go" | "done"
    onSubmitEditing?: () => void
    invalid?: boolean
    /** Lets the field before it move the focus here ("Next" on the keyboard) */
    inputRef?: React.RefObject<TextInputInstance | null>
}) {
    const colors = useThemeColors()
    const [shown, setShown] = React.useState(false)
    const Icon = shown ? EyeOff : Eye
    const ownRef = React.useRef<TextInputInstance>(null)
    const ref = inputRef ?? ownRef
    useReleaseFocusOnLeave(ref)
    return <View className="justify-center">
        <TextInput {...accentInput} ref={ref} value={value} onChangeText={onChangeText} placeholder={label} placeholderTextColor={colors.smTextSubtle} accessibilityLabel={label}
            autoCapitalize="none" autoCorrect={false} secureTextEntry={!shown} autoComplete={newPassword ? "new-password" : "current-password"}
            textContentType={newPassword ? "newPassword" : "password"} returnKeyType={returnKeyType}
            submitBehavior={returnKeyType === "next" ? "submit" : undefined} onSubmitEditing={onSubmitEditing} className={cn(FIELD, "pr-14", invalid && "border-2 border-sm-danger")} />
        <Pressable accessibilityRole="button" accessibilityLabel={shown ? t("Hide password", "Passwort ausblenden") : t("Show password", "Passwort anzeigen")}
            onPress={() => setShown(value => !value)} className="absolute right-1 h-12 w-12 items-center justify-center rounded-full active:bg-sm-surface-control">
            <Icon size={20} color={colors.smTextMuted} />
        </Pressable>
    </View>
}

/** The new password a second time; says so as soon as the two differ */
export function RepeatField({ t, label, password, value, onChangeText, onSubmitEditing, inputRef }: {
    t: Translate
    label: string
    password: string
    value: string
    onChangeText: (value: string) => void
    onSubmitEditing?: () => void
    inputRef?: React.RefObject<TextInputInstance | null>
}) {
    const mismatch = repeatMismatch(password, value)
    return <>
        <PasswordField t={t} value={value} onChangeText={onChangeText} label={label} newPassword inputRef={inputRef}
            returnKeyType="done" onSubmitEditing={onSubmitEditing} invalid={mismatch} />
        {mismatch && <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">{t("The passwords don't match.", "Die Passwörter stimmen nicht überein.")}</Text>}
    </>
}

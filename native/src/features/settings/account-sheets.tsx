import { FIELD } from "@/features/settings/settings-row-parts"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import type { CheckedDevice } from "@/core/account/devices"
import { changeAccountPassword, setNewPassword } from "@/lib/account/account-app"
import { MIN_PASSWORD_LENGTH, accountErrorText, formatRecoveryCode, passwordStrength } from "@/lib/account/account-view"
import { plural, type Translate } from "@/lib/language/app-language"
import { copySecretToClipboard } from "@/lib/helpers/browser"
import { useThemeColors } from "@/lib/theme/appearance"
import { accentInput } from "@/lib/theme/tokens"
import { NoScreenshots } from "@/features/account/account-prompts"
import { LocalSwitch } from "@/features/settings/settings-kit"
import { PasswordField, StrengthMeter, RepeatField } from "@/features/settings/account-fields"
import React from "react"
import { Share, TextInput, type TextInputInstance, View } from "react-native"


/** "Set a new password" after a code sign-in: no current password, only the new one twice */
export function NewPasswordSheet({ t, open, onOpenChange, email, googleLinked }: { t: Translate, open: boolean, onOpenChange: (open: boolean) => void, email: string, googleLinked: boolean }) {
    const [next, setNext] = React.useState("")
    const [repeat, setRepeat] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const repeatRef = React.useRef<TextInputInstance>(null)
    const strength = passwordStrength(next, email)
    const ready = strength >= 2 && repeat === next
    const close = () => {
        setNext("")
        setRepeat("")
        setError(null)
        onOpenChange(false)
    }
    async function submit() {
        if (busy || !ready) return
        setBusy(true)
        setError(null)
        try {
            await setNewPassword(next)
            toast.success(t("New password set.", "Neues Passwort festgelegt."))
            close()
        }
        catch (failure) {
            // the server allows it only within 15 minutes of the code sign-in
            setError((failure as { code?: string } | null)?.code === "reauth_required"
                ? t("This works only within 15 minutes of signing in with a code. Sign out, then sign in with a new code.", "Das geht nur innerhalb von 15 Minuten nach der Anmeldung mit Code. Melde dich ab und dann mit einem neuen Code an.")
                : accountErrorText(t, failure))
        }
        finally {
            setBusy(false)
        }
    }
    return <Sheet title={t("Set a new password", "Neues Passwort festlegen")} open={open} onOpenChange={value => !busy && !value && close()}
        footer={<>
            <Button intent="secondary" wrapperClassName="flex-1" disabled={busy} onPress={close}>{t("Cancel", "Abbrechen")}</Button>
            <Button intent="primary" wrapperClassName="flex-1" disabled={!ready} loading={busy} onPress={() => void submit()}>{t("Save", "Speichern")}</Button>
        </>}>
        <View className="gap-3">
            <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                {t("You need this password on every new device, unless you sign in with a code.", "Dieses Passwort brauchst du auf jedem neuen Gerät, außer du meldest dich mit einem Code an.")}
                {googleLinked ? ` ${t("Google sign-in is removed from the account.", "Die Google-Anmeldung wird vom Konto entfernt.")}` : ""}
            </Text>
            <PasswordField t={t} value={next} onChangeText={setNext} label={t(`New password (${MIN_PASSWORD_LENGTH}+ characters)`, `Neues Passwort (${MIN_PASSWORD_LENGTH}+ Zeichen)`)}
                newPassword returnKeyType="next" onSubmitEditing={() => repeatRef.current?.focus()} />
            <StrengthMeter t={t} score={strength} />
            <RepeatField t={t} label={t("Repeat new password", "Neues Passwort wiederholen")} password={next} value={repeat} onChangeText={setRepeat} inputRef={repeatRef} onSubmitEditing={() => void submit()} />
            {!!error && <Text accessibilityRole="alert" className="text-[13px] leading-[19.5px] text-sm-danger">{error}</Text>}
        </View>
    </Sheet>
}

/**
 * S2: "Change encryption key". Ticked devices keep access and get the new key; every other device is removed in the same
 * step. Pre-ticked: devices one of yours added and that are still signed in. Unverified and signed-out devices can't be
 * kept; this device always keeps it.
 */
export function ChangeKeySheet({ t, devices, off, password, onClose, onSubmit }: {
    t: Translate
    devices: CheckedDevice[]
    /** A device the user tapped Remove on: unticked at the start */
    off: string | null
    password: boolean
    onClose: () => void
    onSubmit: (keep: string[], password: string) => Promise<unknown>
}) {
    const [keep, setKeep] = React.useState(() => new Set(devices.filter(device => device.current || device.keepByDefault && device.id !== off).map(device => device.id)))
    const [value, setValue] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const leaving = devices.filter(device => !keep.has(device.id))
    async function submit() {
        if (busy || (password && !value)) return
        setBusy(true)
        setError(null)
        try {
            await onSubmit([...keep], value)
            onClose()
        }
        catch (failure) {
            setError(accountErrorText(t, failure))
        }
        finally {
            setBusy(false)
        }
    }
    return <Sheet title={t("Change encryption key", "Schlüssel wechseln")} open onOpenChange={next => !busy && !next && onClose()}
        // stacked, each button the sheet's full width: side by side, "Удалить 1 устройство" or "Remover 1 dispositivo" is wider
        // than half a phone's sheet, and the button's single line cuts it with an ellipsis; stacked always, so the footer does
        // not jump while devices are ticked
        footer={<View className="flex-1 gap-2">
            <Button intent={leaving.length > 0 ? "danger" : "primary"} disabled={password && !value} loading={busy} onPress={() => void submit()}>
                {leaving.length > 0 ? plural(t, leaving.length, ["Remove 1 device", "Remove {0} devices"], ["1 Gerät entfernen", "{0} Geräte entfernen"]) : t("Change key", "Schlüssel wechseln")}
            </Button>
            <Button intent="secondary" disabled={busy} onPress={onClose}>{t("Cancel", "Abbrechen")}</Button>
        </View>}>
        <View className="gap-3">
            <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                {t("Your data gets a new key. Only the ticked devices get it. The others are removed and can't read anything you sync from now on.",
                    "Deine Daten bekommen einen neuen Schlüssel. Nur die angehakten Geräte bekommen ihn. Die anderen werden entfernt und können ab jetzt nichts mehr lesen, was du synchronisierst.")}
            </Text>
            <View className="gap-0.5">
                {devices.map(device => <LocalSwitch key={device.id} label={device.name} checked={keep.has(device.id)}
                    disabled={busy || device.current || !device.keepByDefault}
                    note={device.current ? t("This device", "Dieses Gerät")
                        : !device.verified ? t("Not added by one of your devices", "Nicht von einem deiner Geräte hinzugefügt")
                            : device.signedOut ? t("Signed out", "Abgemeldet") : undefined}
                    onCheckedChange={checked => setKeep(current => {
                        const next = new Set(current)
                        if (checked) next.add(device.id)
                        else next.delete(device.id)
                        return next
                    })} />)}
            </View>
            {password && <PasswordField t={t} value={value} onChangeText={setValue} label={t("Your password", "Dein Passwort")}
                returnKeyType="done" onSubmitEditing={() => void submit()} invalid={!!error} />}
            {!!error && <Text accessibilityRole="alert" className="text-[13px] leading-[19.5px] text-sm-danger">{error}</Text>}
        </View>
    </Sheet>
}

/* ---- Sheets ---- */

/** One field (password or code), a sentence above, the action; errors stay in the sheet */
export function InputSheet({ t, open, onOpenChange, title, text, placeholder, action, danger, field = "password", onSubmit }: {
    t: Translate
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    text: string
    placeholder: string
    action: string
    danger?: boolean
    /** "none": no field (Google accounts give no password) */
    field?: "password" | "code" | "none"
    onSubmit: (value: string) => Promise<unknown>
}) {
    const colors = useThemeColors()
    const [value, setValue] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const close = () => {
        setValue("")
        setError(null)
        onOpenChange(false)
    }
    const hasField = field !== "none"
    async function submit() {
        if (busy || (hasField && !value)) return
        setBusy(true)
        setError(null)
        try {
            await onSubmit(value)
            close()
        }
        catch (failure) {
            setError(accountErrorText(t, failure))
        }
        finally {
            setBusy(false)
        }
    }
    return <Sheet title={title} open={open} onOpenChange={next => !busy && !next && close()}
        footer={<>
            <Button intent="secondary" wrapperClassName="flex-1" disabled={busy} onPress={close}>{t("Cancel", "Abbrechen")}</Button>
            <Button intent={danger ? "danger" : "primary"} wrapperClassName="flex-1" disabled={hasField && !value} loading={busy} onPress={() => void submit()}>{action}</Button>
        </>}>
        <View className="gap-3">
            <Text className="text-[15px] leading-[23px] text-sm-text-muted">{text}</Text>
            {field === "password" && <PasswordField t={t} value={value} onChangeText={setValue} label={placeholder}
                returnKeyType="done" onSubmitEditing={() => void submit()} invalid={!!error} />}
            {field === "code" && <TextInput {...accentInput} value={value} onChangeText={setValue} placeholder={placeholder} placeholderTextColor={colors.smTextSubtle} accessibilityLabel={placeholder}
                autoCapitalize="characters" autoCorrect={false} autoComplete="off"
                returnKeyType="done" onSubmitEditing={() => void submit()} className={cn(FIELD, !!error && "border-2 border-sm-danger")} />}
            {!!error && <Text accessibilityRole="alert" className="text-[13px] leading-[19.5px] text-sm-danger">{error}</Text>}
        </View>
    </Sheet>
}

export function RecoveryCodeSheet({ t, code, onDone }: { t: Translate, code: string | null, onDone: () => void }) {
    const shown = code ? formatRecoveryCode(code) : ""
    return <Sheet title={t("Your recovery code", "Dein Wiederherstellungscode")} open={code !== null} onOpenChange={() => undefined}
        footer={<Button intent="primary" wrapperClassName="flex-1" onPress={onDone}>{t("I saved it", "Gespeichert")}</Button>}>
        {code !== null && <NoScreenshots id="account-recovery-code" />}
        <View className="gap-4">
            <Text selectable className="rounded-surface bg-sm-surface-raised px-4 py-4 text-center font-mono text-[19px] leading-[30px] tracking-[1px]">{shown}</Text>
            <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                {t("It opens your synced data if all your devices are gone. Anyone with the code and your email can read that data. You won't see it again here.",
                    "Er öffnet deine synchronisierten Daten, wenn alle Geräte weg sind. Wer Code und E-Mail hat, kann sie lesen. Hier siehst du ihn nicht noch einmal.")}
            </Text>
            <View className="flex-row gap-2">
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => void copySecretToClipboard(shown).then(() => toast.success(t("Copied. It leaves the clipboard in 60 seconds.", "Kopiert. In 60 Sekunden ist er wieder aus der Zwischenablage.")))}>{t("Copy", "Kopieren")}</Button>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => void Share.share({ message: shown })}>{t("Share", "Teilen")}</Button>
            </View>
        </View>
    </Sheet>
}

export function ChangePasswordSheet({ t, open, onOpenChange, email }: { t: Translate, open: boolean, onOpenChange: (open: boolean) => void, email: string }) {
    const [current, setCurrent] = React.useState("")
    const [next, setNext] = React.useState("")
    const [repeat, setRepeat] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    const strength = passwordStrength(next, email)
    const nextRef = React.useRef<TextInputInstance>(null)
    const repeatRef = React.useRef<TextInputInstance>(null)
    // a typo here would sign out every other device with a password nobody knows
    const ready = !!current && strength >= 2 && repeat === next
    const close = () => {
        setCurrent("")
        setNext("")
        setRepeat("")
        setError(null)
        onOpenChange(false)
    }
    async function submit() {
        if (busy || !ready) return
        setBusy(true)
        setError(null)
        try {
            await changeAccountPassword(current, next)
            toast.success(t("Password changed.", "Passwort geändert."))
            close()
        }
        catch (failure) {
            setError(accountErrorText(t, failure))
        }
        finally {
            setBusy(false)
        }
    }
    return <Sheet title={t("Change password", "Passwort ändern")} open={open} onOpenChange={value => !busy && !value && close()}
        footer={<>
            <Button intent="secondary" wrapperClassName="flex-1" disabled={busy} onPress={close}>{t("Cancel", "Abbrechen")}</Button>
            <Button intent="primary" wrapperClassName="flex-1" disabled={!ready} loading={busy} onPress={() => void submit()}>{t("Change", "Ändern")}</Button>
        </>}>
        <View className="gap-3">
            <PasswordField t={t} value={current} onChangeText={setCurrent} label={t("Current password", "Aktuelles Passwort")} returnKeyType="next"
                onSubmitEditing={() => nextRef.current?.focus()} />
            <PasswordField t={t} value={next} onChangeText={setNext} label={t(`New password (${MIN_PASSWORD_LENGTH}+ characters)`, `Neues Passwort (${MIN_PASSWORD_LENGTH}+ Zeichen)`)}
                inputRef={nextRef} newPassword returnKeyType="next" onSubmitEditing={() => repeatRef.current?.focus()} />
            <StrengthMeter t={t} score={strength} />
            <RepeatField t={t} label={t("Repeat new password", "Neues Passwort wiederholen")} password={next} value={repeat} onChangeText={setRepeat} inputRef={repeatRef} onSubmitEditing={() => void submit()} />
            {!!error && <Text accessibilityRole="alert" className="text-[13px] leading-[19.5px] text-sm-danger">{error}</Text>}
        </View>
    </Sheet>
}

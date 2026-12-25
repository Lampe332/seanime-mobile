import { FIELD } from "@/features/settings/settings-row-parts"
import { Notice } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { useCloseOnBack } from "@/components/ui/core/back-handler"
import { useReleaseFocusOnLeave } from "@/components/ui/core/page-focus"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { createAccount, keyNoticeAtom, sendSignInCode, signIn, signInWithCode } from "@/lib/account/account-app"
import { useJumpHere } from "@/features/settings/settings-page"
import { CODE_LENGTH, type CodeEdit, accountErrorText, codeOf, passwordStrength, resendWait } from "@/lib/account/account-view"
import { type Translate } from "@/lib/language/app-language"
import { openTab } from "@/lib/helpers/browser"
import { useThemeColors } from "@/lib/theme/appearance"
import { accentInput } from "@/lib/theme/tokens"
import { LinkRow, SettingsGroup } from "@/features/settings/settings-kit"
import { PasswordField, StrengthMeter, RepeatField, CodeBoxes } from "@/features/settings/account-fields"
import { useIsFocused } from "expo-router"
import { useAtomValue } from "jotai"
import React from "react"
import { TextInput, type TextInputInstance, View } from "react-native"


const RESET_PAGE = "https://seanimemobile.com/account/reset/"

/* ---- Signed out ---- */

/**
 * This page is in front, one render behind the focus: Back here then registers after the settings page's own Back (it
 * registers anew with the focus too) and answers before it.
 */
function useBackHere() {
    return React.useDeferredValue(useIsFocused())
}

export function SignedOut({ t }: { t: Translate }) {
    const [step, setStep] = React.useState<"welcome" | "create" | "signin" | "code">("welcome")
    // the address typed on the password form goes along to the code form
    const [codeEmail, setCodeEmail] = React.useState("")
    const notice = useAtomValue(keyNoticeAtom)
    // The code form answers Back itself: it has a step of its own
    useCloseOnBack(useBackHere() && (step === "create" || step === "signin"), () => setStep("welcome"))
    if (step === "create") return <CredentialsForm t={t} mode="create" onBack={() => setStep("welcome")} />
    if (step === "signin") return <CredentialsForm t={t} mode="signin" onBack={() => setStep("welcome")} onCode={email => {
        setCodeEmail(email)
        setStep("code")
    }} />
    if (step === "code") return <CodeSignIn t={t} initialEmail={codeEmail} onBack={() => setStep("signin")} />
    return <View className="gap-6">
        {/* a warning, not a section: no group of its own, so it never becomes a jump chip */}
        {notice === "removed" && <Notice text={t("This device was removed from your account on another device or on the website, so its key was deleted here. The data on this device stays. Sign in again to ask for access.",
            "Dieses Gerät wurde auf einem anderen Gerät oder auf der Website aus deinem Konto entfernt, deshalb wurde sein Schlüssel hier gelöscht. Die Daten auf diesem Gerät bleiben. Melde dich neu an, um wieder Zugang anzufragen.")} />}
        <SettingsGroup title={t("Sync between your devices", "Zwischen deinen Geräten synchronisieren")}
            note={t("Your settings, extensions, playlists and watch history are encrypted on this device before they go to your account. Only your devices can read them, we can't. An account is optional.",
                "Einstellungen, Erweiterungen, Playlists und Verlauf werden auf diesem Gerät verschlüsselt und gehen dann in dein Konto. Nur deine Geräte können sie lesen, wir nicht. Ein Konto ist freiwillig.")}>
            <LinkRow label={t("Create account", "Konto erstellen")} tone="accent" note={t("New here? Sign up with your email and a password.", "Neu hier? Registriere dich mit E-Mail und Passwort.")} onPress={() => setStep("create")} />
            <LinkRow label={t("Sign in", "Anmelden")} note={t("Already have an account? Use your password or a code from your email.", "Schon ein Konto? Mit Passwort oder einem Code aus deiner E-Mail.")} onPress={() => setStep("signin")} />
        </SettingsGroup>
    </View>
}

function CredentialsForm({ t, mode, onBack, onCode }: { t: Translate, mode: "create" | "signin", onBack: () => void, onCode?: (email: string) => void }) {
    const colors = useThemeColors()
    const [email, setEmail] = React.useState("")
    const [password, setPassword] = React.useState("")
    const [repeat, setRepeat] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [error, setError] = React.useState<string | null>(null)
    // S5: the sign-in waits for the link in a mail; the same device signs in again after the user opened it
    const [mailLink, setMailLink] = React.useState(false)
    const create = mode === "create"
    useJumpHere(create ? t("Create account", "Konto erstellen") : t("Sign in", "Anmelden"))
    // Settings stays mounted under the next page: the field lets go of the keyboard then (page-focus.ts)
    const emailRef = React.useRef<TextInputInstance>(null)
    useReleaseFocusOnLeave(emailRef)
    const passwordRef = React.useRef<TextInputInstance>(null)
    const repeatRef = React.useRef<TextInputInstance>(null)
    const [emailLeft, setEmailLeft] = React.useState(false)
    const strength = passwordStrength(password, email)
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    const ready = emailOk && (create ? strength >= 2 && repeat === password : password.length > 0) && !busy

    async function submit() {
        if (!ready) return
        setBusy(true)
        setError(null)
        try {
            if (create) await createAccount(email, password)
            else await signIn(email, password)
        }
        catch (failure) {
            setMailLink((failure as Error | null)?.name === "MailConfirmationError")
            setError(accountErrorText(t, failure, "sign-in"))
            setBusy(false)
        }
    }

    return <View className="gap-6">
        <SettingsGroup title={create ? t("Create account", "Konto erstellen") : t("Sign in", "Anmelden")}
            note={create
                ? t("You need this password on every new device. If you lose it and all your devices, the synced data is gone. A recovery code helps. You can save one next.",
                    "Dieses Passwort brauchst du auf jedem neuen Gerät. Verlierst du es und alle deine Geräte, sind die synchronisierten Daten weg. Ein Wiederherstellungscode hilft. Du kannst ihn gleich danach speichern.")
                : undefined}>
            <View className="gap-2 bg-sm-surface px-0 py-1">
                <TextInput {...accentInput} ref={emailRef} value={email} onChangeText={setEmail} placeholder={t("Email", "E-Mail")} placeholderTextColor={colors.smTextSubtle}
                    accessibilityLabel={t("Email", "E-Mail")} autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress"
                    keyboardType="email-address" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordRef.current?.focus()}
                    onBlur={() => setEmailLeft(true)} className={cn(FIELD, emailLeft && !!email.trim() && !emailOk && "border-2 border-sm-danger")} />
                {emailLeft && !!email.trim() && !emailOk && <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">
                    {t("This is not an email address. Write it like name@example.com.", "Das ist keine E-Mail-Adresse. Schreib sie wie name@example.com.")}
                </Text>}
                <PasswordField t={t} value={password} onChangeText={setPassword} label={t("Password", "Passwort")} newPassword={create} inputRef={passwordRef}
                    returnKeyType={create ? "next" : "go"} onSubmitEditing={create ? () => repeatRef.current?.focus() : () => void submit()} />
                {create && <StrengthMeter t={t} score={strength} />}
                {create && <RepeatField t={t} label={t("Repeat password", "Passwort wiederholen")} password={password} value={repeat} onChangeText={setRepeat} inputRef={repeatRef} onSubmitEditing={() => void submit()} />}
                {!!error && <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">{error}</Text>}
            </View>
        </SettingsGroup>
        <Button intent="primary" disabled={!ready} loading={busy} onPress={() => void submit()}>
            {create ? t("Create account", "Konto erstellen") : mailLink ? t("Continue", "Weiter") : t("Sign in", "Anmelden")}
        </Button>
        {!create && <SettingsGroup title={t("Other ways to sign in", "Anders anmelden")}>
            {onCode && <LinkRow label={t("Sign in with a code instead", "Stattdessen mit Code anmelden")} disabled={busy}
                note={t("We email you a 6-digit code. You don't need your password for it.", "Wir schicken dir einen 6-stelligen Code per E-Mail. Dein Passwort brauchst du dafür nicht.")}
                onPress={() => onCode(email.trim())} />}
            <LinkRow label={t("Forgot password", "Passwort vergessen")} disabled={busy}
                note={t("Opens the reset page on seanimemobile.com in your browser.", "Öffnet die Seite zum Zurücksetzen auf seanimemobile.com im Browser.")}
                onPress={() => openTab(RESET_PAGE)} />
        </SettingsGroup>}
        <Button intent="text" disabled={busy} onPress={onBack}>{t("Back", "Zurück")}</Button>
    </View>
}

const EMPTY_CODE = Array.from({ length: CODE_LENGTH }, () => "")

/**
 * Sign-in with a code: the email, then the 6-digit code from the mail in six boxes (a pasted code spreads over them, a
 * whole one signs in at once). Without "code only" the device then shows the ways to unlock the data (ApproveOnPhone).
 */
function CodeSignIn({ t, initialEmail, onBack }: { t: Translate, initialEmail: string, onBack: () => void }) {
    const colors = useThemeColors()
    const [email, setEmail] = React.useState(initialEmail)
    const [sentTo, setSentTo] = React.useState<string | null>(null)
    const [sentAt, setSentAt] = React.useState<number | null>(null)
    const [now, setNow] = React.useState(Date.now)
    const [digits, setDigits] = React.useState(EMPTY_CODE)
    const [busy, setBusy] = React.useState<"send" | "check" | null>(null)
    // the error itself, worded at render (a language change words it anew)
    const [failure, setFailure] = React.useState<unknown>(null)
    const emailRef = React.useRef<TextInputInstance>(null)
    const boxes = React.useRef<(TextInputInstance | null)[]>([])
    useReleaseFocusOnLeave(emailRef)
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    const wait = resendWait(sentAt, now)
    const waiting = wait > 0
    const code = codeOf(digits)

    React.useEffect(() => {
        if (!waiting) return
        const id = setInterval(() => setNow(Date.now()), 1000)
        return () => clearInterval(id)
    }, [waiting])

    async function send() {
        if (!emailOk || busy || waiting) return
        setBusy("send")
        setFailure(null)
        try {
            await sendSignInCode(email)
            const at = Date.now()
            setSentTo(email.trim())
            setSentAt(at)
            setNow(at)
            setDigits(EMPTY_CODE)
            setTimeout(() => boxes.current[0]?.focus(), 50)
        }
        catch (error) {
            setFailure(error)
        }
        finally {
            setBusy(null)
        }
    }

    async function check(value: string) {
        if (!sentTo || busy) return
        setBusy("check")
        setFailure(null)
        try {
            // on success the account screen moves on (ready, or the ways to unlock the data)
            await signInWithCode(sentTo, value)
        }
        catch (error) {
            setFailure(error)
            setDigits(EMPTY_CODE)
            setBusy(null)
            setTimeout(() => boxes.current[0]?.focus(), 50)
        }
    }

    function edit(change: CodeEdit) {
        setDigits(change.digits)
        setFailure(null)
        boxes.current[change.focus]?.focus()
        const whole = codeOf(change.digits)
        if (whole) void check(whole)
    }

    function otherAddress() {
        setSentTo(null)
        setFailure(null)
        setDigits(EMPTY_CODE)
    }

    useCloseOnBack(useBackHere(), () => sentTo === null ? onBack() : otherAddress())
    useJumpHere(sentTo === null ? t("Sign in with a code", "Mit Code anmelden") : t("Enter the code", "Code eingeben"), sentTo === null)

    if (sentTo === null) return <View className="gap-6">
        <SettingsGroup title={t("Sign in with a code", "Mit Code anmelden")}
            note={t("We email you a 6-digit code. You don't need your password for it.", "Wir schicken dir einen 6-stelligen Code per E-Mail. Dein Passwort brauchst du dafür nicht.")}>
            <View className="gap-2 bg-sm-surface px-0 py-1">
                <TextInput {...accentInput} ref={emailRef} value={email} onChangeText={setEmail} placeholder={t("Email", "E-Mail")} placeholderTextColor={colors.smTextSubtle}
                    accessibilityLabel={t("Email", "E-Mail")} autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress"
                    keyboardType="email-address" returnKeyType="send" onSubmitEditing={() => void send()} className={FIELD} />
                {failure !== null && <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">{accountErrorText(t, failure, "code")}</Text>}
            </View>
        </SettingsGroup>
        <Button intent="primary" disabled={!emailOk || waiting} loading={busy === "send"} onPress={() => void send()}>
            {waiting ? t(`Send code in ${wait} s`, `Code senden in ${wait} s`) : t("Send code", "Code senden")}
        </Button>
        <Button intent="text" disabled={!!busy} onPress={onBack}>{t("Back", "Zurück")}</Button>
    </View>

    return <View className="gap-6">
        <SettingsGroup title={t("Enter the code", "Code eingeben")}
            note={t(`We sent a 6-digit code to ${sentTo}. It works for 10 minutes.`, `Wir haben einen 6-stelligen Code an ${sentTo} geschickt. Er gilt 10 Minuten.`)}>
            <View className="gap-2 bg-sm-surface px-0 py-1">
                <CodeBoxes t={t} digits={digits} boxes={boxes} disabled={busy === "check"} invalid={failure !== null} onEdit={edit} />
                {failure !== null && <Text accessibilityRole="alert" className="px-1 text-[13px] leading-[19.5px] text-sm-danger">{accountErrorText(t, failure, "code")}</Text>}
            </View>
        </SettingsGroup>
        <Button intent="primary" disabled={!code} loading={busy === "check"} onPress={() => code && void check(code)}>{t("Sign in", "Anmelden")}</Button>
        <SettingsGroup title={t("No code?", "Kein Code da?")}>
            <LinkRow label={busy === "send" ? t("Sending…", "Wird gesendet …") : t("Send a new code", "Neuen Code senden")} chevron={false}
                value={waiting ? t(`in ${wait} s`, `in ${wait} s`) : undefined} disabled={waiting || !!busy}
                note={t("Check your spam folder first. You can ask again after a short wait.", "Schau zuerst im Spam-Ordner nach. Nach kurzer Wartezeit kannst du neu anfragen.")}
                onPress={() => void send()} />
            <LinkRow label={t("Use another email", "Andere E-Mail nutzen")} disabled={!!busy}
                note={t("Go back and type a different address.", "Zurück, um eine andere Adresse einzugeben.")}
                onPress={otherAddress} />
        </SettingsGroup>
    </View>
}

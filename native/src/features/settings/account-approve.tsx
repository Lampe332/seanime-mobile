import { Notice } from "@/components/shared/phone-kit"
import { Button } from "@/components/ui/button/button"
import { cn } from "@/components/ui/core/styling"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import type { PendingApproval } from "@/core/account/devices"
import {
    accountAtom, answerNumber, approvalDone, denyApproval, approvalProgress, askForApproval, keyNoticeAtom, recoveryCodeUsable, signedInWithCode,
    signOutHere, startFreshHere, unlockWithRecoveryCode,
} from "@/lib/account/account-app"
import { accountErrorText, formatSas, startApprovalAttempt } from "@/lib/account/account-view"
import { type Translate } from "@/lib/language/app-language"
import { NoScreenshots } from "@/features/account/account-prompts"
import { ConfirmSheet } from "@/features/settings/settings-confirm"
import { LinkRow, SettingsGroup } from "@/features/settings/settings-kit"
import { InputSheet } from "@/features/settings/account-sheets"
import { useAtomValue } from "jotai"
import React from "react"
import { View } from "react-native"


/* ---- New device without the key ---- */

export function ApproveOnPhone({ t }: { t: Translate }) {
    const account = useAtomValue(accountAtom)
    const notice = useAtomValue(keyNoticeAtom)
    const [attempt, setAttempt] = React.useState(0)
    const [status, setStatus] = React.useState<"asking" | "waiting" | "compare" | "confirmed" | "mismatch" | "denied" | "expired" | "failed">("asking")
    const [sas, setSas] = React.useState<string | null>(null)
    // the error itself, worded at render: a language change neither keeps an old text nor starts a new request
    const [failure, setFailure] = React.useState<unknown>(null)
    const [sheet, setSheet] = React.useState<"recovery" | "fresh" | "signout" | null>(null)
    const [answering, setAnswering] = React.useState(false)
    // a code sign-in starts fresh without the password; a new one is offered right after
    const askPassword = account.kind === "email" && !signedInWithCode()
    const pendingRef = React.useRef<PendingApproval | null>(null)
    // S1: "No" stops the polling at once; this request is over, "Ask again" makes a new one
    const pauseRef = React.useRef<() => void>(() => undefined)

    React.useEffect(() => {
        const attemptRun = startApprovalAttempt({
            ask: askForApproval,
            progress: approvalProgress,
            // before a number was shown there is nothing to answer: the request is only denied on the server
            end: pending => pending.shown ? answerNumber(pending, false) : denyApproval(pending.id),
            wait: (ms, run) => {
                const timer = setTimeout(run, ms)
                return () => clearTimeout(timer)
            },
            onPending: pending => {
                pendingRef.current = pending
            },
            onProgress: progress => {
                if (progress.state === "approved") return void approvalDone()
                if (progress.state === "denied" || progress.state === "expired") return setStatus(progress.state)
                if (progress.state === "compare") {
                    setSas(progress.sas)
                    // NEU-1: the key is taken only after the user said here that both devices show the same number
                    setStatus(progress.confirmed ? "confirmed" : "compare")
                }
                else setStatus("waiting")
            },
            onError: error => {
                setFailure(error)
                setStatus("failed")
            },
        })
        pauseRef.current = attemptRun.pause
        return attemptRun.stop
    }, [attempt])

    async function answer(same: boolean) {
        const pending = pendingRef.current
        if (!pending || answering) return
        if (!same) pauseRef.current()
        setAnswering(true)
        try {
            const progress = await answerNumber(pending, same)
            if (!same) return setStatus("mismatch")
            if (progress.state === "approved") return void approvalDone()
            if (progress.state === "denied" || progress.state === "expired") setStatus(progress.state)
            else if (progress.state === "compare" && progress.confirmed) setStatus("confirmed")
        }
        catch (error) {
            setFailure(error)
            setStatus("failed")
        }
        finally {
            setAnswering(false)
        }
    }

    const ended = status === "mismatch" || status === "denied" || status === "expired" || status === "failed"
    const statusText = status === "mismatch" ? t("The numbers didn't match. This could be an attack. Nothing was shared, and this request is over.",
        "Die Zahlen stimmen nicht überein. Das könnte ein Angriff sein. Es wurde nichts geteilt, und die Anfrage ist beendet.")
        : status === "denied" ? t("The request was denied.", "Die Anfrage wurde abgelehnt.")
        : status === "expired" ? t("The request expired.", "Die Anfrage ist abgelaufen.")
            : status === "failed" ? accountErrorText(t, failure)
                : status === "compare" ? t("Does your other device show the same number?", "Zeigt dein anderes Gerät dieselbe Zahl?")
                    : status === "confirmed" ? t("Now approve on your other device.", "Gib die Anmeldung jetzt auf deinem anderen Gerät frei.")
                        : t("Waiting for your other device…", "Warte auf dein anderes Gerät …")

    return <View className="gap-6">
        <NoScreenshots id="account-approve-here" />
        {notice === "key-changed" && <Notice text={t("Your account's key changed. Since this device last synced, the account switched to a key that none of your devices confirmed. This happens after Start fresh on another device, or when someone tries to break in. Nothing was imported or uploaded. If you didn't start fresh, don't approve this device and change your password.",
            "Der Schlüssel deines Kontos hat sich geändert. Seit dieses Gerät zuletzt synchronisiert hat, nutzt das Konto einen Schlüssel, den keines deiner Geräte bestätigt hat. Das passiert nach „Neu anfangen“ auf einem anderen Gerät oder wenn jemand in dein Konto eindringen will. Es wurde nichts importiert oder hochgeladen. Wenn du nicht neu angefangen hast, gib dieses Gerät nicht frei und ändere dein Passwort.")} />}
        <SettingsGroup title={t("Approve on another device", "Auf einem anderen Gerät freigeben")}
            note={t("Open Seanime Mobile on a device that is already signed in. It asks if this device may sign in.",
                "Öffne Seanime Mobile auf einem Gerät, das schon angemeldet ist. Es fragt, ob dieses Gerät sich anmelden darf.")}>
            <View className="items-center gap-2 bg-sm-surface-raised px-4 py-6">
                <Text accessibilityLabel={sas ? sas.split("").join(" ") : undefined}
                    className={cn("text-[34px] font-bold tracking-[3px]", (!sas || ended) && "text-sm-text-subtle")}>{sas ? formatSas(sas) : "··· ···"}</Text>
                <Text accessibilityRole={ended ? "alert" : undefined}
                    className={cn("text-center text-[15px] leading-[23px]", status === "mismatch" ? "text-sm-danger" : "text-sm-text-muted")}>{statusText}</Text>
            </View>
            {status === "compare" && <View className="flex-row gap-2 bg-sm-surface px-4 py-3">
                <Button intent="secondary" wrapperClassName="flex-1" disabled={answering} onPress={() => void answer(false)}>{t("No, different", "Nein, andere")}</Button>
                <Button intent="primary" wrapperClassName="flex-1" loading={answering} onPress={() => void answer(true)}>{t("Yes, same number", "Ja, dieselbe Zahl")}</Button>
            </View>}
            {ended && <LinkRow label={t("Ask again", "Neu anfragen")} tone="accent"
                note={t("Sends a new request to your other device.", "Schickt eine neue Anfrage an dein anderes Gerät.")} onPress={() => {
                setStatus("asking")
                setSas(null)
                setAttempt(count => count + 1)
            }} />}
        </SettingsGroup>
        {recoveryCodeUsable() && <SettingsGroup title={t("No other device?", "Kein anderes Gerät?")}>
            <LinkRow label={t("Use recovery code", "Wiederherstellungscode nutzen")}
                note={t("Unlock with the 26-character code you saved.", "Entsperre mit dem 26-stelligen Code, den du gespeichert hast.")} onPress={() => setSheet("recovery")} />
        </SettingsGroup>}
        <SettingsGroup title={t("Leave or start over", "Verlassen oder neu anfangen")}>
            <LinkRow label={t("Start fresh", "Neu anfangen")} tone="danger"
                note={t("Deletes the synced data in your account. Only if you have no other device and no recovery code.", "Löscht die synchronisierten Daten im Konto. Nur, wenn du kein anderes Gerät und keinen Wiederherstellungscode hast.")}
                onPress={() => setSheet("fresh")} />
            <LinkRow label={t("Sign out", "Abmelden")} tone="danger" note={t("The data on this device stays.", "Die Daten auf diesem Gerät bleiben.")} onPress={() => setSheet("signout")} />
        </SettingsGroup>
        <InputSheet t={t} open={sheet === "recovery"} onOpenChange={open => !open && setSheet(null)} title={t("Use recovery code", "Wiederherstellungscode nutzen")}
            text={t("Enter the 26 characters of your recovery code. Spaces don't matter.", "Gib die 26 Zeichen deines Wiederherstellungscodes ein. Leerzeichen sind egal.")}
            field="code" placeholder="ABCD EFGH …" action={t("Unlock", "Entsperren")} onSubmit={code => unlockWithRecoveryCode(code)} />
        <InputSheet t={t} open={sheet === "fresh"} onOpenChange={open => !open && setSheet(null)} title={t("Start fresh?", "Neu anfangen?")} danger field={askPassword ? "password" : "none"}
            text={t("Your synced data in the account is deleted for good and every other device is signed out. The data on this device stays and becomes the account's new data. Do this only if you have no other device and no recovery code.",
                "Die synchronisierten Daten im Konto werden endgültig gelöscht und alle anderen Geräte abgemeldet. Die Daten auf diesem Gerät bleiben und werden die neuen Daten des Kontos. Mach das nur, wenn du kein anderes Gerät und keinen Wiederherstellungscode hast.")}
            placeholder={t("Your password", "Dein Passwort")} action={t("Start fresh", "Neu anfangen")}
            onSubmit={password => startFreshHere(askPassword ? password : undefined)} />
        <ConfirmSheet open={sheet === "signout"} onOpenChange={open => !open && setSheet(null)} title={t("Sign out?", "Abmelden?")}
            text={t("The data on this device stays.", "Die Daten auf diesem Gerät bleiben.")} action={t("Sign out", "Abmelden")}
            onConfirm={() => void signOutHere().catch(error => toast.error(accountErrorText(t, error)))} />
    </View>
}

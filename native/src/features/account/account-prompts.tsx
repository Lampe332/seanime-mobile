// geschrieben nach: Plan „Account + Sync“ (Abschnitte 2, 6.4 Freigabe-Popup, 6.6 Import-Frage, 8 FLAG_SECURE) und settings/_components/backup-group.tsx (Sheet-Muster)

import { Button } from "@/components/ui/button/button"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Muted, Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import type { ApprovalRequest } from "@/core/account/client"
import type { ApproverTurn } from "@/core/account/devices"
import {
    accountAtom, answerApproval, approvalRequestsAtom, approveApproval, compareApproval, denyApproval, importDismissedAtom,
    importFromAccount, lastSyncAtom,
} from "@/lib/account/account-app"
import { confirmWithDeviceLock } from "@/lib/device/device-lock"
import { accountErrorText, accountPhase, formatSas, importFailureText } from "@/lib/account/account-view"
import { useTr } from "@/lib/language/app-language"
import { fillParts } from "@/lib/i18n/format"
import { reloadAppAsync } from "expo"
import { markAppReload } from "@/lib/device/reload-mark"
import { usePreventScreenCapture } from "expo-screen-capture"
import { useAtom, useAtomValue } from "jotai"
import React from "react"
import { View } from "react-native"

/*
 * The account's two questions that come up anywhere in the app: "Import your settings from your account?" on a device
 * that just signed in to an account with data, and "<device> wants to sign in" on a device that can approve a new one.
 */

export function AccountPrompts() {
    return <>
        <ImportQuestion />
        <ApprovalPopup />
    </>
}

/** No screenshots and no preview in Recents while mounted (Android FLAG_SECURE) */
export function NoScreenshots({ id }: { id: string }) {
    usePreventScreenCapture(id)
    return null
}

function ImportQuestion() {
    const t = useTr()
    const account = useAtomValue(accountAtom)
    const lastSync = useAtomValue(lastSyncAtom)
    const [dismissed, setDismissed] = useAtom(importDismissedAtom)
    const [busy, setBusy] = React.useState(false)
    const open = accountPhase({ loaded: account.loaded, signedIn: account.signedIn, hasKey: account.hasKey, lastResult: lastSync }) === "import" && !dismissed

    async function importNow() {
        setBusy(true)
        try {
            // a blocked import (rate limit, a key this device can't open, an ended session …) comes back as a state, not an error
            const failure = importFailureText(t, await importFromAccount())
            if (failure) {
                setBusy(false)
                return void toast.error(failure)
            }
            toast.success(t("Imported. The app restarts now.", "Importiert. Die App startet neu."))
            setTimeout(() => {
                markAppReload()
                void reloadAppAsync("account import")
            }, 800)
        }
        catch (error) {
            setBusy(false)
            toast.error(accountErrorText(t, error))
        }
    }

    return <Sheet title={t("Import your settings from your account?", "Einstellungen aus deinem Konto importieren?")} open={open || busy}
        onOpenChange={next => !next && !busy && setDismissed(true)}
        footer={<>
            <Button intent="secondary" wrapperClassName="flex-1" disabled={busy} onPress={() => setDismissed(true)}>{t("Not now", "Nicht jetzt")}</Button>
            <Button intent="primary" wrapperClassName="flex-1" loading={busy} onPress={() => void importNow()}>{t("Import", "Importieren")}</Button>
        </>}>
        <Text className="text-[15px] leading-[23px] text-sm-text-muted">
            {fillParts(t("Your settings, extensions, playlists, watch history and sign-ins from your account replace the ones on this device. A backup of this device is saved first, and {0} brings it back.",
                "Einstellungen, Erweiterungen, Playlists, Verlauf und Anmeldungen aus deinem Konto ersetzen die auf diesem Gerät. Vorher wird dieses Gerät gesichert, und {0} holt es zurück."),
            // the path in the words of the settings screens, so it matches what the user sees there in every language
            [t("Settings", "Einstellungen"), t("App", "App"), t("Backup", "Sicherung"), t("Undo last restore", "Letzte Wiederherstellung rückgängig")].join(" › "))}
        </Text>
    </Sheet>
}

const POLL_MS = 2000

function ApprovalPopup() {
    const requests = useAtomValue(approvalRequestsAtom)
    const [skipped, setSkipped] = React.useState<string[]>([])
    const request = requests.find(item => !skipped.includes(item.id)) ?? null
    if (!request) return null
    return <ApprovalSheet key={request.id} request={request} onClose={() => setSkipped(ids => [...ids, request.id])} />
}

function ApprovalSheet({ request, onClose }: { request: ApprovalRequest, onClose: () => void }) {
    const t = useTr()
    const [turn, setTurn] = React.useState<ApproverTurn | null>(null)
    const [sas, setSas] = React.useState<string | null>(null)
    const [busy, setBusy] = React.useState(false)
    const [ended, setEnded] = React.useState<string | null>(null)
    // NEU3-10: nothing is sent before the user asks for the number here
    const [started, setStarted] = React.useState(false)

    // step 2: this device sends its random number, then waits until the new device revealed its own
    React.useEffect(() => {
        if (!started) return
        let alive = true
        let timer: ReturnType<typeof setTimeout> | null = null
        const poll = async (current: ApproverTurn) => {
            try {
                const progress = await compareApproval(current)
                if (!alive) return
                if (progress.state === "compare") return setSas(progress.sas)
                if (progress.state !== "waiting") return setEnded(progress.state)
            }
            catch (error) {
                if (alive) setEnded(accountErrorText(t, error))
                return
            }
            timer = setTimeout(() => void poll(current), POLL_MS)
        }
        void answerApproval(request).then(answered => {
            if (!alive) return
            setTurn(answered)
            void poll(answered)
        }, error => alive && setEnded(accountErrorText(t, error)))
        return () => {
            alive = false
            if (timer) clearTimeout(timer)
        }
    }, [request, started, t])

    async function approve() {
        if (!turn) return
        setBusy(true)
        try {
            if (!(await confirmWithDeviceLock(t(`Approve ${request.deviceName}`, `${request.deviceName} freigeben`)))) return
            await approveApproval(turn)
            toast.success(t(`${request.deviceName} can now use your account.`, `${request.deviceName} kann jetzt dein Konto nutzen.`))
            onClose()
        }
        catch (error) {
            toast.error(accountErrorText(t, error))
        }
        finally {
            setBusy(false)
        }
    }

    async function deny() {
        setBusy(true)
        try {
            await denyApproval(request.id)
            toast.success(t(`${request.deviceName} was denied.`, `${request.deviceName} wurde abgelehnt.`))
            onClose()
        }
        catch (error) {
            // M-1: a deny that did not reach the server must not look like one; the sheet stays open to try again
            toast.error(accountErrorText(t, error))
        }
        finally {
            setBusy(false)
        }
    }

    return <Sheet title={t(`${request.deviceName} wants to sign in`, `${request.deviceName} möchte sich anmelden`)} open onOpenChange={open => !open && onClose()}
        footer={ended ? <Button intent="secondary" wrapperClassName="flex-1" onPress={onClose}>{t("Close", "Schließen")}</Button> : !started ? <>
            <Button intent="secondary" wrapperClassName="flex-1" disabled={busy} onPress={() => void deny()}>{t("Deny", "Ablehnen")}</Button>
            <Button intent="primary" wrapperClassName="flex-1" onPress={() => setStarted(true)}>{t("Show number", "Zahl zeigen")}</Button>
        </> : <>
            <Button intent="secondary" wrapperClassName="flex-1" disabled={busy} onPress={() => void deny()}>{t("No, different", "Nein, andere")}</Button>
            <Button intent="primary" wrapperClassName="flex-1" disabled={!sas} loading={busy} onPress={() => void approve()}>{t("Approve", "Freigeben")}</Button>
        </>}>
        <NoScreenshots id="account-approve" />
        <View className="gap-3">
            {ended
                ? <Text className="text-[15px] leading-[23px] text-sm-text-muted">{endedText(t, ended)}</Text>
                : !started
                    ? <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                        {fillParts(t("If you're signing in on {0} right now, show the number and compare it with the one there. If not, deny.",
                            "Wenn du dich gerade auf {0} anmeldest, zeig die Zahl und vergleiche sie mit der dort. Wenn nicht, lehne ab."), <DeviceName name={request.deviceName} />)}
                    </Text>
                    : sas
                    ? <>
                        <Text accessibilityLabel={sas.split("").join(" ")} className="text-center text-[34px] font-bold tracking-[3px]">{formatSas(sas)}</Text>
                        <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                            {fillParts(t("Does {0} show the same number? Approve only then, and confirm it there too. It gets your synced data and keys. If the numbers differ, tap No: this could be an attack.",
                                "Zeigt {0} dieselbe Zahl? Gib nur dann frei und bestätige sie dort auch. Das Gerät bekommt deine synchronisierten Daten und Schlüssel. Sind die Zahlen verschieden, tippe auf Nein: Das könnte ein Angriff sein."), <DeviceName name={request.deviceName} />)}
                        </Text>
                    </>
                    : <Muted className="text-[15px] leading-[23px]">{t("Getting the number…", "Zahl wird geholt …")}</Muted>}
        </View>
    </Sheet>
}

/** The asking device's name, bold inside a sentence: the user checks it before approving */
function DeviceName({ name }: { name: string }) {
    return <Text className="font-semibold text-sm-text">{name}</Text>
}

function endedText(t: ReturnType<typeof useTr>, ended: string): string {
    if (ended === "approved") return t("This request was approved already.", "Diese Anfrage wurde schon freigegeben.")
    if (ended === "denied") return t("This request was denied.", "Diese Anfrage wurde abgelehnt.")
    if (ended === "expired") return t("This request expired. The other device can ask again.", "Diese Anfrage ist abgelaufen. Das andere Gerät kann erneut anfragen.")
    return ended
}

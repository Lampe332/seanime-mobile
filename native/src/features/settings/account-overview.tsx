import { Notice, TextAction } from "@/components/shared/phone-kit"
import { toast } from "@/components/ui/toast/toast-store"
import {
    accountAtom, accountInfoAtom, changeEncryptionKey, disconnectGoogle, deleteSyncedData, deleteWholeAccount, importDismissedAtom, lastSyncAtom,
    lastSyncErrorAtom, listDevices, newPasswordOfferAtom, newRecoveryCode, resendConfirmation, signOutHere, skipNewPassword, syncingAtom, syncNow,
    turnOffCodeOnly, turnOffWebEdit, turnOnCodeOnly, turnOnWebEdit,
} from "@/lib/account/account-app"
import { accountDate, accountErrorText, eventText, syncFailureText, syncedAgo } from "@/lib/account/account-view"
import { sameEverywhereAtom } from "@/lib/account/same-everywhere"
import { appLanguageAtom, type Translate } from "@/lib/language/app-language"
import { ConfirmSheet } from "@/features/settings/settings-confirm"
import { InfoRow, LinkRow, LocalSwitch, SettingsGroup } from "@/features/settings/settings-kit"
import { InputSheet, RecoveryCodeSheet, ChangePasswordSheet, ChangeKeySheet, NewPasswordSheet } from "@/features/settings/account-sheets"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useAtom, useAtomValue, useSetAtom } from "jotai"
import React from "react"
import { View } from "react-native"


const DEVICES_KEY = ["account", "devices"]

/* ---- Signed in ---- */

export function Overview({ t }: { t: Translate }) {
    const account = useAtomValue(accountAtom)
    const info = useAtomValue(accountInfoAtom)
    // a Google account, or an e-mail one that signs in with codes only, has none to ask for
    const hasPassword = info ? info.hasPassword : account.kind === "email"
    const lastSync = useAtomValue(lastSyncAtom)
    const syncing = useAtomValue(syncingAtom)
    const setImportDismissed = useSetAtom(importDismissedAtom)
    const [sameEverywhere, setSameEverywhere] = useAtom(sameEverywhereAtom)
    const queryClient = useQueryClient()
    const [now, setNow] = React.useState(Date.now)
    const [sheet, setSheet] = React.useState<"recovery" | "password" | "signout" | "data" | "delete" | "google" | "code-only" | "web-edit" | "new-password" | null>(null)
    const [code, setCode] = React.useState<string | null>(null)
    const passwordOffer = useAtomValue(newPasswordOfferAtom)
    const [codeOnlyBusy, setCodeOnlyBusy] = React.useState(false)
    const [webEditBusy, setWebEditBusy] = React.useState(false)
    // S2: "Change encryption key" with the device list; `off`: a device the user tapped Remove on starts unticked
    const [keySheet, setKeySheet] = React.useState<{ off: string | null } | null>(null)
    // asked only while this device holds a session: signed out, the page shows the sign-in instead and asks nothing
    const devices = useQuery({ queryKey: DEVICES_KEY, queryFn: listDevices, enabled: account.signedIn })
    const language = useAtomValue(appLanguageAtom)

    React.useEffect(() => {
        const id = setInterval(() => setNow(Date.now()), 30_000)
        return () => clearInterval(id)
    }, [])

    const [resending, setResending] = React.useState(false)

    async function syncNowPressed() {
        try {
            await syncNow()
            void queryClient.invalidateQueries({ queryKey: DEVICES_KEY })
        }
        catch (error) {
            toast.error(accountErrorText(t, error))
        }
    }

    async function resend() {
        if (resending) return
        setResending(true)
        try {
            await resendConfirmation()
            toast.success(t("Sent. Check your inbox.", "Gesendet. Schau in dein Postfach."))
        }
        catch (error) {
            toast.error(accountErrorText(t, error))
        }
        finally {
            setResending(false)
        }
    }

    /** "Code only" off at once: the server deletes its copy of the key */
    async function codeOnlyOff() {
        setCodeOnlyBusy(true)
        try {
            await turnOffCodeOnly()
            toast.success(t("Code-only sign-in is off. Your synced data is end-to-end encrypted again.", "Die Anmeldung nur mit Code ist aus. Deine synchronisierten Daten sind wieder Ende-zu-Ende-verschlüsselt."))
        }
        catch (error) {
            toast.error(accountErrorText(t, error))
        }
        finally {
            setCodeOnlyBusy(false)
        }
    }

    /** "Edit on the website" off at once: the server locks every unlocked browser */
    async function webEditOff() {
        setWebEditBusy(true)
        try {
            await turnOffWebEdit()
            toast.success(t("Edit on the website is off. Any unlocked browser is locked again.", "„Auf der Website bearbeiten“ ist aus. Jeder entsperrte Browser ist wieder gesperrt."))
        }
        catch (error) {
            toast.error(accountErrorText(t, error))
        }
        finally {
            setWebEditBusy(false)
        }
    }

    const renewal = info?.recoveryRenewalNeeded || lastSync?.recoveryRenewalNeeded
    const syncError = useAtomValue(lastSyncErrorAtom)
    // a sync that failed after the last one that said something is the newer news
    const syncNote = syncFailureText(t, syncError) ?? syncNoteFor(t, lastSync?.state)
    // M-4, S4: a removed or signed-out device may still know the old key until the user changes it
    const keyChangePending = (info?.rotationRequired || lastSync?.rotationRequired) && lastSync?.state !== "key-untrusted"
    const shortDate = (seconds: number) => accountDate(language, seconds)

    return <View className="gap-6">
        {/* prompts, not sections: no group of their own, so they never become jump chips */}
        {passwordOffer && <Notice text={t("You signed in with a code. Set a new password now if you forgot the old one. Your other devices stay signed in.",
            "Du hast dich mit einem Code angemeldet. Leg jetzt ein neues Passwort fest, falls du das alte vergessen hast. Deine anderen Geräte bleiben angemeldet.")}>
            <TextAction label={t("Set a new password", "Neues Passwort festlegen")} onPress={() => setSheet("new-password")} />
            <TextAction label={t("Not now", "Nicht jetzt")} onPress={skipNewPassword} />
        </Notice>}
        {info && !info.emailVerified && <Notice text={t(`Confirm your email. We sent a link to ${info.email}. Everything works until then, but unconfirmed accounts are deleted after 7 days.`,
            `Bestätige deine E-Mail-Adresse. Wir haben einen Link an ${info.email} geschickt. Bis dahin funktioniert alles, aber unbestätigte Konten werden nach 7 Tagen gelöscht.`)}>
            <TextAction label={t("Resend email", "E-Mail erneut senden")} disabled={resending} onPress={() => void resend()} />
        </Notice>}

        <SettingsGroup title={t("Sync", "Synchronisierung")}
            note={t("Settings, extensions, playlists and watch history stay the same on all your devices.", "Einstellungen, Erweiterungen, Playlists und Verlauf bleiben auf allen deinen Geräten gleich.")}>
            {!!account.email && <InfoRow label={t("Signed in as", "Angemeldet als")} note={account.email} />}
            {lastSync?.state === "import-available" && <LinkRow label={t("Import your settings", "Einstellungen importieren")} tone="accent"
                note={t("Your account has data from another device. Bring it to this one.", "Dein Konto hat Daten von einem anderen Gerät. Hol sie auf dieses.")} onPress={() => setImportDismissed(false)} />}
            {/* the status under the action, not beside it: as a value it took 55 % of the row, and in Russian the label broke
                mid-word ("Синхронизирова/ть") while the status was cut ("Синхронизировано 5 м…") */}
            <LinkRow label={syncing ? t("Syncing…", "Wird synchronisiert …") : t("Sync now", "Jetzt synchronisieren")} disabled={syncing} tone={syncing ? undefined : "accent"}
                note={[syncedAgo(t, account.lastSyncAt, Math.max(now, account.lastSyncAt ?? 0)), syncNote].filter(Boolean).join("\n")} chevron={false}
                onPress={() => void syncNowPressed()} />
            {/* until the account's data is imported here, this device has nothing to give to the others */}
            <LocalSwitch label={t("Everything the same on all devices", "Alles auf allen Geräten gleich")}
                note={t("Also syncs the layout, app language, status bar, card size and Anime4K. The settings of this device go to the others. Video decoding and external players stay separate.",
                    "Synchronisiert auch Layout, App-Sprache, Statusleiste, Kartengröße und Anime4K. Die Einstellungen dieses Geräts gehen an die anderen. Video-Dekodierung und externe Player bleiben getrennt.")}
                checked={sameEverywhere} disabled={lastSync?.state === "import-available"}
                onCheckedChange={checked => {
                    setSameEverywhere(checked)
                    void syncNowPressed()
                }} />
            {/* the device keeps its old key: it joins again only through a new sign-in (password, recovery code or approval) */}
            {(lastSync?.state === "key-untrusted" || lastSync?.state === "key-changed") && <LinkRow label={t("Sign out to join again", "Abmelden, um dich neu zu verbinden")}
                tone="accent" note={t("The data on this device stays. Then sign in again.", "Die Daten auf diesem Gerät bleiben. Danach meldest du dich neu an.")} onPress={() => setSheet("signout")} />}
        </SettingsGroup>

        <SettingsGroup title={t("Devices", "Geräte")} note={t("Only the devices you keep get a new key. Removing a device or leaving it out signs it out for good, so it can't read anything new.",
            "Nur die Geräte, die du behältst, bekommen einen neuen Schlüssel. Ein entferntes oder weggelassenes Gerät ist endgültig abgemeldet und kann nichts Neues mehr lesen.")}>
            {devices.data?.map(device => <LinkRow key={device.id} label={device.name} tone={device.verified && !device.signedOut ? undefined : "danger"}
                note={!device.verified
                    ? t("Not added by one of your devices. Remove it if you don't know it.", "Nicht von einem deiner Geräte hinzugefügt. Entferne es, wenn du es nicht kennst.")
                    : device.signedOut ? t(`Signed out on ${shortDate(device.signedOutAt!)}. It gets no new key.`, `Abgemeldet am ${shortDate(device.signedOutAt!)}. Es bekommt keinen neuen Schlüssel.`)
                        : device.current ? t("This device", "Dieses Gerät") : t(`Last seen ${shortDate(device.lastSeenAt)}`, `Zuletzt ${shortDate(device.lastSeenAt)}`)}
                value={device.current ? undefined : t("Remove", "Entfernen")} chevron={!device.current} disabled={device.current} onPress={() => setKeySheet({ off: device.id })} />)}
            {devices.isError && <LinkRow label={t("Couldn't load the devices", "Geräte konnten nicht geladen werden")} note={accountErrorText(t, devices.error)}
                value={devices.isFetching ? t("Loading…", "Wird geladen …") : t("Try again", "Erneut versuchen")} chevron={false} disabled={devices.isFetching}
                onPress={() => void devices.refetch()} />}
            {devices.isPending && !devices.isError && <InfoRow label={t("Loading…", "Wird geladen …")} />}
            <LinkRow label={t("Change encryption key", "Schlüssel wechseln")} tone={keyChangePending ? "accent" : undefined}
                note={keyChangePending
                    ? t("A device was removed or signed out. Until you change the key, it may still read what you sync.", "Ein Gerät wurde entfernt oder abgemeldet. Bis du den Schlüssel wechselst, kann es noch lesen, was du synchronisierst.")
                    : t("Pick the devices that keep access. All others are removed.", "Wähle die Geräte, die Zugang behalten. Alle anderen werden entfernt.")}
                // the sheet needs the device list: without it the row waits (the Loading / Retry row above says why)
                disabled={!devices.data} onPress={() => devices.data && setKeySheet({ off: null })} />
        </SettingsGroup>

        {!!info?.events?.length && <SettingsGroup title={t("Security events", "Sicherheitsereignisse")}
            note={t("Each one was also sent to your email.", "Zu jedem hast du auch eine E-Mail bekommen.")}>
            {/* NEU4-5: all of them; the server sends the newest 20 and the newest of each kind, so none can be pushed out */}
            {info.events.map((event, index) => <InfoRow key={`${event.at}-${index}`} label={eventText(t, event)} value={shortDate(event.at)} />)}
        </SettingsGroup>}

        <SettingsGroup title={t("Sign-in and access", "Anmeldung und Zugriff")}>
            <LinkRow label={info?.hasRecovery && !renewal ? t("Make a new recovery code", "Neuen Wiederherstellungscode erstellen") : t("Save a recovery code", "Wiederherstellungscode speichern")}
                tone={renewal || !info?.hasRecovery ? "accent" : undefined}
                note={renewal ? t("Your recovery code stopped working when a device was removed. Save a new one.", "Dein Wiederherstellungscode gilt nicht mehr, seit ein Gerät entfernt wurde. Speichere einen neuen.")
                    : info?.hasRecovery ? t("Only needed if you lose all your devices at once. The new code replaces the old one.", "Nur nötig, wenn alle deine Geräte auf einmal weg sind. Der neue Code ersetzt den alten.")
                        : t("Only needed if you lose all your devices at once.", "Nur nötig, wenn alle deine Geräte auf einmal weg sind.")}
                onPress={() => setSheet("recovery")} />
            {account.kind === "email" && <LinkRow label={t("Change password", "Passwort ändern")} note={t("You need your current password. Your other devices are signed out.", "Du brauchst dein aktuelles Passwort. Deine anderen Geräte werden abgemeldet.")} onPress={() => setSheet("password")} />}
            {account.kind === "email" && info?.googleLinked && <LinkRow label={t("Disconnect Google", "Google trennen")}
                note={t("Google sign-in is linked to this account. After disconnecting, you sign in with email and password.", "Die Google-Anmeldung ist mit diesem Konto verknüpft. Nach dem Trennen meldest du dich mit E-Mail und Passwort an.")} onPress={() => setSheet("google")} />}
            {/* opt-in: on, the server holds the key; turning it on asks for the password, turning it off is immediate */}
            {account.kind === "email" && info?.hasPassword && <LocalSwitch label={t("Sign in with an email code only", "Nur mit E-Mail-Code anmelden")}
                note={t("Seanime can then read your synced data. When off, it stays end-to-end encrypted.", "Seanime kann deine synchronisierten Daten dann lesen. Wenn aus, bleiben sie Ende-zu-Ende-verschlüsselt.")}
                checked={info.codeOnly === true} disabled={codeOnlyBusy}
                onCheckedChange={checked => checked ? setSheet("code-only") : void codeOnlyOff()} />}
            {/* opt-in, off by default: turning it on asks for the password (or a recent Google sign-in), turning it off is immediate */}
            {info && <LocalSwitch label={t("Edit on the website", "Auf der Website bearbeiten")}
                note={t("Lets you unlock and change your settings at seanimemobile.com. When off, the key stays only on your devices.",
                    "Damit kannst du deine Einstellungen auf seanimemobile.com entsperren und ändern. Wenn aus, bleibt der Schlüssel nur auf deinen Geräten.")}
                checked={info.webEdit === true} disabled={webEditBusy}
                onCheckedChange={checked => checked ? setSheet("web-edit") : void webEditOff()} />}
        </SettingsGroup>

        <SettingsGroup title={t("Sign out or delete", "Abmelden oder löschen")}>
            <LinkRow label={t("Sign out", "Abmelden")} tone="danger" note={t("The data on this device stays. Sync stops until you sign in again.", "Die Daten auf diesem Gerät bleiben. Die Synchronisierung stoppt, bis du dich wieder anmeldest.")} onPress={() => setSheet("signout")} />
            <LinkRow label={t("Delete synced data", "Synchronisierte Daten löschen")} tone="danger"
                note={t("Deletes the encrypted copy in your account. Your devices keep their data.", "Löscht die verschlüsselte Kopie im Konto. Deine Geräte behalten ihre Daten.")} onPress={() => setSheet("data")} />
            <LinkRow label={t("Delete account", "Konto löschen")} tone="danger"
                note={t("Deletes your account, its devices and the synced data for good.", "Löscht Konto, Geräte und synchronisierte Daten endgültig.")} onPress={() => setSheet("delete")} />
        </SettingsGroup>

        <InputSheet t={t} open={sheet === "recovery"} onOpenChange={open => !open && setSheet(null)} title={t("Save a recovery code", "Code speichern")}
            field={hasPassword ? "password" : "none"}
            text={hasPassword
                ? t("Enter your password. The code is shown only once. Keep it somewhere safe, like a password manager.", "Gib dein Passwort ein. Der Code wird nur einmal angezeigt. Bewahre ihn sicher auf, z. B. im Passwortmanager.")
                : t("The code is shown only once. Keep it somewhere safe, like a password manager.", "Der Code wird nur einmal angezeigt. Bewahre ihn sicher auf, z. B. im Passwortmanager.")}
            placeholder={t("Your password", "Dein Passwort")} action={t("Show code", "Code anzeigen")} onSubmit={async password => setCode(await newRecoveryCode(hasPassword ? password : undefined))} />
        <RecoveryCodeSheet t={t} code={code} onDone={() => setCode(null)} />
        <ChangePasswordSheet t={t} open={sheet === "password"} onOpenChange={open => !open && setSheet(null)} email={account.email ?? ""} />
        <ConfirmSheet open={sheet === "signout"} onOpenChange={open => !open && setSheet(null)} title={t("Sign out?", "Abmelden?")}
            text={t("The data on this device stays. Sync stops until you sign in again.", "Die Daten auf diesem Gerät bleiben. Die Synchronisierung stoppt, bis du dich wieder anmeldest.")}
            action={t("Sign out", "Abmelden")} onConfirm={() => void signOutHere().catch(error => toast.error(accountErrorText(t, error)))} />
        <ConfirmSheet open={sheet === "data"} onOpenChange={open => !open && setSheet(null)} title={t("Delete synced data?", "Synchronisierte Daten löschen?")} danger
            text={t("The encrypted copy in your account is deleted. Your devices keep their data, and this one uploads again at the next sync. Sign out first if you want sync to stop.",
                "Die verschlüsselte Kopie im Konto wird gelöscht. Deine Geräte behalten ihre Daten, und dieses lädt sie bei der nächsten Synchronisierung wieder hoch. Melde dich vorher ab, wenn nichts mehr synchronisiert werden soll.")}
            action={t("Delete", "Löschen")} onConfirm={() => void deleteSyncedData().then(() => toast.success(t("Synced data deleted.", "Synchronisierte Daten gelöscht.")), error => toast.error(accountErrorText(t, error)))} />
        <InputSheet t={t} open={sheet === "delete"} onOpenChange={open => !open && setSheet(null)} title={t("Delete account?", "Konto löschen?")} danger field={account.kind === "email" ? "password" : "none"}
            text={t("Your account, its devices and the synced data are deleted for good. The data on this device stays.", "Konto, Geräte und synchronisierte Daten werden endgültig gelöscht. Die Daten auf diesem Gerät bleiben.")}
            placeholder={t("Your password", "Dein Passwort")} action={t("Delete account", "Konto löschen")}
            onSubmit={async password => {
                await deleteWholeAccount(password)
                toast.success(t("Account deleted.", "Konto gelöscht."))
            }} />
        {keySheet && devices.data && <ChangeKeySheet t={t} devices={devices.data} off={keySheet.off} password={account.kind === "email"}
            onClose={() => setKeySheet(null)}
            onSubmit={async (keep, password) => {
                await changeEncryptionKey(keep, account.kind === "email" ? password : undefined)
                void queryClient.invalidateQueries({ queryKey: DEVICES_KEY })
                toast.success(t("Done. Only the devices you kept can read what you sync from now on.", "Fertig. Nur die behaltenen Geräte können ab jetzt lesen, was du synchronisierst."))
            }} />}
        <InputSheet t={t} open={sheet === "google"} onOpenChange={open => !open && setSheet(null)} title={t("Disconnect Google?", "Google trennen?")} danger
            text={t("You can then no longer sign in to this account with Google. Use your email and password instead.", "Du kannst dich dann nicht mehr mit Google anmelden. Nutze stattdessen E-Mail und Passwort.")}
            placeholder={t("Your password", "Dein Passwort")} action={t("Disconnect", "Trennen")}
            onSubmit={async password => {
                await disconnectGoogle(password)
                toast.success(t("Google disconnected.", "Google getrennt."))
            }} />
        <InputSheet t={t} open={sheet === "code-only"} onOpenChange={open => !open && setSheet(null)} title={t("Sign in with a code only?", "Nur mit Code anmelden?")} danger
            text={t("Seanime gets the key to your synced data and can read it: settings, history, playlists, extensions and their keys. A code from your email is then enough to get everything on a new device, without your password or another device. Anyone who gets into your email can then read your synced data too. You can turn this off at any time. Our copy of the key is then deleted at once.",
                "Seanime bekommt den Schlüssel zu deinen synchronisierten Daten und kann sie lesen: Einstellungen, Verlauf, Playlists, Erweiterungen und ihre Schlüssel. Ein Code aus deiner E-Mail reicht dann, um auf einem neuen Gerät alles zu bekommen, ohne Passwort und ohne anderes Gerät. Wer in dein E-Mail-Postfach kommt, kann deine synchronisierten Daten dann auch lesen. Du kannst das jederzeit ausschalten. Unsere Kopie des Schlüssels wird dann sofort gelöscht.")}
            placeholder={t("Your password", "Dein Passwort")} action={t("Turn on", "Einschalten")}
            onSubmit={async password => {
                await turnOnCodeOnly(password)
                toast.success(t("Code-only sign-in is on.", "Die Anmeldung nur mit Code ist an."))
            }} />
        <InputSheet t={t} open={sheet === "web-edit"} onOpenChange={open => !open && setSheet(null)} title={t("Edit on the website?", "Auf der Website bearbeiten?")}
            field={info?.hasPassword ? "password" : "none"}
            text={t("Once you unlock your settings at seanimemobile.com, your browser holds the key to your synced data while you edit. It is kept in memory only. You get an email each time. When you turn this off, every unlocked browser is locked again at once.",
                "Wenn du deine Einstellungen auf seanimemobile.com entsperrst, hat dein Browser den Schlüssel zu deinen synchronisierten Daten, solange du bearbeitest. Er liegt nur im Arbeitsspeicher. Du bekommst jedes Mal eine E-Mail. Schaltest du das aus, ist jeder entsperrte Browser sofort wieder gesperrt.")}
            placeholder={t("Your password", "Dein Passwort")} action={t("Turn on", "Einschalten")}
            onSubmit={async password => {
                await turnOnWebEdit(info?.hasPassword ? password : undefined)
                toast.success(t("Edit on the website is on.", "„Auf der Website bearbeiten“ ist an."))
            }} />
        <NewPasswordSheet t={t} open={sheet === "new-password"} onOpenChange={open => !open && setSheet(null)} email={account.email ?? info?.email ?? ""} googleLinked={!!info?.googleLinked} />
    </View>
}

function syncNoteFor(t: Translate, state: string | undefined): string | undefined {
    switch (state) {
        case "key-changed": return t("This device no longer gets the account's key. To join again, sign out and sign in with your password, your recovery code or an approval from another device.",
            "Dieses Gerät bekommt den Schlüssel des Kontos nicht mehr. Um wieder Zugang zu bekommen, melde dich ab und wieder an: mit deinem Passwort, deinem Wiederherstellungscode oder einer Freigabe von einem anderen Gerät.")
        case "key-untrusted": return t("Sync stopped. The account's key changed, and none of your devices confirmed it. This happens after Start fresh on another device, when this device missed more than one key change, or when someone tries to break in. Nothing was imported or uploaded. To join again, sign out and sign in with your password, your recovery code or an approval from another device.",
            "Synchronisierung gestoppt. Der Schlüssel des Kontos hat sich geändert, und keines deiner Geräte hat das bestätigt. Das passiert nach „Neu anfangen“ auf einem anderen Gerät, wenn dieses Gerät mehr als einen Schlüsselwechsel verpasst hat oder wenn jemand in dein Konto eindringen will. Es wurde nichts importiert oder hochgeladen. Um wieder Zugang zu bekommen, melde dich ab und wieder an: mit deinem Passwort, deinem Wiederherstellungscode oder einer Freigabe von einem anderen Gerät.")
        case "rate-limited": return t("Too many syncs. Paused for a moment.", "Zu viele Synchronisierungen. Kurz pausiert.")
        case "rollback-rejected": return t("Your account sent older data than this device already has. Nothing was changed.", "Dein Konto hat ältere Daten geschickt, als dieses Gerät schon hat. Es wurde nichts geändert.")
        default: return undefined
    }
}

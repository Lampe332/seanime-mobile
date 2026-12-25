// geschrieben nach: Seanime_Tracking_Dienste_Plan.md §4 (UI) und §6 (Texte), Plex-Anmeldung in settings-mediaserver.tsx

import { useThemeColors } from "@/lib/theme/appearance"
import { MDBLIST_KEY_INVALID, type MdblistList, type TrackerDeviceStart, type TrackerService, type TrackerServiceStatus, useCancelTrackerDevice, useDisconnectTracker, usePollTrackerDevice, useRetryTracker, useSaveTrackerSettings, useMdblistKey, useMdblistLists, useSaveMdblistKey, useStartTrackerDevice, useTrackerOverview } from "@/api/hooks/trackers.hooks"
import { Button } from "@/components/ui/button/button"
import { Sheet } from "@/components/ui/sheet/sheet"
import { Text } from "@/components/ui/text/text"
import { toast } from "@/components/ui/toast/toast-store"
import { plural, type Translate } from "@/lib/language/app-language"
import { haptic } from "@/lib/device/feedback"
import { copyToClipboard, openInAppBrowser } from "@/lib/helpers/browser"
import { MalSection } from "@/features/settings/mal-section"
import { MdblistListSheet } from "@/features/settings/mdblist-list-sheet"
import { ConfirmSheet } from "@/features/settings/settings-confirm"
import { InfoRow, LinkRow, LocalSwitch, SettingsGroup } from "@/features/settings/settings-kit"
import { TextSettingRow } from "@/features/settings/settings-text-row"
import { type DeviceFailure, deviceFailureOf, devicePollMs, typedAddress, disconnectText, mdblistAllowance, shownTrackers, TRACKER_NAMES, trackerRowState, trackerSwitchesShown } from "@/features/settings/logic/settings-trackers"
import React from "react"
import { ActivityIndicator, View } from "react-native"

/*
 * Settings › Tracking services. One group per service (Trakt, SIMKL, MDBList): its state, Connect or
 * Disconnect, the two sending switches (both off until turned on) and, when entries wait, their count with Send again.
 * Connecting Trakt or SIMKL opens a sheet with the code to enter on the service's page; it checks by itself until the code is confirmed,
 * declined or expired. A build without the service's client ID shows "Not available in this build" instead.
 */

export function SettingsTrackersSection({ t }: { t: Translate }) {
    const { data: overview, isLoading, isError, refetch } = useTrackerOverview()
    const [trakt, simkl, mdblist] = shownTrackers(overview)

    // MyAnimeList first: it answers from the app's own core, whatever the trackers do
    if (isLoading || isError || !overview) return <>
        <MalSection t={t} />
        <SettingsGroup title={t("Tracking services", "Tracking-Dienste")}>
            {isLoading ? <InfoRow label={t("Loading…", "Wird geladen …")} />
                : isError || !overview ? <LinkRow label={t("Could not load the tracking services", "Tracking-Dienste konnten nicht geladen werden")} chevron={false}
                    note={t("Tap to try again.", "Tippe, um es noch einmal zu versuchen.")} onPress={() => void refetch()} /> : null}
        </SettingsGroup>
    </>

    return <>
        <MalSection t={t} />
        {/* The page's sentence above every service, styled as a group's note (under the Trakt heading it read as Trakt's) */}
        <Text className="px-1 text-[13px] leading-[19.5px] text-sm-text-subtle">
            {trakt.available
                ? t("Trakt, SIMKL and MDBList are sites that log what you watch. The app sends them your progress. AniList stays your main list.", "Trakt, SIMKL und MDBList sind Seiten, die festhalten, was du schaust. Die App sendet ihnen deinen Fortschritt. AniList bleibt deine Hauptliste.")
                : t("SIMKL and MDBList are sites that log what you watch. The app sends them your progress. AniList stays your main list.", "SIMKL und MDBList sind Seiten, die festhalten, was du schaust. Die App sendet ihnen deinen Fortschritt. AniList bleibt deine Hauptliste.")}
        </Text>
        {/* Trakt only with its client ID in the build */}
        {trakt.available && <SettingsGroup title="Trakt">
            <DeviceRows t={t} status={trakt} />
        </SettingsGroup>}
        <SettingsGroup title="SIMKL">
            <DeviceRows t={t} status={simkl} />
        </SettingsGroup>
        <SettingsGroup title="MDBList">
            <MdblistRows t={t} status={mdblist} />
        </SettingsGroup>
    </>
}

/** Trakt and SIMKL: signed in with a code; SIMKL also asks for its attribution line and link */
function DeviceRows({ t, status }: { t: Translate, status: TrackerServiceStatus }) {
    const name = TRACKER_NAMES[status.service]
    const simkl = status.service === "simkl"
    const [connecting, setConnecting] = React.useState(false)
    const [attempt, setAttempt] = React.useState(0)
    const state = trackerRowState(status)

    function connect() {
        haptic("tick")
        setAttempt(value => value + 1)
        setConnecting(true)
    }

    if (state === "unavailable") return <InfoRow label={t("Not available in this version of the app", "In dieser App-Version nicht verfügbar")} />
    return <>
        {state === "connected"
            ? <ConnectedRows t={t} status={status} />
            : <LinkRow label={t("Connect", "Verbinden")} tone="accent"
                note={state === "signedOut"
                    ? t("{0} signed you out. Connect again to keep sending.", "{0} hat dich abgemeldet. Verbinde dich neu, damit weiter gesendet wird.").replace("{0}", name)
                    : undefined}
                onPress={connect} />}
        {trackerSwitchesShown(status) && <SendRows t={t} status={status} />}
        {simkl && <LinkRow label={t("Tracking by SIMKL", "Tracking über SIMKL")} note="simkl.com" onPress={() => openInAppBrowser("https://simkl.com")} />}
        <DeviceConnectSheet key={attempt} t={t} service={status.service} open={connecting} onOpenChange={setConnecting} />
    </>
}

/** MDBList, read only: the own API key (MDBList checks it before it is kept), today's allowance and the own lists; a list opens its titles */
function MdblistRows({ t, status }: { t: Translate, status: TrackerServiceStatus }) {
    // no adapter: MDBList sends nothing, "available" does not matter here
    const connected = status.connected
    const { data: key } = useMdblistKey(connected)
    const { data: own } = useMdblistLists(connected)
    // the picked list stays while its sheet slides out
    const [picked, setPicked] = React.useState<MdblistList | null>(null)
    const [listOpen, setListOpen] = React.useState(false)
    const save = useSaveMdblistKey(reason => toast.error(reason === MDBLIST_KEY_INVALID
        ? t("This key was not accepted.", "Dieser Schlüssel wurde nicht angenommen.")
        : t("MDBList could not be reached. Try again later.", "MDBList ist nicht erreichbar. Versuch es später noch einmal.")))
    return <>
        {/* value stays "": the kept key never comes back into the app */}
        <TextSettingRow label={t("MDBList API key", "MDBList-API-Schlüssel")} value="" secure
            empty={connected ? "••••••" : t("Not set", "Nicht gesetzt")}
            sheetTitle={t("MDBList API key", "MDBList-API-Schlüssel")}
            note={t("Find it on mdblist.com under Preferences, API Access.", "Du findest ihn auf mdblist.com unter Preferences, API Access.")}
            onApply={value => {
                const given = value.trim()
                if (given) save.mutate({ key: given }, { onSuccess: () => toast.success(t("Saved", "Gespeichert")) })
            }} />
        {connected && <ConnectedRows t={t} status={status} note={mdblistAllowance(t, key)} />}
        {connected && (own?.lists ?? []).map(list => <LinkRow key={list.id} label={list.name}
            note={plural(t, list.items, ["1 title", "{0} titles"], ["1 Titel", "{0} Titel"])}
            onPress={() => {
                setPicked(list)
                setListOpen(true)
            }} />)}
        {picked && <MdblistListSheet key={picked.id} t={t} list={picked} open={listOpen} onOpenChange={setListOpen} />}
        <LinkRow label={t("Ratings from MDBList", "Wertungen von MDBList")} note="mdblist.com" onPress={() => openInAppBrowser("https://mdblist.com")} />
    </>
}

/** The account and Disconnect; `note` is the service's own line (SIMKL asks for its attribution) */
function ConnectedRows({ t, status, note }: { t: Translate, status: TrackerServiceStatus, note?: string }) {
    const name = TRACKER_NAMES[status.service]
    const { mutate: disconnect, isPending } = useDisconnectTracker(status.service)
    const [asking, setAsking] = React.useState(false)
    return <>
        <InfoRow label={status.username
            ? t("Connected as {0}", "Verbunden als {0}").replace("{0}", status.username)
            : t("Connected", "Verbunden")}
            note={note} />
        <LinkRow label={t("Disconnect", "Trennen")} tone="danger" chevron={false} disabled={isPending} onPress={() => setAsking(true)} />
        <ConfirmSheet open={asking} onOpenChange={setAsking} danger
            title={t("Disconnect {0}?", "{0} trennen?").replace("{0}", name)}
            text={disconnectText(t, status.service)}
            action={t("Disconnect", "Trennen")} onConfirm={() => disconnect()} />
    </>
}

/** The two switches and the waiting entries; a switch shows its new value while it saves */
function SendRows({ t, status }: { t: Translate, status: TrackerServiceStatus }) {
    const { mutate: save, isPending: saving, variables } = useSaveTrackerSettings(status.service)
    const { mutate: retry, isPending: retrying } = useRetryTracker(status.service)
    const sendAuto = saving && variables?.sendAuto !== undefined ? variables.sendAuto : status.sendAuto
    const sendManual = saving && variables?.sendManual !== undefined ? variables.sendManual : status.sendManual
    const counts = [
        status.waiting > 0 ? plural(t, status.waiting, ["1 waiting to be sent", "{0} waiting to be sent"], ["1 wartet aufs Senden", "{0} warten aufs Senden"]) : null,
        status.gaveUp > 0 ? plural(t, status.gaveUp, ["1 could not be sent", "{0} could not be sent"], ["1 konnte nicht gesendet werden", "{0} konnten nicht gesendet werden"]) : null,
    ].filter(Boolean).join(". ")
    return <>
        <LocalSwitch label={t("Send watched episodes automatically", "Gesehene Folgen automatisch senden")}
            note={t("Sent when an episode reaches 80 %. Off in incognito mode.", "Wird bei 80\u00a0% einer Folge gesendet. Im Inkognito-Modus aus.")}
            checked={sendAuto} defaultChecked={false} disabled={saving} onCheckedChange={value => save({ sendAuto: value })} />
        <LocalSwitch label={t("Also send episodes I mark myself", "Auch selbst markierte Folgen senden")}
            checked={sendManual} defaultChecked={false} disabled={saving} onCheckedChange={value => save({ sendManual: value })} />
        {!!counts && <LinkRow label={t("Send again", "Erneut senden")} note={counts} chevron={false} disabled={retrying} onPress={() => retry()} />}
    </>
}

type Phase = { step: "starting" } | { step: "waiting", code: TrackerDeviceStart } | { step: "failed", failure: DeviceFailure }

function failureText(t: Translate, failure: DeviceFailure, name: string): string {
    switch (failure) {
        case "unavailable":
            return t("Not available in this version of the app", "In dieser App-Version nicht verfügbar")
        case "expired":
            return t("The code expired. Try again.", "Der Code ist abgelaufen. Versuch es noch einmal.")
        case "denied":
            return t("The sign-in was declined on {0}.", "Die Anmeldung wurde bei {0} abgelehnt.").replace("{0}", name)
        default:
            return t("{0} could not be reached. Try again.", "{0} ist gerade nicht erreichbar. Versuch es noch einmal.").replace("{0}", name)
    }
}

/**
 * The code to enter on the service's page, Copy code and Open page, then a check at the service's pace until it is confirmed
 * (the sheet closes), declined or expired. Cancel or closing the sheet ends the waiting sign-in in the core.
 */
function DeviceConnectSheet({ t, service, open, onOpenChange }: { t: Translate, service: TrackerService, open: boolean, onOpenChange: (open: boolean) => void }) {
    const colors = useThemeColors()
    const name = TRACKER_NAMES[service]
    const { mutate: start } = useStartTrackerDevice(service)
    const { mutateAsync: poll } = usePollTrackerDevice(service)
    const { mutate: cancel } = useCancelTrackerDevice(service)
    const [phase, setPhase] = React.useState<Phase>({ step: "starting" })
    const code = phase.step === "waiting" ? phase.code : null

    const askForCode = React.useCallback(() => {
        start(undefined, {
            onSuccess: answer => setPhase(answer ? { step: "waiting", code: answer } : { step: "failed", failure: "unreachable" }),
            onError: error => setPhase({ step: "failed", failure: deviceFailureOf(error) }),
        })
    }, [start])

    // the row mounts the sheet anew for each opening (key), so it starts as "starting": the first code is asked for once it opens
    React.useEffect(() => {
        if (open) askForCode()
    }, [open, askForCode])

    function requestCode() {
        setPhase({ step: "starting" })
        askForCode()
    }

    React.useEffect(() => {
        if (!code || !open) return
        let stopped = false
        let timer: ReturnType<typeof setTimeout> | undefined
        const until = Date.now() + code.expiresIn * 1000
        const every = devicePollMs(code.interval)
        // a declaration, not an arrow: the search index walks arrows as row factories and this one calls itself
        async function ask() {
            if (stopped) return
            if (Date.now() > until) {
                setPhase({ step: "failed", failure: "expired" })
                return
            }
            try {
                const answer = await poll(undefined)
                if (stopped) return
                if (answer?.state === "connected") {
                    haptic("confirm")
                    toast.success(t("Connected to {0}", "Verbunden mit {0}").replace("{0}", name))
                    onOpenChange(false)
                    return
                }
                if (answer?.state === "expired" || answer?.state === "cancelled") {
                    setPhase({ step: "failed", failure: "expired" })
                    return
                }
                if (answer?.state === "denied") {
                    setPhase({ step: "failed", failure: "denied" })
                    return
                }
            }
            catch (error) {
                if (!stopped) setPhase({ step: "failed", failure: deviceFailureOf(error) })
                return
            }
            timer = setTimeout(() => void ask(), every)
        }
        timer = setTimeout(() => void ask(), every)
        return () => {
            stopped = true
            clearTimeout(timer)
        }
    }, [code, open, poll, onOpenChange, t, name])

    function close(next: boolean) {
        if (!next && phase.step !== "failed") cancel(undefined)
        onOpenChange(next)
    }

    function copy() {
        if (!code) return
        haptic("tick")
        void copyToClipboard(code.userCode).then(() => toast.success(t("Code copied", "Code kopiert")))
    }

    return <Sheet title={t("Connect {0}", "{0} verbinden").replace("{0}", name)} open={open} onOpenChange={close}
        footer={phase.step === "failed" && phase.failure !== "unavailable"
            ? <>
                <Button intent="secondary" wrapperClassName="flex-1" onPress={() => close(false)}>{t("Cancel", "Abbrechen")}</Button>
                <Button wrapperClassName="flex-1" onPress={requestCode}>{t("Try again", "Erneut versuchen")}</Button>
            </>
            : <Button intent="secondary" wrapperClassName="flex-1" onPress={() => close(false)}>{t("Cancel", "Abbrechen")}</Button>}>
        <View className="gap-5">
            <Text className="text-[15px] leading-[23px] text-sm-text-muted">
                {t("Open the page and enter this code. This screen continues by itself.", "Öffne die Seite und gib diesen Code ein. Danach geht es hier von selbst weiter.")}
            </Text>
            <View className="min-h-[96px] items-center justify-center gap-2 rounded-surface bg-sm-surface-raised px-4 py-5">
                {code
                    ? <>
                        <Text selectable accessibilityLabel={code.userCode.split("").join(" ")}
                            style={{ fontFamily: "monospace", fontSize: 36, lineHeight: 44, letterSpacing: 6 }}
                            className="text-center font-bold text-sm-text">{code.userCode}</Text>
                        {/* the page as text too, for typing it on another device */}
                        <Text selectable className="text-center text-[15px] leading-[23px] text-sm-text-muted">{typedAddress(code.verificationUrl)}</Text>
                    </>
                    : phase.step === "starting" ? <ActivityIndicator color={colors.smTextMuted} />
                        : <Text className="text-center text-[28px] font-bold text-sm-text-subtle">· · · ·</Text>}
            </View>
            {code && <View className="flex-row gap-3">
                <Button intent="secondary" wrapperClassName="flex-1" onPress={copy}>{t("Copy code", "Code kopieren")}</Button>
                <Button wrapperClassName="flex-1" onPress={() => openInAppBrowser(code.verificationUrl)}>{t("Open page", "Seite öffnen")}</Button>
            </View>}
            {code && <View accessibilityLiveRegion="polite" className="flex-row items-center justify-center gap-3">
                <ActivityIndicator size="small" color={colors.smTextMuted} />
                <Text className="text-[15px] text-sm-text-muted">{t("Waiting for approval…", "Wartet auf Bestätigung …")}</Text>
            </View>}
            {phase.step === "failed" && <Text accessibilityRole="alert" className="text-center text-[15px] leading-[23px] text-sm-danger">{failureText(t, phase.failure, name)}</Text>}
        </View>
    </Sheet>
}
